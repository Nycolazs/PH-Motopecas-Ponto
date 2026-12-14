import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from '../app.js';
import type { MySchedule } from '../api/schedule-contracts.js';
import {
  createBridge,
  dailyFixture,
  employeeSession,
  jsonResponse,
  monthlyFixture,
  punchFixture,
} from '../test/fixtures.js';
import { addDays } from '../pages/admin/schedules/schedule-ui.js';
import { journeyToAnnounce } from './new-journey-notice.js';

const WEEKDAYS = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
] as const;

/** 5x2 starting Monday 14/12/2026: folga on Wednesday and Sunday, short Saturday. */
function mySchedule(overrides: Partial<MySchedule> = {}): MySchedule {
  return {
    from: '2026-12-14',
    to: '2026-12-27',
    hasOwnSchedule: true,
    currentSince: '2026-12-14',
    days: Array.from({ length: 14 }, (_, index) => {
      const weekday = WEEKDAYS[index % 7]!;
      const rest = weekday === 'WEDNESDAY' || weekday === 'SUNDAY';
      const saturday = weekday === 'SATURDAY';
      return {
        businessDate: addDays('2026-12-14', index),
        weekday,
        status: rest ? ('REST' as const) : ('WORK' as const),
        startMinute: rest ? null : saturday ? 465 : 450,
        endMinute: rest ? null : saturday ? 840 : 1050,
        breakStartMinute: rest ? null : saturday ? 645 : 840,
        breakEndMinute: rest ? null : saturday ? 660 : 900,
        plannedMinutes: rest ? 0 : saturday ? 360 : 540,
        source: 'EMPLOYEE_SCHEDULE',
        label: null,
        overrideId: null,
        overrideReason: null,
      };
    }),
    weeks: ['2026-12-14', '2026-12-21'].map((weekStart) => ({
      weekStart,
      plannedMinutes: 2520,
      restDays: 2,
      weeklyLimitMinutes: 2520,
      regimeLabel: 'EC 141',
    })),
    nextChange: null,
    ...overrides,
  };
}

let expireNow = false;
let scheduleFails = false;

function openApp(schedule: MySchedule): void {
  const bridge = createBridge(employeeSession);
  const colleague = {
    ...employeeSession,
    user: {
      ...employeeSession.user,
      id: '5b6f0c1e-58a5-4b0c-9a0f-6f1f3b1d2c11',
      name: 'Bruno Lima',
    },
  };
  bridge.auth.login = async () => ({ session: colleague, persistence: 'ENCRYPTED' });
  bridge.auth.refresh = async () => {
    throw new Error('AUTHENTICATION_REQUIRED');
  };
  Object.defineProperty(window, 'phPonto', { configurable: true, value: bridge });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((input: string | URL | Request) => {
      const url = String(input);
      if (expireNow) return Promise.resolve(jsonResponse({}, 401));
      if (url.includes('/attendance/today')) return Promise.resolve(jsonResponse(dailyFixture()));
      if (url.includes('/attendance/monthly'))
        return Promise.resolve(jsonResponse(monthlyFixture()));
      if (url.includes('/time-punches')) return Promise.resolve(jsonResponse(punchFixture(), 201));
      if (url.includes('/employee-schedules/me') && scheduleFails)
        return Promise.resolve(jsonResponse({}, 500));
      if (url.includes('/employee-schedules/me')) return Promise.resolve(jsonResponse(schedule));
      throw new Error(`Unexpected request: ${url}`);
    }),
  );
  window.location.hash = '#/';
  render(<App />);
}

const SEEN_KEY = `ponto-journey-seen:${employeeSession.user.id}`;
const NOTICE = { name: 'Sua nova jornada de trabalho' };

