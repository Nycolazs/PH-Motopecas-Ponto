import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { IdentityClient } from '../../api/contracts.js';
import { AuthProvider } from '../../auth/auth-context.js';
import { useAuth } from '../../auth/use-auth.js';
import { ToastProvider } from '../../components/toast-context.js';
import { adminSession, createBridge, jsonResponse } from '../../test/fixtures.js';
import { ConnectedSystemsPage } from './connected-systems-page.js';

const KEY = 'ponto_Qm9hVGVudGF0aXZhRGVMZXJBQ2hhdmVBcXVpISE';
const ana = { id: '11111111-1111-4111-8111-111111111111', name: 'Ana Admin' };

const sales: IdentityClient = {
  id: '50000000-0000-4000-8000-000000000001',
  name: 'Sistema de vendas',
  keyPrefix: 'ponto_Qm9hVG',
  createdBy: ana,
  createdAt: '2026-12-01T12:00:00.000Z',
  lastUsedAt: '2026-12-31T14:30:00.000Z',
  revokedAt: null,
  revokedBy: null,
};
const oldChat: IdentityClient = {
  ...sales,
  id: '50000000-0000-4000-8000-000000000002',
  name: 'Atendimento antigo',
  keyPrefix: 'ponto_ZZZZZZ',
  lastUsedAt: null,
  revokedAt: '2026-12-20T12:00:00.000Z',
  revokedBy: ana,
};

function installFetch(initial: IdentityClient[], createResponse?: () => Response) {
  let systems = initial;
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ url, method, ...(init?.body ? { body: String(init.body) } : {}) });
      if (method === 'POST' && url.endsWith('/revoke')) {
        const revoked = { ...sales, revokedAt: '2026-12-31T15:00:00.000Z', revokedBy: ana };
        systems = systems.map((system) => (system.id === sales.id ? revoked : system));
        return Promise.resolve(jsonResponse(revoked));
      }
      if (method === 'POST') {
        if (createResponse) return Promise.resolve(createResponse());
        const client = { ...sales, lastUsedAt: null };
        systems = [client, ...systems];
        return Promise.resolve(jsonResponse({ client, key: KEY }, 201));
      }
      return Promise.resolve(jsonResponse(systems));
    }),
  );
  return calls;
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  return session ? <>{children}</> : <div>Carregando sessão...</div>;
}

function renderPage(): QueryClient {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <AuthGate>
            <MemoryRouter>
              <ConnectedSystemsPage />
            </MemoryRouter>
          </AuthGate>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('ConnectedSystemsPage', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'phPonto', {
      configurable: true,
      value: createBridge(adminSession),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists the systems with their situation and offers to disconnect only the connected ones', async () => {
    installFetch([sales, oldChat]);
    renderPage();

    const connected = (await screen.findByText('Sistema de vendas')).closest('tr')!;
    expect(within(connected).getByText('Conectado')).toBeInTheDocument();
    expect(within(connected).getByText('ponto_Qm9hVG…')).toBeInTheDocument();
    expect(within(connected).getByText(/31\/12\/2026,? 11:30/)).toBeInTheDocument();
    expect(
      within(connected).getByRole('button', { name: 'Desconectar Sistema de vendas' }),
    ).toBeInTheDocument();

    const disconnected = screen.getByText('Atendimento antigo').closest('tr')!;
    expect(within(disconnected).getByText('Desconectado')).toBeInTheDocument();
    expect(within(disconnected).getByText(/20\/12\/2026.*por Ana Admin/)).toBeInTheDocument();
    expect(within(disconnected).getByText('Ainda não usado')).toBeInTheDocument();
    expect(within(disconnected).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the new key once, asks before closing without copying and keeps it nowhere', async () => {
    const calls = installFetch([]);
    const queryClient = renderPage();
    const user = userEvent.setup();
    const confirmClose = vi.fn().mockReturnValue(false);
    vi.stubGlobal('confirm', confirmClose);
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');

    expect(await screen.findByText('Nenhum sistema conectado')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Conectar sistema' }));
    await user.type(screen.getByLabelText('Nome do sistema'), '  Sistema de vendas ');
    await user.click(screen.getByRole('button', { name: 'Conectar' }));

    expect(await screen.findByLabelText('Chave de acesso')).toHaveValue(KEY);
    expect(calls.find((call) => call.method === 'POST')).toMatchObject({
      url: expect.stringMatching(/\/identity-clients$/),
      body: JSON.stringify({ name: 'Sistema de vendas' }),
    });

    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    await user.keyboard('{Escape}');
    expect(confirmClose).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('Chave de acesso')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Copiar' }));
    expect(writeText).toHaveBeenCalledWith(KEY);
    await user.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(confirmClose).toHaveBeenCalledTimes(2);

    expect(screen.queryByLabelText('Chave de acesso')).not.toBeInTheDocument();
    expect(await screen.findByText('Sistema de vendas')).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(KEY);
    expect(JSON.stringify(queryClient.getQueriesData({}))).not.toContain(KEY);
    await waitFor(() => expect(queryClient.getMutationCache().getAll()).toHaveLength(0));
  });

  it('keeps the form open with the reason when the name is taken', async () => {
    installFetch([sales], () =>
      jsonResponse(
        {
          status: 409,
          code: 'IDENTITY_CLIENT_NAME_IN_USE',
          message: 'Já existe um sistema conectado com este nome.',
          requestId: 'request-1',
          timestamp: '2026-12-31T12:00:00.000Z',
        },
        409,
      ),
    );
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Conectar sistema' }));
    await user.type(screen.getByLabelText('Nome do sistema'), 'Sistema de vendas');
    await user.click(screen.getByRole('button', { name: 'Conectar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Já existe um sistema conectado com este nome.',
    );
    expect(screen.getByLabelText('Nome do sistema')).toHaveValue('Sistema de vendas');
  });

  it('explains the effect before disconnecting', async () => {
    const calls = installFetch([sales]);
    renderPage();
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Desconectar Sistema de vendas' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('não consegue mais entrar');
    expect(calls.some((call) => call.method === 'POST')).toBe(false);

    await user.click(within(dialog).getByRole('button', { name: 'Desconectar' }));
    expect(await screen.findByText('Desconectado')).toBeInTheDocument();
    expect(calls).toContainEqual({
      url: expect.stringMatching(new RegExp(`/identity-clients/${sales.id}/revoke$`)),
      method: 'POST',
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers to try again when the list cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    renderPage();
    expect(await screen.findByRole('button', { name: /tentar novamente/i })).toBeInTheDocument();
  });
});
