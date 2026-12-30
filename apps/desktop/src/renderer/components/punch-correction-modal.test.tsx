import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../auth/auth-context.js';
import { useAuth } from '../auth/use-auth.js';
import { adminSession, createBridge, jsonResponse } from '../test/fixtures.js';
import { PunchCorrectionModal } from './punch-correction-modal.js';
import { ToastProvider } from './toast-context.js';

const PUNCH_ID = '22222222-2222-4222-8222-222222222222';
const CONFLICT = 'O novo horário entra em conflito com a sequência de pontos.';

function problem(code: string, message: string): Response {
  return jsonResponse(
    {
      status: 409,
      code,
      message,
      requestId: 'req-1',
      timestamp: '2026-08-15T12:00:00.000Z',
    },
    409,
  );
}

type Call = { url: string; method: string; body: unknown };

function Gate({ children }: { children: React.ReactNode }) {
  return useAuth().session ? <>{children}</> : null;
}

function renderModal(voidResponse: () => Response) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const call = {
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      if (call.method === 'DELETE') return voidResponse();
      if (call.method === 'POST') {
        return problem('PUNCH_CHRONOLOGY_CONFLICT', CONFLICT);
      }
      return jsonResponse({
        punchId: PUNCH_ID,
        originalOccurredAt: '2026-08-14T16:06:25.400Z',
        kind: 'CLOCK_OUT',
        origin: 'EMPLOYEE',
        insertionReason: null,
        createdByAdmin: null,
        createdAt: '2026-08-14T16:06:25.400Z',
        adjustments: [],
      });
    }),
  );
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ToastProvider>
        <AuthProvider>
          <Gate>
            <PunchCorrectionModal
              isOpen
              onClose={onClose}
              onSuccess={onSuccess}
              punchId={PUNCH_ID}
              employeeName="Mariana Costa"
              originalOccurredAt="2026-08-14T16:06:00.000Z"
              currentSequence={1}
            />
          </Gate>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { calls, onClose, onSuccess, deletes: () => calls.filter((c) => c.method === 'DELETE') };
}

describe('corrigir e anular batida', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'phPonto', {
      configurable: true,
      value: createBridge(adminSession),
    });
  });

  it('does not carry a failed correction into the void step and voids with a reason', async () => {
    const user = userEvent.setup();
    const view = renderModal(() => jsonResponse({ success: true, message: 'Ponto anulado.' }));

    await user.type(await screen.findByLabelText(/Motivo da Correção/), 'Bateu duas vezes');
    await user.click(screen.getByRole('button', { name: 'Confirmar Correção' }));
    expect(await screen.findByText(CONFLICT)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Anular batida' }));
    expect(screen.queryByText(CONFLICT)).not.toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'Confirmar anulação' });
    const reason = screen.getByLabelText(/Motivo da anulação/);
    expect(confirm).toBeDisabled();
    expect(reason).toHaveFocus();
    expect(screen.getByText(/Escreva o motivo para liberar/)).toBeVisible();

    await user.type(reason, '   ');
    expect(confirm).toBeDisabled();
    await user.type(reason, 'Bateu duas vezes');
    expect(screen.queryByText(/Escreva o motivo para liberar/)).not.toBeInTheDocument();
    await user.click(confirm);

    await waitFor(() => expect(view.onClose).toHaveBeenCalledOnce());
    expect(view.onSuccess).toHaveBeenCalledOnce();
    expect(view.deletes()).toHaveLength(1);
    expect(view.deletes()[0]!.url).toContain(`/time-punches/${PUNCH_ID}`);
    expect(view.deletes()[0]!.body).toEqual({ reason: 'Bateu duas vezes' });
  });

  it('shows a real void error and clears it when going back to the correction', async () => {
    const user = userEvent.setup();
    const message = 'Este ponto já foi anulado. Atualize os dados.';
    const view = renderModal(() => problem('PUNCH_ALREADY_VOIDED', message));

    await user.click(await screen.findByRole('button', { name: 'Anular batida' }));
    await user.type(screen.getByLabelText(/Motivo da anulação/), 'Duplicada');
    await user.click(screen.getByRole('button', { name: 'Confirmar anulação' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(view.onClose).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('button', { name: 'Confirmar Correção' })).toBeVisible();
    expect(screen.queryByText(message)).not.toBeInTheDocument();
  });
});
