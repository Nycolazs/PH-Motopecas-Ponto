import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DailyAttendance } from '../api/contracts.js';
import { App } from '../app.js';
import {
  createBridge,
  dailyFixture,
  employeeSession,
  jsonResponse,
  monthlyFixture,
  punchFixture,
} from '../test/fixtures.js';

const IN = '33333333-3333-4333-8333-333333333333';
const OUT = '44444444-4444-4444-8444-444444444444';
const BACK = '55555555-5555-4555-8555-555555555555';

/** 08:00, 12:00 and, at the end of the day, 17:01:31: the return from lunch was forgotten. */
function dayWithForgottenPunch(): DailyAttendance {
  const punches = [
    [IN, 'CLOCK_IN', '2026-08-14T11:00:00.000Z'],
    [OUT, 'CLOCK_OUT', '2026-08-14T15:00:00.000Z'],
    [BACK, 'CLOCK_IN', '2026-08-14T20:01:31.000Z'],
  ] as const;
  const base = dailyFixture();
  return {
    ...base,
    workState: 'WORKING',
    punchCount: 3,
    chronology: {
      ...base.chronology,
      punches: punches.map(([id, kind, at]) => ({
        id,
        kind,
        originalOccurredAt: at,
        effectiveOccurredAt: at,
        appliedAdjustmentCount: 0,
      })),
      punchCount: 3,
      hasOpenInterval: true,
    },
  };
}

interface Options {
  /** Requests already waiting for the administrator: punch id and time asked for. */
  pending?: [timePunchId: string, requestedOccurredAt: string][];
  /** Runs before the answer of the second and later reads of the day. */
  refetch?: () => Promise<Response>;
  /** Holds the answer of the adjustment request. */
  hold?: Promise<void>;
  /** The first adjustment request is saved, but its answer is lost on the network. */
  loseAnswer?: boolean;
  /** Browser instead of the desktop app of the shared computer. */
  web?: boolean;
}

function setup({ pending = [], refetch, hold, loseAnswer, web }: Options = {}) {
  const sent: { path: string; body: unknown }[] = [];
  let adjusted = false;
  let reads = 0;
  const author = {
    id: employeeSession.user.id,
    name: employeeSession.user.name,
    login: employeeSession.user.login,
  };
  const adjustmentRequest = (timePunchId: string, requestedOccurredAt: string, reason: string) => ({
    id: '66666666-6666-4666-8666-666666666666',
    timePunchId,
    employeeId: author.id,
    employee: author,
    status: 'PENDING',
    punchKind: 'CLOCK_IN',
    currentOccurredAt: '2026-08-14T20:01:31.000Z',
    requestedOccurredAt,
    currentSequence: 0,
    reason,
    reviewedById: null,
    reviewedBy: null,
    reviewComment: null,
    reviewedAt: null,
    timeAdjustmentId: null,
    createdAt: '2026-08-14T20:02:00.000Z',
    updatedAt: '2026-08-14T20:02:00.000Z',
  });
  if (web === true) localStorage.setItem('ph_ponto_admin_web_refresh_token', 'refresh-token');
  else window.phPonto = createBridge(employeeSession);
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/attendance/today')) {
        reads += 1;
        if (reads > 1 && refetch !== undefined) return refetch();
        return Promise.resolve(jsonResponse(dayWithForgottenPunch()));
      }
      if (url.includes('/auth/refresh'))
        return Promise.resolve(
          jsonResponse({
            accessToken: employeeSession.accessToken,
            refreshToken: 'refresh-token-2',
            accessTokenExpiresInSeconds: 300,
            user: employeeSession.user,
          }),
        );
      if (url.includes('/attendance/monthly'))
        return Promise.resolve(jsonResponse(monthlyFixture()));
      if (url.includes('/adjustment-requests/my'))
        return Promise.resolve(
          jsonResponse({
            items: pending.map(([id, at]) => adjustmentRequest(id, at, 'Esqueci a saída')),
            pagination: { page: 1, limit: 100, total: pending.length, totalPages: 1 },
          }),
        );
      const body: unknown = JSON.parse(String(init?.body ?? '{}'));
      if (url.includes('/adjustment-requests')) {
        sent.push({ path: 'adjustment', body });
        if (adjusted)
          return Promise.resolve(
            jsonResponse(
              {
                status: 409,
                code: 'PENDING_REQUEST_EXISTS',
                message: 'Já existe uma solicitação de ajuste pendente.',
                requestId: 'request-id',
                timestamp: '2026-08-14T20:02:00.000Z',
              },
              409,
            ),
          );
        adjusted = true;
        if (loseAnswer === true) return Promise.reject(new TypeError('network unavailable'));
        const { timePunchId, requestedOccurredAt, reason } = body as Record<string, string>;
        const response = jsonResponse(
          adjustmentRequest(timePunchId!, requestedOccurredAt!, reason!),
          201,
        );
        return hold === undefined ? Promise.resolve(response) : hold.then(() => response);
      }
      if (url.includes('/time-punches')) {
        sent.push({ path: 'punch', body });
        return Promise.resolve(
          adjusted
            ? jsonResponse(punchFixture(), 201)
            : jsonResponse(
                {
                  status: 409,
                  code: 'DUPLICATE_PUNCH_WINDOW',
                  message: 'Você já bateu o ponto às 17:01.',
                  requestId: 'request-id',
                  timestamp: '2026-08-14T20:02:00.000Z',
                },
                409,
              ),
        );
      }
      // The schedule card is not part of this test.
      return Promise.resolve(jsonResponse({}, 404));
    }),
  );
  const { unmount } = render(<App />);
  return { sent, unmount, user: userEvent.setup() };
}