describe('new journey notice', () => {
  afterEach(() => {
    expireNow = false;
    scheduleFails = false;
    vi.unstubAllGlobals();
    window.location.hash = '';
  });

  it('shows the new journey right after the punch, never before', async () => {
    openApp(mySchedule());
    const user = userEvent.setup();
    const punch = await screen.findByRole('button', { name: 'Bater ponto' });
    await screen.findByText('Minha jornada nos próximos dias');
    expect(screen.queryByRole('dialog', NOTICE)).not.toBeInTheDocument();

    await user.click(punch);
    const dialog = await screen.findByRole('dialog', NOTICE);
    expect(
      within(dialog).getByRole('row', { name: /Segunda.*07:30.*14:00 às 15:00.*17:30.*9h/ }),
    ).toBeVisible();
    expect(within(dialog).getByRole('row', { name: /Quarta.*Folga/ })).toBeVisible();
    expect(
      within(dialog).getByRole('row', { name: /Sábado.*07:45.*10:45 às 11:00.*14:00.*6h/ }),
    ).toBeVisible();

    // Closing ends the session, so the next person cannot punch for this one.
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    expect(await screen.findByRole('heading', { name: 'Bater Ponto' })).toBeVisible();
    expect(window.localStorage.getItem(SEEN_KEY)).toBeNull();
  });

  it('marks the journey as read and ends the session on "Entendi e sair"', async () => {
    openApp(mySchedule());
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    const dialog = await screen.findByRole('dialog', NOTICE);
    await user.click(within(dialog).getByRole('button', { name: 'Entendi e sair' }));

    expect(await screen.findByRole('heading', { name: 'Bater Ponto' })).toBeVisible();
    expect(window.localStorage.getItem(SEEN_KEY)).toBe('2026-12-14');
  });

  it('does not show a journey already read', async () => {
    window.localStorage.setItem(SEEN_KEY, '2026-12-14');
    openApp(mySchedule());
    const user = userEvent.setup();
    await screen.findByText('Minha jornada nos próximos dias');
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    expect(await screen.findByText('Ponto registrado com sucesso')).toBeVisible();
    expect(screen.queryByRole('dialog', NOTICE)).not.toBeInTheDocument();
  });

  it("never shows a colleague's schedule left over from an expired session", async () => {
    openApp(mySchedule());
    const user = userEvent.setup();
    await screen.findByText('Minha jornada nos próximos dias');
    expireNow = true;
    // The next request gets 401 and the refresh fails: the session expires.
    await user.click(screen.getByRole('button', { name: 'Atualizar dados e solicitações' }));
    expect(await screen.findByRole('heading', { name: 'Bater Ponto' })).toBeVisible();

    // A colleague signs in on the same computer while the schedule request keeps failing.
    expireNow = false;
    scheduleFails = true;
    await user.type(screen.getByLabelText('Login'), 'bruno.lima');
    await user.type(screen.getByLabelText('Senha', { exact: true }), 'SenhaSegura123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    await user.click(await screen.findByRole('button', { name: 'Bater ponto' }));
    expect(await screen.findByText('Ponto registrado com sucesso')).toBeVisible();
    expect(screen.queryByRole('dialog', NOTICE)).not.toBeInTheDocument();
  });

  it('keeps the journey available in the menu', async () => {
    openApp(mySchedule());
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: 'Minha jornada' }));

    expect(await screen.findByText('Escala em vigor desde 14/12.')).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Semana de 14/12 a 20/12 · 42h na semana' }),
    ).toBeVisible();
    expect(screen.getAllByRole('table')).toHaveLength(2);
  });

  it('announces only a recent own escala', () => {
    expect(journeyToAnnounce(undefined)).toBeNull();
    expect(journeyToAnnounce(mySchedule({ currentSince: null }))).toBeNull();
    expect(journeyToAnnounce(mySchedule())).toBe('2026-12-14');
    expect(journeyToAnnounce(mySchedule({ from: '2027-01-13' }))).toBe('2026-12-14');
    expect(journeyToAnnounce(mySchedule({ from: '2027-01-14' }))).toBeNull();
  });
});
