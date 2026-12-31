import { ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { PasswordService } from '../auth/password.service.js';
import type { SessionRevocationService } from '../auth/session-revocation.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { PrismaService } from '../database/prisma.service.js';
import { AuditAction, SessionRevocationReason, type Prisma } from '../generated/prisma/client.js';
import { UserManagementService } from './user-management.service.js';
import type { SafeUserRecord } from './user.view.js';

const EMPLOYEE_ACTIONS = {
  created: AuditAction.USER_CREATED,
  updated: AuditAction.USER_UPDATED,
  activated: AuditAction.USER_ACTIVATED,
  deactivated: AuditAction.USER_DEACTIVATED,
  passwordReset: AuditAction.USER_PASSWORD_RESET,
};

const ADMIN_ACTIONS = {
  created: AuditAction.ADMIN_CREATED,
  updated: AuditAction.ADMIN_UPDATED,
  activated: AuditAction.ADMIN_ACTIVATED,
  deactivated: AuditAction.ADMIN_DEACTIVATED,
  passwordReset: AuditAction.ADMIN_PASSWORD_RESET,
};

const actor = {
  id: '10000000-0000-4000-8000-000000000001',
  name: 'Administrador',
  login: 'admin',
  role: 'ADMIN' as const,
  sessionId: '20000000-0000-4000-8000-000000000001',
};

const context = {
  requestId: 'request-id',
  ipHash: 'a'.repeat(64),
  userAgent: 'PH-Ponto Test',
};

function userRecord(overrides: Partial<SafeUserRecord> = {}): SafeUserRecord {
  return {
    id: '30000000-0000-4000-8000-000000000001',
    name: 'João da Silva',
    login: 'joao.silva',
    role: 'EMPLOYEE',
    isActive: true,
    accessEnabled: true,
    createdAt: new Date('2026-08-15T00:00:00.000Z'),
    updatedAt: new Date('2026-08-15T00:00:00.000Z'),
    avatar: null,
    ...overrides,
  };
}

function createFixture() {
  const transaction = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    user: {
      create: vi.fn().mockResolvedValue(userRecord()),
      findFirst: vi.fn().mockResolvedValue(userRecord()),
      update: vi.fn().mockResolvedValue(userRecord()),
      count: vi.fn().mockResolvedValue(2),
    },
    employeeProfile: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue({
        userId: '30000000-0000-4000-8000-000000000001',
        cpf: '123.456.789-00',
        rg: '1234567-8',
        birthDate: new Date('1995-05-15T00:00:00.000Z'),
        phone: '(85) 98888-7777',
        personalEmail: 'colaborador@email.com',
        addressStreet: 'Rua A',
        addressNumber: '10',
        addressComplement: null,
        addressNeighborhood: 'Centro',
        addressCity: 'Fortaleza',
        addressState: 'CE',
        addressPostalCode: '60000-000',
        hireDate: new Date('2024-01-10T00:00:00.000Z'),
        notes: null,
        createdAt: new Date('2026-08-15T00:00:00.000Z'),
        updatedAt: new Date('2026-08-15T00:00:00.000Z'),
      }),
    },
  };
  const prisma = {
    user: {
      findFirst: vi.fn().mockResolvedValue({
        ...userRecord(),
        employeeProfile: null,
      }),
    },
    employeeRoleAssignment: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    $transaction: vi.fn(async (operation: unknown) => {
      if (typeof operation !== 'function') {
        throw new Error('Unexpected array transaction in this test.');
      }

      return (operation as (client: Prisma.TransactionClient) => Promise<unknown>)(
        transaction as unknown as Prisma.TransactionClient,
      );
    }),
  };
  const passwords = {
    hash: vi.fn().mockResolvedValue('argon2id-hash'),
  };
  const sessions = {
    revokeAllForUser: vi.fn().mockResolvedValue(1),
  };
  const audit = {
    record: vi.fn().mockResolvedValue('40000000-0000-4000-8000-000000000001'),
  };
  const service = new UserManagementService(
    prisma as unknown as PrismaService,
    passwords as unknown as PasswordService,
    sessions as unknown as SessionRevocationService,
    audit as unknown as AuditService,
  );

  return { service, prisma, transaction, passwords, sessions, audit };
}

