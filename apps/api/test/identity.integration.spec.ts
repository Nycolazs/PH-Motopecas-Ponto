import { createHash, randomUUID } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { PasswordService } from '../src/auth/password.service.js';
import { configureApplication } from '../src/bootstrap.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { AuditAction, SessionRevocationReason, UserRole } from '../src/generated/prisma/client.js';
import { clearApplicationData } from './database-test-helpers.js';

const ADMIN_PASSWORD = 'admin-password-123';
const EMPLOYEE_PASSWORD = 'employee-password-123';
const NEW_PASSWORD = 'employee-password-456';

describe('identity provider with real PostgreSQL', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let passwords: PasswordService;
  let adminPasswordHash: string;
  let employeePasswordHash: string;
  let adminId: string;
  let employeeId: string;
  let adminToken: string;
  let ownToken: string;

  beforeAll(async () => {
    const moduleReference = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleReference.createNestApplication<NestExpressApplication>();
    configureApplication(app);
    await app.init();

    prisma = app.get(PrismaService);
    passwords = app.get(PasswordService);
    [adminPasswordHash, employeePasswordHash] = await Promise.all([
      passwords.hash(ADMIN_PASSWORD),
      passwords.hash(EMPLOYEE_PASSWORD),
    ]);
  });

  beforeEach(async () => {
    await clearApplicationData(prisma);
    const admin = await prisma.user.create({
      data: {
        name: 'Administradora de teste',
        login: 'admin.identity',
        normalizedLogin: 'admin.identity',
        passwordHash: adminPasswordHash,
        role: UserRole.ADMIN,
      },
    });
    const employee = await prisma.user.create({
      data: {
        name: 'Funcionário de teste',
        login: 'employee.identity',
        normalizedLogin: 'employee.identity',
        passwordHash: employeePasswordHash,
        role: UserRole.EMPLOYEE,
        employeeProfile: { create: { cpf: '123.456.789-00', phone: '85999990000' } },
      },
    });
    adminId = admin.id;
    employeeId = employee.id;
    adminToken = await login('admin.identity', ADMIN_PASSWORD);
  });

  afterAll(async () => {
    await clearApplicationData(prisma);
    await app.close();
  });

  async function login(loginName: string, password: string): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ login: loginName, password })
      .expect(200);
    return response.body.accessToken as string;
  }

  function asAdmin(method: 'get' | 'post' | 'patch', path: string) {
    return request(app.getHttpServer())[method](path).auth(adminToken, { type: 'bearer' });
  }

  async function connect(name = 'Sistema de vendas'): Promise<{ id: string; key: string }> {
    const response = await asAdmin('post', '/identity-clients').send({ name }).expect(201);
    return { id: response.body.client.id as string, key: response.body.key as string };
  }

  function verify(key: string, userId: string, password: string) {
    return request(app.getHttpServer())
      .post('/identity/verify')
      .set('X-Identity-Key', key)
      .send({ userId, password });
  }

  async function sessionStatus(token: string): Promise<number> {
    const response = await request(app.getHttpServer())
      .get('/auth/me')
      .auth(token, { type: 'bearer' });
    return response.status;
  }

  async function listedEmployee(key: string): Promise<Record<string, unknown>> {
    const response = await request(app.getHttpServer())
      .get('/identity/users')
      .set('X-Identity-Key', key)
      .expect(200);
    return (response.body.users as Array<Record<string, unknown>>).find(
      (user) => user.id === employeeId,
    )!;
  }

  describe('connected systems', () => {
    it('shows the key once, stores only its hash and audits the connection', async () => {
      const created = await asAdmin('post', '/identity-clients')
        .send({ name: '  Sistema de vendas  ' })
        .expect(201);
      const key = created.body.key as string;
      expect(key).toMatch(/^ponto_[A-Za-z0-9_-]{43}$/);
      expect(created.headers['cache-control']).toBe('no-store');
      expect(created.body.client).toEqual({
        id: expect.any(String),
        name: 'Sistema de vendas',
        keyPrefix: key.slice(0, 12),
        createdBy: { id: adminId, name: 'Administradora de teste' },
        createdAt: expect.any(String),
        lastUsedAt: null,
        revokedAt: null,
        revokedBy: null,
      });

      const stored = await prisma.identityClient.findUniqueOrThrow({
        where: { id: created.body.client.id as string },
      });
      expect(stored.keyHash).toBe(createHash('sha256').update(key).digest('hex'));

      const list = await asAdmin('get', '/identity-clients').expect(200);
      expect(list.body).toEqual([created.body.client]);
      const exposed = JSON.stringify([list.body, await prisma.auditLog.findMany()]);
      expect(exposed).not.toContain(key);
      expect(exposed).not.toContain(stored.keyHash);

      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: AuditAction.IDENTITY_CLIENT_CREATED },
      });
      expect(audit).toMatchObject({
        actorId: adminId,
        targetType: 'IDENTITY_CLIENT',
        targetId: stored.id,
        afterState: { system: 'Sistema de vendas', keyPrefix: stored.keyPrefix, connected: true },
      });
    });

    it('keeps one connected system per name and frees the name after a revocation', async () => {
      const { id } = await connect('Vendas');
      const duplicate = await asAdmin('post', '/identity-clients')
        .send({ name: 'VENDAS' })
        .expect(409);
      expect(duplicate.body.code).toBe('IDENTITY_CLIENT_NAME_IN_USE');

      const revoked = await asAdmin('post', `/identity-clients/${id}/revoke`).expect(200);
      expect(revoked.body).toMatchObject({
        revokedAt: expect.any(String),
        revokedBy: { id: adminId },
      });
      // A repeated click changes nothing and is not audited twice.
      const repeated = await asAdmin('post', `/identity-clients/${id}/revoke`).expect(200);
      expect(repeated.body.revokedAt).toBe(revoked.body.revokedAt);
      expect(
        await prisma.auditLog.count({ where: { action: AuditAction.IDENTITY_CLIENT_REVOKED } }),
      ).toBe(1);

      await connect('Vendas');
      const list = await asAdmin('get', '/identity-clients').expect(200);
      expect(list.body).toHaveLength(2);
      expect(list.body[0].revokedAt).toBeNull();
    });

    it('is for administrators only and validates what it receives', async () => {
      const employeeToken = await login('employee.identity', EMPLOYEE_PASSWORD);
      for (const [method, path] of [
        ['get', '/identity-clients'],
        ['post', '/identity-clients'],
        ['post', `/identity-clients/${adminId}/revoke`],
      ] as const) {
        const server = request(app.getHttpServer());
        await server[method](path).expect(401);
        await server[method](path).auth(employeeToken, { type: 'bearer' }).expect(403);
      }

      await asAdmin('post', '/identity-clients').send({ name: ' a ' }).expect(400);
      await asAdmin('post', '/identity-clients')
        .send({ name: 'x'.repeat(81) })
        .expect(400);
      await asAdmin('post', `/identity-clients/${adminId}/revoke`).expect(404);
    });
  });

  describe('machine authentication', () => {
    it('refuses a missing, wrong or revoked key and a person token', async () => {
      const { id, key } = await connect();
      const server = app.getHttpServer();
      const refused = [
        await request(server).get('/identity/users'),
        await request(server).get('/identity/users').auth(adminToken, { type: 'bearer' }),
        await request(server).get('/identity/users').set('X-Identity-Key', `${key}x`),
        await verify('ponto_wrong', employeeId, EMPLOYEE_PASSWORD),
      ];
      await asAdmin('post', `/identity-clients/${id}/revoke`).expect(200);
      refused.push(
        await request(server).get('/identity/users').set('X-Identity-Key', key),
        await verify(key, employeeId, EMPLOYEE_PASSWORD),
      );

      for (const response of refused) {
        expect(response.status).toBe(401);
        expect(response.body).toEqual({
          status: 401,
          code: 'IDENTITY_KEY_INVALID',
          message: expect.any(String),
          requestId: expect.any(String),
          timestamp: expect.any(String),
        });
      }
    });

    it('opens no other route with the key', async () => {
      const { key } = await connect();
      for (const path of ['/employees', '/audit-logs', '/identity-clients', '/users/me']) {
        await request(app.getHttpServer()).get(path).set('X-Identity-Key', key).expect(401);
      }
    });

    it('records the last use at most once per minute', async () => {
      const { id, key } = await connect();
      const lastUse = async () =>
        (await prisma.identityClient.findUniqueOrThrow({ where: { id } })).lastUsedAt;
      expect(await lastUse()).toBeNull();

      await listedEmployee(key);
      const first = await lastUse();
      expect(first).not.toBeNull();
      await listedEmployee(key);
      expect(await lastUse()).toEqual(first);

      const old = new Date(Date.now() - 61_000);
      await prisma.identityClient.update({ where: { id }, data: { lastUsedAt: old } });
      await listedEmployee(key);
      expect((await lastUse())!.getTime()).toBeGreaterThan(old.getTime());
    });
  });

  describe('GET /identity/users', () => {
    it('lists everyone, inactive included, with the contract fields only', async () => {
      const { key } = await connect();
      await prisma.user.create({
        data: {
          name: 'Zeca Desligado',
          login: 'zeca',
          normalizedLogin: 'zeca',
          passwordHash: employeePasswordHash,
          role: UserRole.EMPLOYEE,
          isActive: false,
        },
      });
      await prisma.user.update({ where: { id: employeeId }, data: { accessEnabled: false } });

      const response = await request(app.getHttpServer())
        .get('/identity/users')
        .set('X-Identity-Key', key)
        .expect(200);

      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        generatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/),
        users: [
          {
            id: adminId,
            name: 'Administradora de teste',
            login: 'admin.identity',
            role: 'ADMIN',
            active: true,
            credentialVersion: 1,
          },
          {
            id: employeeId,
            name: 'Funcionário de teste',
            login: 'employee.identity',
            role: 'EMPLOYEE',
            active: false,
            credentialVersion: 1,
          },
          expect.objectContaining({ login: 'zeca', active: false }),
        ],
      });
    });
  });

  describe('POST /identity/verify', () => {
    it('confirms the password without opening a session and audits the system', async () => {
      const { id, key } = await connect();

      const response = await verify(key, employeeId, EMPLOYEE_PASSWORD).expect(200);
      expect(response.body).toEqual({
        valid: true,
        user: {
          id: employeeId,
          name: 'Funcionário de teste',
          login: 'employee.identity',
          role: 'EMPLOYEE',
          active: true,
          credentialVersion: 1,
        },
      });
      expect(await prisma.refreshSession.count({ where: { userId: employeeId } })).toBe(0);

      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: AuditAction.IDENTITY_VERIFY_SUCCEEDED },
      });
      expect(audit).toMatchObject({
        actorId: employeeId,
        outcome: 'SUCCESS',
        targetType: 'IDENTITY_CLIENT',
        targetId: id,
        metadata: { system: 'Sistema de vendas' },
      });
      // The administrator can read the new rows on the audit screen.
      const logs = await asAdmin('get', '/audit-logs?action=IDENTITY_VERIFY_SUCCEEDED').expect(200);
      expect(logs.body.items).toHaveLength(1);
    });

    it('reveals an inactive account only to who knows the password', async () => {
      const { key } = await connect();
      const invalid = { valid: false, reason: 'INVALID_CREDENTIALS' };

      const wrong = await verify(key, employeeId, 'senha-errada').expect(200);
      expect(wrong.body).toEqual(invalid);
      const unknown = await verify(
        key,
        '00000000-0000-4000-8000-000000000000',
        EMPLOYEE_PASSWORD,
      ).expect(200);
      expect(unknown.body).toEqual(invalid);

      for (const blocked of [{ isActive: false }, { isActive: true, accessEnabled: false }]) {
        await prisma.user.update({ where: { id: employeeId }, data: blocked });
        const inactive = await verify(key, employeeId, EMPLOYEE_PASSWORD).expect(200);
        expect(inactive.body).toEqual({ valid: false, reason: 'INACTIVE' });
        const stillWrong = await verify(key, employeeId, 'senha-errada').expect(200);
        expect(stillWrong.body).toEqual(invalid);
      }

      await prisma.user.update({ where: { id: employeeId }, data: { accessEnabled: true } });
      const reactivated = await verify(key, employeeId, EMPLOYEE_PASSWORD).expect(200);
      expect(reactivated.body.valid).toBe(true);

      const audits = JSON.stringify(
        await prisma.auditLog.findMany({ where: { action: AuditAction.IDENTITY_VERIFY_FAILED } }),
      );
      expect(audits).not.toContain('senha-errada');
      expect(audits).not.toContain(EMPLOYEE_PASSWORD);
    });

    it('rejects an invalid body with VALIDATION_ERROR', async () => {
      const { key } = await connect();
      for (const body of [
        {},
        { userId: employeeId },
        { userId: 'joao', password: 'x' },
        { userId: employeeId, password: '' },
        { userId: employeeId, password: 'x', login: 'joao' },
      ]) {
        const response = await request(app.getHttpServer())
          .post('/identity/verify')
          .set('X-Identity-Key', key)
          .send(body)
          .expect(400);
        expect(response.body.code).toBe('VALIDATION_ERROR');
      }
    });

    it('answers 5xx, never "wrong password", when the verification itself fails', async () => {
      const { key } = await connect();
      // Accepted by the column, impossible for Argon2 to read.
      await prisma.user.update({
        where: { id: employeeId },
        data: { passwordHash: 'damaged-hash-that-is-not-argon2' },
      });

      const response = await verify(key, employeeId, EMPLOYEE_PASSWORD).expect(500);
      expect(response.body.code).toBe('INTERNAL_SERVER_ERROR');
    });

    it('does not accept a password replaced while it was being checked', async () => {
      const { key } = await connect();
      const verifyOrThrow = passwords.verifyOrThrow.bind(passwords);
      vi.spyOn(passwords, 'verifyOrThrow').mockImplementationOnce(async (password, hash) => {
        const result = await verifyOrThrow(password, hash);
        await asAdmin('post', `/employees/${employeeId}/password-reset`)
          .send({ password: NEW_PASSWORD })
          .expect(204);
        return result;
      });

      const response = await verify(key, employeeId, EMPLOYEE_PASSWORD).expect(200);
      expect(response.body).toEqual({ valid: false, reason: 'INVALID_CREDENTIALS' });
    });
  });

  describe('credential version', () => {
    it('changes with every password change and with nothing else', async () => {
      const { key } = await connect();
      const version = async () => (await listedEmployee(key)).credentialVersion;
      expect(await version()).toBe(1);

      await asAdmin('patch', `/employees/${employeeId}`)
        .send({ name: 'Outro Nome', login: 'outro.login' })
        .expect(200);
      await asAdmin('patch', `/employees/${employeeId}/status`)
        .send({ isActive: false })
        .expect(200);
      await asAdmin('patch', `/employees/${employeeId}/status`)
        .send({ isActive: true })
        .expect(200);
      expect(await listedEmployee(key)).toMatchObject({
        name: 'Outro Nome',
        login: 'outro.login',
        active: true,
        credentialVersion: 1,
      });

      await asAdmin('post', `/employees/${employeeId}/password-reset`)
        .send({ password: NEW_PASSWORD })
        .expect(204);
      expect(await version()).toBe(2);

      await asAdmin('patch', `/employees/${employeeId}/access`)
        .send({ accessEnabled: true, password: 'another-password-789' })
        .expect(200);
      expect(await version()).toBe(3);

      const token = await login('outro.login', 'another-password-789');
      await request(app.getHttpServer())
        .post('/users/me/change-password')
        .auth(token, { type: 'bearer' })
        .send({ currentPassword: 'another-password-789', newPassword: EMPLOYEE_PASSWORD })
        .expect(204);
      expect(await version()).toBe(4);

      // Scripts and manual SQL are covered too: the database counts, not the code.
      await prisma.$executeRaw`UPDATE users SET password_hash = ${employeePasswordHash} WHERE id = ${employeeId}::uuid`;
      expect(await version()).toBe(5);
      await prisma.$executeRaw`UPDATE users SET password_hash = password_hash WHERE id = ${employeeId}::uuid`;
      expect(await version()).toBe(5);
    });

    it('adds no field to the responses that installed apps validate strictly', async () => {
      const sessionUser = ['id', 'login', 'name', 'role'];
      const managedUser = [
        ...['accessEnabled', 'createdAt', 'hasAvatar', 'id', 'isActive'],
        ...['login', 'name', 'role', 'updatedAt'],
      ];
      const signIn = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ login: 'employee.identity', password: EMPLOYEE_PASSWORD })
        .expect(200);
      expect(Object.keys(signIn.body.user as object).sort()).toEqual(sessionUser);

      const [profile, employee, admins] = [
        await asAdmin('get', '/users/me').expect(200),
        await asAdmin('get', `/employees/${employeeId}`).expect(200),
        await asAdmin('get', '/admins').expect(200),
      ];
      for (const user of [profile.body, employee.body, admins.body.items[0]] as object[]) {
        expect(Object.keys(user).sort()).toEqual(managedUser);
      }
    });
  });

  describe('a changed password ends the old sessions here too', () => {
    it('keeps only the session that changed its own password', async () => {
      const first = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ login: 'employee.identity', password: EMPLOYEE_PASSWORD })
        .expect(200);
      const other = await login('employee.identity', EMPLOYEE_PASSWORD);
      // A rotated session is still the same sign-in and must survive.
      const current = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: first.body.refreshToken })
        .expect(200);

      await request(app.getHttpServer())
        .post('/users/me/change-password')
        .auth(first.body.accessToken as string, { type: 'bearer' })
        .send({ currentPassword: EMPLOYEE_PASSWORD, newPassword: NEW_PASSWORD })
        .expect(204);

      expect(await sessionStatus(current.body.accessToken as string)).toBe(200);
      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refreshToken: current.body.refreshToken })
        .expect(200);
      expect(await sessionStatus(other)).toBe(401);
      expect(await sessionStatus(adminToken)).toBe(200);
      expect(
        await prisma.refreshSession.findMany({
          where: { userId: employeeId, revokedAt: { not: null } },
          select: { revocationReason: true },
        }),
      ).toEqual([{ revocationReason: SessionRevocationReason.PASSWORD_RESET }]);
    });

    it('signs the person out when an administrator changes the password through the access route', async () => {
      const token = await login('employee.identity', EMPLOYEE_PASSWORD);

      await asAdmin('patch', `/employees/${employeeId}/access`)
        .send({ accessEnabled: true, password: NEW_PASSWORD })
        .expect(200);

      expect(await sessionStatus(token)).toBe(401);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: AuditAction.EMPLOYEE_ACCESS_UPDATED },
      });
      expect(audit.metadata).toEqual({ credentialChanged: true });
      await login('employee.identity', NEW_PASSWORD);
    });

    describe.each([
      [
        'the administrator reset',
        async () => {
          await asAdmin('post', `/employees/${employeeId}/password-reset`)
            .send({ password: NEW_PASSWORD })
            .expect(204);
        },
      ],
      [
        'the access route',
        async () => {
          await asAdmin('patch', `/employees/${employeeId}/access`)
            .send({ accessEnabled: true, password: NEW_PASSWORD })
            .expect(200);
        },
      ],
      [
        'the own password change',
        async () => {
          await request(app.getHttpServer())
            .post('/users/me/change-password')
            .auth(ownToken, { type: 'bearer' })
            .send({ currentPassword: EMPLOYEE_PASSWORD, newPassword: NEW_PASSWORD })
            .expect(204);
        },
      ],
    ])('a sign-in with the old password during %s', (_name, change) => {
      const lateSessionHash = createHash('sha256').update('late session').digest('hex');

      beforeEach(async () => {
        ownToken = await login('employee.identity', EMPLOYEE_PASSWORD);
      });

      // The same steps and isolation of a sign-in: read the person, then create the session.
      function signIn(steps: { beforeCreate?: () => Promise<void>; afterCreate?: () => void }) {
        return prisma.$transaction(
          async (transaction) => {
            await transaction.user.findUnique({ where: { id: employeeId } });
            await steps.beforeCreate?.();
            await transaction.refreshSession.create({
              data: {
                userId: employeeId,
                familyId: randomUUID(),
                tokenHash: lateSessionHash,
                expiresAt: new Date(Date.now() + 60_000),
                absoluteExpiresAt: new Date(Date.now() + 60_000),
              },
            });
            steps.afterCreate?.();
            await new Promise((resolve) => setTimeout(resolve, 600));
          },
          { isolationLevel: 'Serializable', timeout: 10_000 },
        );
      }

      it('is refused when the change commits first', async () => {
        await expect(signIn({ beforeCreate: change })).rejects.toMatchObject({ code: 'P2034' });
      });

      it('is revoked when the sign-in commits first', async () => {
        let pendingChange: Promise<void> | undefined;
        await signIn({ afterCreate: () => void (pendingChange = change()) });
        await pendingChange;

        const session = await prisma.refreshSession.findUniqueOrThrow({
          where: { tokenHash: lateSessionHash },
        });
        expect(session.revocationReason).toBe(SessionRevocationReason.PASSWORD_RESET);
      });
    });

    it('refuses the own change when an administrator resets the password meanwhile', async () => {
      const token = await login('employee.identity', EMPLOYEE_PASSWORD);
      const hash = passwords.hash.bind(passwords);
      vi.spyOn(passwords, 'hash').mockImplementationOnce(async (password) => {
        await asAdmin('post', `/employees/${employeeId}/password-reset`)
          .send({ password: 'set-by-the-admin' })
          .expect(204);
        return hash(password);
      });

      const response = await request(app.getHttpServer())
        .post('/users/me/change-password')
        .auth(token, { type: 'bearer' })
        .send({ currentPassword: EMPLOYEE_PASSWORD, newPassword: NEW_PASSWORD })
        .expect(400);
      expect(response.body.code).toBe('INVALID_CURRENT_PASSWORD');
      await login('employee.identity', 'set-by-the-admin');
    });
  });
});