async function fillForgottenPunch(user: ReturnType<typeof userEvent.setup>, time: string) {
  await user.click(await screen.findByRole('button', { name: /Esqueci uma batida antes dessa/ }));
  await user.type(screen.getByLabelText('Hora da batida esquecida:'), time);
  await user.type(screen.getByLabelText(/Justificativa/), 'Esqueci a volta do almoço');
  await user.click(screen.getByRole('button', { name: 'Pedir ajuste e bater o ponto' }));
}

describe('second punch right after another one', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    delete window.phPonto;
  });

  it('registers nothing when it was a mistake and signs out on the shared computer', async () => {
    const { sent, user } = setup();
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('João Silva, você já bateu o ponto às 17:01');
    expect(dialog).toHaveTextContent('Não é João Silva? Saia e entre com o seu login.');
    expect(dialog).toHaveTextContent('A sua entrada das 17:01 está registrada');
    expect(dialog).toHaveTextContent('volte a partir das 17:07');
    const mistake = within(dialog).getByRole('button', { name: 'Foi engano, sair' });
    expect(mistake).toHaveFocus();
    await user.click(mistake);

    expect(await screen.findByLabelText('Login')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent.map((entry) => entry.path)).toEqual(['punch']);
  });

  it('requires the time and the reason of the forgotten punch before punching again', async () => {
    const { sent, user } = setup();
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    await user.click(await screen.findByRole('button', { name: /Esqueci uma batida antes dessa/ }));

    const time = screen.getByLabelText('Hora da batida esquecida:');
    const submit = screen.getByRole('button', { name: 'Pedir ajuste e bater o ponto' });
    expect(time).toHaveValue('');
    await user.type(screen.getByLabelText(/Justificativa/), 'Esqueci a volta do almoço');
    await user.click(submit);
    expect(sent).toHaveLength(1);

    await user.type(time, '16:59');
    await user.click(submit);
    expect(screen.getAllByText(/pelo menos 5 minutos antes das 17:01/)[0]).toBeVisible();
    await user.clear(time);
    await user.type(time, '11:30');
    await user.click(submit);
    expect(screen.getAllByText(/depois da sua batida das 12:00/)[0]).toBeVisible();
    expect(sent).toHaveLength(1);

    await user.clear(time);
    await user.type(time, '13:00');
    await user.click(submit);

    expect(await screen.findByText('Ponto registrado com sucesso')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sent.map((entry) => entry.path)).toEqual(['punch', 'adjustment', 'punch']);
    expect(sent[1]!.body).toEqual({
      timePunchId: BACK,
      requestedOccurredAt: '2026-08-14T13:00:00-03:00',
      reason: 'Esqueci a volta do almoço',
    });
  });

  it('never punches for the next person when the answer arrives after this one leaves', async () => {
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { sent, unmount, user } = setup({ hold });
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    await fillForgottenPunch(user, '13:00');
    expect(await screen.findByRole('button', { name: 'Enviando...' })).toBeDisabled();

    // While it is being sent, the window does not close and cannot be mistaken for cancelled.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeVisible();

    unmount();
    release();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(sent.map((entry) => entry.path)).toEqual(['punch', 'adjustment']);
  });

  it('shows the server message at once and asks nothing without fresh data', async () => {
    const { user } = setup({ refetch: () => new Promise<Response>(() => undefined) });
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Você já bateu o ponto às 17:01.');
    expect(screen.getByRole('button', { name: 'Bater ponto' })).toBeEnabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('accepts two forgotten punches: the first one is still waiting for the administrator', async () => {
    // 12:00 was asked to become 10:00, so 11:30 is a valid time for the punch after it.
    const { sent, user } = setup({ pending: [[OUT, '2026-08-14T13:00:00.000Z']] });
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    await fillForgottenPunch(user, '11:30');

    expect(await screen.findByText('Ponto registrado com sucesso')).toBeVisible();
    expect(sent.map((entry) => entry.path)).toEqual(['punch', 'adjustment', 'punch']);
  });

  it('goes back to the question when the form is cancelled', async () => {
    const { sent, user } = setup();
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    await user.click(await screen.findByRole('button', { name: /Esqueci uma batida antes dessa/ }));
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.getByRole('button', { name: 'Foi engano, sair' })).toBeVisible();
    expect(sent.map((entry) => entry.path)).toEqual(['punch']);
  });

  it('still punches when the request was saved but its answer was lost', async () => {
    const { sent, user } = setup({ loseAnswer: true });
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    await fillForgottenPunch(user, '13:00');
    const again = await screen.findByRole('button', { name: 'Pedir ajuste e bater o ponto' });
    expect(sent.map((entry) => entry.path)).toEqual(['punch', 'adjustment']);
    await user.click(again);

    expect(await screen.findByText('Ponto registrado com sucesso')).toBeVisible();
    expect(sent.map((entry) => entry.path)).toEqual(['punch', 'adjustment', 'adjustment', 'punch']);
  });

  it('only closes in the browser, without signing out', async () => {
    const { user } = setup({ web: true });
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).not.toHaveTextContent('Não é João Silva?');
    await user.click(screen.getByRole('button', { name: 'Foi engano, fechar' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('O ponto não foi confirmado.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bater ponto' })).toBeEnabled();
  });
});