describe('UserManagementService', () => {
  it('creates a user with normalized login, Argon2id output and atomic audit', async () => {
    const fixture = createFixture();

    const result = await fixture.service.create(
      'EMPLOYEE',
      EMPLOYEE_ACTIONS,
      actor,
      { name: ' João da Silva ', login: ' ＪＯＡＯ.SILVA ', password: 'safe-password-value' },
      context,
    );

    expect(fixture.passwords.hash).toHaveBeenCalledWith('safe-password-value');
    expect(fixture.transaction.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'João da Silva',
          login: 'ＪＯＡＯ.SILVA',
          normalizedLogin: 'joao.silva',
          passwordHash: 'argon2id-hash',
          role: 'EMPLOYEE',
        }),
      }),
    );
    expect(fixture.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: AuditAction.USER_CREATED, targetId: result.id }),
      fixture.transaction,
    );
    expect(result).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(fixture.audit.record.mock.calls)).not.toContain('argon2id-hash');
  });

  it('maps a case-insensitive unique-login violation to a safe conflict', async () => {
    const fixture = createFixture();
    fixture.prisma.$transaction.mockRejectedValueOnce({ code: 'P2002' });

    await expect(
      fixture.service.create(
        'EMPLOYEE',
        EMPLOYEE_ACTIONS,
        actor,
        { name: 'Outro usuário', login: 'JOAO.SILVA', password: 'safe-password-value' },
        context,
      ),
    ).rejects.toMatchObject({
      response: { code: 'LOGIN_ALREADY_EXISTS', message: 'Este login já está em uso.' },
    });
  });

  it('keeps role in the resource lookup predicate to prevent cross-role IDOR', async () => {
    const fixture = createFixture();
    fixture.prisma.user.findFirst.mockResolvedValueOnce(null);

    await expect(
      fixture.service.get('EMPLOYEE', '30000000-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({ response: { code: 'RESOURCE_NOT_FOUND' } });
    expect(fixture.prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: '30000000-0000-4000-8000-000000000001', role: 'EMPLOYEE' },
      }),
    );
  });

  it('rejects deactivation of the last active administrator', async () => {
    const fixture = createFixture();
    fixture.transaction.user.findFirst.mockResolvedValueOnce(userRecord({ role: 'ADMIN' }));
    fixture.transaction.user.count.mockResolvedValueOnce(1);

    await expect(
      fixture.service.updateStatus(
        'ADMIN',
        ADMIN_ACTIONS,
        actor,
        '30000000-0000-4000-8000-000000000001',
        false,
        context,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(fixture.transaction.user.update).not.toHaveBeenCalled();
    expect(fixture.sessions.revokeAllForUser).not.toHaveBeenCalled();
    expect(fixture.audit.record).not.toHaveBeenCalled();
  });

  it('deactivates, revokes sessions and audits in the same transaction', async () => {
    const fixture = createFixture();
    fixture.transaction.user.update.mockResolvedValueOnce(userRecord({ isActive: false }));

    const result = await fixture.service.updateStatus(
      'EMPLOYEE',
      EMPLOYEE_ACTIONS,
      actor,
      '30000000-0000-4000-8000-000000000001',
      false,
      context,
    );

    expect(result.isActive).toBe(false);
    expect(fixture.sessions.revokeAllForUser).toHaveBeenCalledWith(
      result.id,
      SessionRevocationReason.USER_DEACTIVATED,
      fixture.transaction,
    );
    expect(fixture.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.USER_DEACTIVATED,
        beforeState: expect.objectContaining({ isActive: true }),
        afterState: expect.objectContaining({ isActive: false }),
      }),
      fixture.transaction,
    );
  });

  it('resets a password without placing credentials or hashes in audit state', async () => {
    const fixture = createFixture();

    await fixture.service.resetPassword(
      'EMPLOYEE',
      EMPLOYEE_ACTIONS,
      actor,
      '30000000-0000-4000-8000-000000000001',
      'new-safe-password',
      context,
    );

    expect(fixture.transaction.user.update).toHaveBeenCalledWith({
      where: { id: '30000000-0000-4000-8000-000000000001' },
      data: { passwordHash: 'argon2id-hash' },
      select: { id: true },
    });
    expect(fixture.sessions.revokeAllForUser).toHaveBeenCalledWith(
      '30000000-0000-4000-8000-000000000001',
      SessionRevocationReason.PASSWORD_RESET,
      fixture.transaction,
    );
    const auditPayload = JSON.stringify(fixture.audit.record.mock.calls);
    expect(auditPayload).not.toContain('new-safe-password');
    expect(auditPayload).not.toContain('argon2id-hash');
  });

  it('toggles employee access to false and revokes all active sessions with ACCESS_DISABLED', async () => {
    const fixture = createFixture();
    fixture.transaction.user.findFirst.mockResolvedValue(userRecord({ accessEnabled: true }));
    fixture.transaction.user.update.mockResolvedValue(userRecord({ accessEnabled: false }));

    const result = await fixture.service.toggleAccess(
      'EMPLOYEE',
      actor,
      '30000000-0000-4000-8000-000000000001',
      { accessEnabled: false },
      context,
    );

    expect(result.accessEnabled).toBe(false);
    expect(fixture.sessions.revokeAllForUser).toHaveBeenCalledWith(
      '30000000-0000-4000-8000-000000000001',
      SessionRevocationReason.ACCESS_DISABLED,
      fixture.transaction,
    );
    expect(fixture.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.EMPLOYEE_ACCESS_UPDATED,
        beforeState: { accessEnabled: true },
        afterState: { accessEnabled: false },
      }),
      fixture.transaction,
    );
    expect(fixture.audit.record.mock.calls[0]?.[0]).not.toHaveProperty('metadata');
  });

  it('revokes every session when the password is changed through the access route', async () => {
    const fixture = createFixture();
    fixture.transaction.user.findFirst.mockResolvedValue(userRecord({ accessEnabled: true }));

    await fixture.service.toggleAccess(
      'EMPLOYEE',
      actor,
      '30000000-0000-4000-8000-000000000001',
      { accessEnabled: true, password: 'new-safe-password' },
      context,
    );

    expect(fixture.transaction.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { accessEnabled: true, passwordHash: 'argon2id-hash' } }),
    );
    expect(fixture.sessions.revokeAllForUser).toHaveBeenCalledWith(
      '30000000-0000-4000-8000-000000000001',
      SessionRevocationReason.PASSWORD_RESET,
      fixture.transaction,
    );
    expect(fixture.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.EMPLOYEE_ACCESS_UPDATED,
        metadata: { credentialChanged: true },
      }),
      fixture.transaction,
    );
    expect(JSON.stringify(fixture.audit.record.mock.calls)).not.toContain('new-safe-password');
  });

  it('requires password when enabling access for user with disabled access', async () => {
    const fixture = createFixture();
    fixture.transaction.user.findFirst.mockResolvedValue(userRecord({ accessEnabled: false }));

    await expect(
      fixture.service.toggleAccess(
        'EMPLOYEE',
        actor,
        '30000000-0000-4000-8000-000000000001',
        { accessEnabled: true },
        context,
      ),
    ).rejects.toThrow('Uma senha válida é obrigatória');
  });

  it('retrieves employee profile accurately', async () => {
    const fixture = createFixture();

    const profile = await fixture.service.getEmployeeProfile(
      '30000000-0000-4000-8000-000000000001',
    );

    expect(profile.userId).toBe('30000000-0000-4000-8000-000000000001');
    expect(profile.accessEnabled).toBe(true);
    expect(profile.isActive).toBe(true);
    expect(profile.roleAssignment).toBeNull();
  });

  it('includes the current principal role assignment in the employee profile', async () => {
    const fixture = createFixture();
    fixture.prisma.employeeRoleAssignment.findFirst.mockResolvedValue({
      id: '50000000-0000-4000-8000-000000000001',
      employeeId: '30000000-0000-4000-8000-000000000001',
      jobRoleId: '50000000-0000-4000-8000-000000000002',
      jobRoleVersionId: '50000000-0000-4000-8000-000000000003',
      startDate: new Date('2026-01-15T00:00:00.000Z'),
      endDate: null,
      isPrincipal: true,
      notes: null,
      createdAt: new Date('2026-01-15T12:00:00.000Z'),
      jobRole: { title: 'Mecânico Geral de Motocicletas' },
      jobRoleVersion: { versionNumber: 2 },
    });

    const profile = await fixture.service.getEmployeeProfile(
      '30000000-0000-4000-8000-000000000001',
    );

    expect(profile.roleAssignment).toMatchObject({
      roleTitle: 'Mecânico Geral de Motocicletas',
      versionNumber: 2,
      startDate: '2026-01-15',
      endDate: null,
    });
  });

  it('updates employee profile with upsert and logs audit event', async () => {
    const fixture = createFixture();

    const updated = await fixture.service.updateEmployeeProfile(
      actor,
      '30000000-0000-4000-8000-000000000001',
      {
        cpf: '123.456.789-00',
        rg: '1234567-8',
        birthDate: '1995-05-15',
        phone: '(85) 98888-7777',
      },
      context,
    );

    expect(updated.cpf).toBe('123.456.789-00');
    expect(fixture.transaction.employeeProfile.upsert).toHaveBeenCalled();
    expect(fixture.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: AuditAction.EMPLOYEE_PROFILE_UPDATED,
        targetId: '30000000-0000-4000-8000-000000000001',
      }),
      fixture.transaction,
    );
  });
});
