import { describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import type { AuditService } from '../audit/audit.service.js';
import type { PasswordService } from '../auth/password.service.js';
import type { SessionRevocationService } from '../auth/session-revocation.service.js';
import type { PrismaService } from '../database/prisma.service.js';
import { UsersService } from './users.service.js';

const actor = { id: 'user-1', sessionId: 'session-1' };
const noSessions = {} as unknown as SessionRevocationService;

describe('UsersService', () => {
  it('returns only the safe active-user profile view', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: '30000000-0000-4000-8000-000000000001',
      name: 'João da Silva',
      login: 'joao.silva',
      role: 'EMPLOYEE',
      isActive: true,
      createdAt: new Date('2026-08-15T00:00:00.000Z'),
      updatedAt: new Date('2026-08-15T01:00:00.000Z'),
      avatar: { id: '40000000-0000-4000-8000-000000000001' },
      passwordHash: 'must-not-leak',
    });
    const service = new UsersService(
      { user: { findFirst } } as unknown as PrismaService,
      {} as unknown as PasswordService,
      noSessions,
      {} as unknown as AuditService,
    );

    const result = await service.getOwnProfile('30000000-0000-4000-8000-000000000001');

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: '30000000-0000-4000-8000-000000000001', isActive: true },
      }),
    );
    expect(result).toMatchObject({ login: 'joao.silva', hasAvatar: true });
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('changes the password and signs the person out of every other session', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'user-1',
      role: 'EMPLOYEE',
      passwordHash: 'old-hash',
    });
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const transaction = { $queryRaw: vi.fn(), user: { updateMany } };
    const $transaction = vi
      .fn()
      .mockImplementation((callback: (tx: unknown) => Promise<unknown>) => callback(transaction));
    const sessions = { revokeOthersForUser: vi.fn().mockResolvedValue(1) };
    const prisma = { user: { findFirst }, $transaction } as unknown as PrismaService;
    const passwords = {
      verify: vi.fn().mockResolvedValue({ valid: true, needsRehash: false }),
      hash: vi.fn().mockResolvedValue('new-hash'),
    } as unknown as PasswordService;
    const audit = { record: vi.fn().mockResolvedValue(undefined) } as unknown as AuditService;

    const service = new UsersService(
      prisma,
      passwords,
      sessions as unknown as SessionRevocationService,
      audit,
    );

    await service.changeOwnPassword(
      actor,
      { currentPassword: 'correct-password', newPassword: 'new-secure-password' },
      { requestId: 'req-1', userAgent: 'test', ipHash: 'ip-hash' },
    );

    expect(passwords.verify).toHaveBeenCalledWith('correct-password', 'old-hash');
    expect(passwords.hash).toHaveBeenCalledWith('new-secure-password');
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'user-1', passwordHash: 'old-hash' },
      data: { passwordHash: 'new-hash' },
    });
    expect(sessions.revokeOthersForUser).toHaveBeenCalledWith(
      'user-1',
      'session-1',
      'PASSWORD_RESET',
      transaction,
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-1',
        action: 'USER_PASSWORD_RESET',
        targetType: 'USER',
        targetId: 'user-1',
      }),
      expect.anything(),
    );
  });

  it('refuses the change when the password was reset while it was being checked', async () => {
    const prisma = {
      user: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: 'user-1', role: 'EMPLOYEE', passwordHash: 'old-hash' }),
      },
      $transaction: vi.fn().mockImplementation((callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          $queryRaw: vi.fn(),
          user: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
        }),
      ),
    } as unknown as PrismaService;
    const passwords = {
      verify: vi.fn().mockResolvedValue({ valid: true, needsRehash: false }),
      hash: vi.fn().mockResolvedValue('new-hash'),
    } as unknown as PasswordService;
    const audit = { record: vi.fn() };

    await expect(
      new UsersService(
        prisma,
        passwords,
        noSessions,
        audit as unknown as AuditService,
      ).changeOwnPassword(
        actor,
        { currentPassword: 'old-password', newPassword: 'new-password' },
        { ipHash: 'ip-hash' },
      ),
    ).rejects.toMatchObject({ response: { code: 'INVALID_CURRENT_PASSWORD' } });
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rejects password change when current password is invalid', async () => {
    const findFirst = vi.fn().mockResolvedValue({
      id: 'user-1',
      role: 'EMPLOYEE',
      passwordHash: 'old-hash',
    });
    const prisma = { user: { findFirst } } as unknown as PrismaService;
    const passwords = {
      verify: vi.fn().mockResolvedValue({ valid: false, needsRehash: false }),
      hash: vi.fn(),
    } as unknown as PasswordService;
    const audit = { record: vi.fn() } as unknown as AuditService;

    const service = new UsersService(prisma, passwords, noSessions, audit);

    await expect(
      service.changeOwnPassword(
        actor,
        { currentPassword: 'wrong-password', newPassword: 'new-secure-password' },
        { requestId: 'req-1', userAgent: 'test', ipHash: 'ip-hash' },
      ),
    ).rejects.toThrow(BadRequestException);

    expect(passwords.hash).not.toHaveBeenCalled();
  });

  it('rejects password change when user is not found', async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const prisma = { user: { findFirst } } as unknown as PrismaService;
    const passwords = { verify: vi.fn() } as unknown as PasswordService;
    const audit = { record: vi.fn() } as unknown as AuditService;

    const service = new UsersService(prisma, passwords, noSessions, audit);

    await expect(
      service.changeOwnPassword(
        { id: 'non-existent', sessionId: 'session-1' },
        { currentPassword: 'any', newPassword: 'new-secure-password' },
        { requestId: 'req-1', userAgent: 'test', ipHash: 'ip-hash' },
      ),
    ).rejects.toThrow(NotFoundException);
  });
});
