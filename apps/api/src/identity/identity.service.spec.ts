import { describe, expect, it, vi } from 'vitest';

import type { AuditService } from '../audit/audit.service.js';
import type { PasswordService } from '../auth/password.service.js';
import type { PrismaService } from '../database/prisma.service.js';
import { IdentityService } from './identity.service.js';

const USER_ID = '30000000-0000-4000-8000-000000000001';
const system = { id: '50000000-0000-4000-8000-000000000001', name: 'Sistema de vendas' };
const context = { ipHash: 'a'.repeat(64), requestId: 'identity-test' };
const input = { userId: USER_ID, password: 'correct-password' };

function record(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    name: 'João da Silva',
    login: 'joao',
    role: 'EMPLOYEE' as const,
    isActive: true,
    accessEnabled: true,
    credentialVersion: 3,
    ...overrides,
  };
}

function createFixture(
  options: { known?: boolean; valid?: boolean; current?: Record<string, unknown> } = {},
) {
  const prisma = {
    user: {
      findUnique: vi
        .fn()
        .mockResolvedValue(
          options.known === false ? null : { passwordHash: 'stored-hash', credentialVersion: 3 },
        ),
      findUniqueOrThrow: vi.fn().mockResolvedValue(record(options.current)),
    },
  };
  const passwords = {
    verifyOrThrow: vi.fn().mockResolvedValue({ valid: options.valid ?? true, needsRehash: true }),
    verifyUnknownLogin: vi.fn().mockResolvedValue(undefined),
    hash: vi.fn(),
  };
  const audit = { record: vi.fn().mockResolvedValue('audit-id') };
  const service = new IdentityService(
    prisma as unknown as PrismaService,
    passwords as unknown as PasswordService,
    audit as unknown as AuditService,
  );
  return { service, prisma, passwords, audit };
}

describe('IdentityService.verify', () => {
  it('confirms the password with the identity only, without rehashing it', async () => {
    const { service, passwords, audit } = createFixture();

    await expect(service.verify(system, input, context)).resolves.toEqual({
      valid: true,
      user: {
        id: USER_ID,
        name: 'João da Silva',
        login: 'joao',
        role: 'EMPLOYEE',
        active: true,
        credentialVersion: 3,
      },
    });
    expect(passwords.hash).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: USER_ID,
        action: 'IDENTITY_VERIFY_SUCCEEDED',
        targetId: system.id,
        metadata: { system: 'Sistema de vendas' },
      }),
    );
    expect(JSON.stringify(audit.record.mock.calls)).not.toMatch(/correct-password|stored-hash/);
  });

  it('answers a wrong password and an unknown person alike, spending the same Argon2 work', async () => {
    const wrong = createFixture({ valid: false, current: { isActive: false } });
    await expect(wrong.service.verify(system, input, context)).resolves.toEqual({
      valid: false,
      reason: 'INVALID_CREDENTIALS',
    });

    const unknown = createFixture({ known: false });
    await expect(unknown.service.verify(system, input, context)).resolves.toEqual({
      valid: false,
      reason: 'INVALID_CREDENTIALS',
    });
    expect(unknown.passwords.verifyUnknownLogin).toHaveBeenCalledWith('correct-password');
    expect(unknown.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: null,
        outcome: 'FAILURE',
        metadata: { system: 'Sistema de vendas', reason: 'user_not_found' },
      }),
    );
  });

  it.each([{ isActive: false }, { accessEnabled: false }])(
    'reports an account that became inactive while the password was checked: %o',
    async (current) => {
      const { service, audit } = createFixture({ current });

      await expect(service.verify(system, input, context)).resolves.toEqual({
        valid: false,
        reason: 'INACTIVE',
      });
      expect(audit.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'IDENTITY_VERIFY_FAILED',
          metadata: { system: 'Sistema de vendas', reason: 'inactive_user' },
        }),
      );
    },
  );

  it('refuses a password that was replaced while it was being checked', async () => {
    const { service } = createFixture({ current: { credentialVersion: 4 } });

    await expect(service.verify(system, input, context)).resolves.toEqual({
      valid: false,
      reason: 'INVALID_CREDENTIALS',
    });
  });

  it('surfaces an internal failure instead of calling it a wrong password', async () => {
    const { service, passwords, audit } = createFixture();
    passwords.verifyOrThrow.mockRejectedValue(new Error('Memory allocation error'));

    await expect(service.verify(system, input, context)).rejects.toThrow('Memory allocation error');
    expect(audit.record).not.toHaveBeenCalled();
  });
});
