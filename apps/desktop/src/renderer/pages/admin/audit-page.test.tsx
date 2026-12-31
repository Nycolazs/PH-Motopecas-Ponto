import { PRODUCT_NAME } from '@ph-ponto/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '../../auth/auth-context.js';
import { useAuth } from '../../auth/use-auth.js';
import { ToastProvider } from '../../components/toast-context.js';
import { adminSession, createBridge, jsonResponse } from '../../test/fixtures.js';
import { AdminAuditPage } from './audit-page.js';

const SYSTEM_ID = '50000000-0000-4000-8000-000000000001';
const admin = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ana Admin',
  login: 'ana.admin',
};
const employee = {
  id: '11111111-1111-4111-8111-111111111112',
  name: 'Marina Souza',
  login: 'marina',
};

function event(index: number, overrides: Record<string, unknown>) {
  return {
    id: `60000000-0000-4000-8000-00000000000${index}`,
    outcome: 'SUCCESS',
    targetType: 'IDENTITY_CLIENT',
    targetId: SYSTEM_ID,
    beforeState: null,
    afterState: null,
    metadata: null,
    requestId: `request-${index}`,
    createdAt: '2026-12-31T12:00:00.000Z',
    ...overrides,
  };
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  return session ? <>{children}</> : <div>Carregando sessão...</div>;
}

describe('AdminAuditPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tells in plain words what happened with the connected systems', async () => {
    const items = [
      event(1, {
        actor: admin,
        action: 'IDENTITY_CLIENT_CREATED',
        afterState: { system: 'Sistema de vendas', keyPrefix: 'ponto_Qm9hVG', connected: true },
      }),
      event(2, {
        actor: employee,
        action: 'IDENTITY_VERIFY_SUCCEEDED',
        metadata: { system: 'Sistema de vendas' },
      }),
      event(3, {
        actor: employee,
        action: 'IDENTITY_VERIFY_FAILED',
        outcome: 'FAILURE',
        metadata: { system: 'Sistema de vendas', reason: 'invalid_credentials' },
      }),
    ];
    const pagination = { page: 1, limit: 15, total: items.length, totalPages: 1 };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((input: string | URL | Request) =>
        Promise.resolve(
          jsonResponse({
            items: String(input).includes('/audit-logs') ? items : [],
            pagination,
          }),
        ),
      ),
    );
    Object.defineProperty(window, 'phPonto', {
      configurable: true,
      value: createBridge(adminSession),
    });
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ToastProvider>
          <AuthProvider>
            <AuthGate>
              <MemoryRouter>
                <AdminAuditPage />
              </MemoryRouter>
            </AuthGate>
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Sistema de vendas', { selector: 'td span' })).toBeVisible();
    const user = userEvent.setup();
    const expected = [
      [
        'Sistema conectado',
        `conectou "Sistema de vendas", que passa a usar o login do ${PRODUCT_NAME}.`,
      ],
      [
        'Login em sistema conectado',
        `Marina Souza (@marina) entrou em "Sistema de vendas" com o login do ${PRODUCT_NAME}.`,
      ],
      [
        'Tentativa de login inválida em sistema conectado',
        'Tentativa de login sem sucesso em "Sistema de vendas" para a conta de Marina Souza',
      ],
    ] as const;
    for (const [label, narrative] of expected) {
      const row = (await screen.findByText(label, { selector: 'td span' })).closest('tr')!;
      await user.click(within(row).getByRole('button', { name: /ver detalhes/i }));
      expect(document.body).toHaveTextContent(narrative);
      await user.keyboard('{Escape}');
    }
  });
});
