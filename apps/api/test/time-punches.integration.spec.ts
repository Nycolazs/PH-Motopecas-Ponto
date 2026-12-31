import { randomUUID } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module.js';
import { ATTENDANCE_CLOCK } from '../src/attendance/attendance-clock.js';
import { PasswordService } from '../src/auth/password.service.js';
import { configureApplication } from '../src/bootstrap.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  AuditAction,
  TimePunchKind,
  TimePunchOrigin,
  UserRole,
  Weekday,
} from '../src/generated/prisma/client.js';
import { TIME_PUNCH_CLOCK } from '../src/time-punches/clock.js';
import { EffectiveTimePunchService } from '../src/time-punches/effective-time-punch.service.js';
import { clearApplicationData } from './database-test-helpers.js';

const ADMIN_PASSWORD = 'admin-punch-password';
const EMPLOYEE_PASSWORD = 'employee-punch-password';
const WORK_DATE = '2026-01-05';

function baselineScheduleDays() {
  return Object.values(Weekday).map((weekday) => {
    if (weekday === Weekday.SUNDAY) {
      return {
        weekday,
        isOpen: false,
        openingMinute: null,
        closingMinute: null,
        lunchEnabled: false,
        lunchStartMinute: null,
        lunchEndMinute: null,
      };
    }
    if (weekday === Weekday.SATURDAY) {
      return {
        weekday,
        isOpen: true,
        openingMinute: 480,
        closingMinute: 720,
        lunchEnabled: false,
        lunchStartMinute: null,
        lunchEndMinute: null,
      };
    }
    return {
      weekday,
      isOpen: true,
      openingMinute: 480,
      closingMinute: 1_020,
      lunchEnabled: true,
      lunchStartMinute: 720,
      lunchEndMinute: 780,
    };
  });
}

describe('authoritative and idempotent time punches with real PostgreSQL', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let adminPasswordHash: string;
  let employeePasswordHash: string;
  let adminId: string;
  let employeeId: string;
  let adminAccessToken: string;
  let employeeAccessToken: string;
  let clockInstant = new Date('2026-01-05T11:00:00.000Z');

  const setClock = (instant: string): void => {
    clockInstant = new Date(instant);
  };

  beforeAll(async () => {
    const moduleReference = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TIME_PUNCH_CLOCK)
      .useValue(() => new Date(clockInstant.getTime()))
      .overrideProvider(ATTENDANCE_CLOCK)
      .useValue(() => new Date(clockInstant.getTime()))
      .compile();
    app = moduleReference.createNestApplication<NestExpressApplication>();
    configureApplication(app);
    await app.init();

    prisma = app.get(PrismaService);
    const passwords = app.get(PasswordService);
    [adminPasswordHash, employeePasswordHash] = await Promise.all([
      passwords.hash(ADMIN_PASSWORD),
      passwords.hash(EMPLOYEE_PASSWORD),
    ]);
  });

  beforeEach(async () => {
    setClock('2026-01-05T11:00:00.000Z');
    await clearApplicationData(prisma);
    const [admin, employee] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'Administrador de pontos',
          login: 'admin.punches',
          normalizedLogin: 'admin.punches',
          passwordHash: adminPasswordHash,
          role: UserRole.ADMIN,
          createdAt: new Date('2015-01-01T00:00:00.000Z'),
        },
      }),
      prisma.user.create({
        data: {
          name: 'Funcionário de pontos',
          login: 'employee.punches',
          normalizedLogin: 'employee.punches',
          passwordHash: employeePasswordHash,
          role: UserRole.EMPLOYEE,
          createdAt: new Date('2015-01-01T00:00:00.000Z'),
        },
      }),
    ]);
    adminId = admin.id;
    employeeId = employee.id;
    await prisma.businessScheduleVersion.create({
      data: {
        effectiveDate: new Date('2015-01-01T00:00:00.000Z'),
        createdById: adminId,
        days: { create: baselineScheduleDays() },
      },
    });

    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ login: 'admin.punches', password: ADMIN_PASSWORD })
      .expect(200);
    const employeeLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ login: 'employee.punches', password: EMPLOYEE_PASSWORD })
      .expect(200);
    adminAccessToken = adminLogin.body.accessToken as string;
    employeeAccessToken = employeeLogin.body.accessToken as string;
  });

  afterAll(async () => {
    await clearApplicationData(prisma);
    await app.close();
  });

  async function punch(idempotencyKey = randomUUID()) {
    return request(app.getHttpServer())
      .post('/time-punches')
      .set('Idempotency-Key', idempotencyKey)
      .auth(employeeAccessToken, { type: 'bearer' })
      .send({});
  }

  async function insertManual(occurredAt: string, reason: string, idempotencyKey = randomUUID()) {
    return request(app.getHttpServer())
      .post('/time-punches/manual')
      .set('Idempotency-Key', idempotencyKey)
      .auth(adminAccessToken, { type: 'bearer' })
      .send({ employeeId, occurredAt, reason });
  }

  it('uses server time, serializes concurrent retries, alternates intervals, and blocks rapid duplicates', async () => {
    const key = randomUUID();
    const [first, replay] = await Promise.all([punch(key), punch(key)]);
    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(first.body.punch.id).toBe(replay.body.punch.id);
    expect([
      first.headers['idempotency-replayed'],
      replay.headers['idempotency-replayed'],
    ]).toContain('true');
    expect(first.body.punch).toMatchObject({
      occurredAt: '2026-01-05T11:00:00.000Z',
      kind: TimePunchKind.CLOCK_IN,
      origin: TimePunchOrigin.EMPLOYEE,
    });
    expect(await prisma.timePunch.count({ where: { employeeId } })).toBe(1);

    const current = await request(app.getHttpServer())
      .get('/attendance/today')
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(current.body).toMatchObject({
      businessDate: WORK_DATE,
      isFinalized: false,
      workState: 'WORKING',
      status: null,
      balanceMinutes: null,
      punchCount: 1,
    });

    setClock('2026-01-05T11:00:05.000Z');
    const duplicate = await punch();
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('DUPLICATE_PUNCH_WINDOW');

    for (const instant of [
      '2026-01-05T15:00:00.000Z',
      '2026-01-05T16:00:00.000Z',
      '2026-01-05T20:00:00.000Z',
    ]) {
      setClock(instant);
      const response = await punch();
      expect(response.status).toBe(201);
      if (instant === '2026-01-05T20:00:00.000Z') {
        expect(response.body.dailySummary).toMatchObject({
          expectedMinutes: 480,
          workedMinutes: 480,
          balanceMinutes: 0,
          status: 'NORMAL',
          punchCount: 4,
        });
      }
    }

    const persisted = await prisma.timePunch.findMany({
      where: { employeeId },
      orderBy: { occurredAt: 'asc' },
      select: { occurredAt: true, kind: true },
    });
    expect(persisted.map((entry) => entry.kind)).toEqual([
      TimePunchKind.CLOCK_IN,
      TimePunchKind.CLOCK_OUT,
      TimePunchKind.CLOCK_IN,
      TimePunchKind.CLOCK_OUT,
    ]);
    expect(persisted.map((entry) => entry.occurredAt.toISOString())).toEqual([
      '2026-01-05T11:00:00.000Z',
      '2026-01-05T15:00:00.000Z',
      '2026-01-05T16:00:00.000Z',
      '2026-01-05T20:00:00.000Z',
    ]);

    setClock('2026-01-06T11:00:00.000Z');
    const history = await request(app.getHttpServer())
      .get('/attendance/history')
      .query({ from: WORK_DATE, to: WORK_DATE })
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(history.body.days[0]).toMatchObject({
      isFinalized: true,
      status: 'NORMAL',
      workedMinutes: 480,
      expectedMinutes: 480,
      balanceMinutes: 0,
    });
  });

  it('keeps original punches immutable while multiple corrections recalculate reports and audit every change', async () => {
    setClock('2026-01-20T15:00:00.000Z');
    const inserted = [];
    for (const [occurredAt, reason] of [
      ['2026-01-05T08:00:00-03:00', 'Entrada não registrada'],
      ['2026-01-05T12:00:00-03:00', 'Saída para almoço não registrada'],
      ['2026-01-05T13:00:00-03:00', 'Volta do almoço não registrada'],
      ['2026-01-05T15:00:00-03:00', 'Saída registrada incorretamente'],
    ] as const) {
      const response = await insertManual(occurredAt, reason);
      expect(response.status).toBe(201);
      inserted.push(response.body.punch);
    }
    const target = inserted.at(-1)!;
    expect(target).toMatchObject({
      occurredAt: '2026-01-05T18:00:00.000Z',
      effectiveOccurredAt: '2026-01-05T18:00:00.000Z',
      kind: TimePunchKind.CLOCK_OUT,
      origin: TimePunchOrigin.ADMIN_INSERTION,
    });

    const firstCorrectionKey = randomUUID();
    const firstCorrection = await request(app.getHttpServer())
      .post(`/time-punches/${target.id}/adjustments`)
      .set('Idempotency-Key', firstCorrectionKey)
      .auth(adminAccessToken, { type: 'bearer' })
      .send({
        correctedOccurredAt: '2026-01-05T17:00:00-03:00',
        expectedCurrentOccurredAt: '2026-01-05T15:00:00-03:00',
        expectedSequence: 0,
        reason: 'Correção confirmada pelo funcionário',
      })
      .expect(201);
    expect(firstCorrection.body.dailySummary).toMatchObject({
      workedMinutes: 480,
      balanceMinutes: 0,
      status: 'NORMAL',
      correctionCount: 1,
    });

    const afterFirst = await request(app.getHttpServer())
      .get('/attendance/history')
      .query({ from: WORK_DATE, to: WORK_DATE })
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(afterFirst.body.days[0]).toMatchObject({
      workedMinutes: 480,
      balanceMinutes: 0,
      status: 'NORMAL',
      correctionCount: 1,
    });

    const secondCorrectionKey = randomUUID();
    const secondCorrectionBody = {
      correctedOccurredAt: '2026-01-05T18:00:00-03:00',
      expectedCurrentOccurredAt: '2026-01-05T17:00:00-03:00',
      expectedSequence: 1,
      reason: 'Revisão final aprovada pelo administrador',
    };
    const secondCorrection = await request(app.getHttpServer())
      .post(`/time-punches/${target.id}/adjustments`)
      .set('Idempotency-Key', secondCorrectionKey)
      .auth(adminAccessToken, { type: 'bearer' })
      .send(secondCorrectionBody)
      .expect(201);
    expect(secondCorrection.body.dailySummary).toMatchObject({
      workedMinutes: 540,
      balanceMinutes: 60,
      status: 'OVERTIME',
      correctionCount: 2,
    });

    const replay = await request(app.getHttpServer())
      .post(`/time-punches/${target.id}/adjustments`)
      .set('Idempotency-Key', secondCorrectionKey)
      .auth(adminAccessToken, { type: 'bearer' })
      .send(secondCorrectionBody)
      .expect(201);
    expect(replay.headers['idempotency-replayed']).toBe('true');
    expect(replay.body.auditEventId).toBe(secondCorrection.body.auditEventId);

    const stale = await request(app.getHttpServer())
      .post(`/time-punches/${target.id}/adjustments`)
      .set('Idempotency-Key', randomUUID())
      .auth(adminAccessToken, { type: 'bearer' })
      .send({
        correctedOccurredAt: '2026-01-05T16:30:00-03:00',
        expectedCurrentOccurredAt: '2026-01-05T15:00:00-03:00',
        expectedSequence: 0,
        reason: 'Tentativa com versão antiga',
      })
      .expect(409);
    expect(stale.body.code).toBe('STALE_ADJUSTMENT_VERSION');

    const mismatchedReplay = await request(app.getHttpServer())
      .post(`/time-punches/${target.id}/adjustments`)
      .set('Idempotency-Key', secondCorrectionKey)
      .auth(adminAccessToken, { type: 'bearer' })
      .send({ ...secondCorrectionBody, reason: 'Outro motivo' })
      .expect(409);
    expect(mismatchedReplay.body.code).toBe('IDEMPOTENCY_KEY_REUSED');

    await request(app.getHttpServer())
      .post(`/time-punches/${target.id}/adjustments`)
      .set('Idempotency-Key', randomUUID())
      .auth(employeeAccessToken, { type: 'bearer' })
      .send(secondCorrectionBody)
      .expect(403);

    const futureInsertion = await insertManual(
      '2026-01-21T08:00:00-03:00',
      'Tentativa em data futura',
    );
    expect(futureInsertion.status).toBe(400);
    expect(futureInsertion.body.code).toBe('FUTURE_TIME_PUNCH');

    const original = await prisma.timePunch.findUniqueOrThrow({
      where: { id: target.id as string },
      select: { occurredAt: true, adjustments: { orderBy: { sequence: 'asc' } } },
    });
    expect(original.occurredAt.toISOString()).toBe('2026-01-05T18:00:00.000Z');
    expect(original.adjustments).toHaveLength(2);
    expect(original.adjustments.map((adjustment) => adjustment.sequence)).toEqual([1, 2]);
    expect(original.adjustments[0]).toMatchObject({
      previousOccurredAt: new Date('2026-01-05T18:00:00.000Z'),
      correctedOccurredAt: new Date('2026-01-05T20:00:00.000Z'),
    });
    expect(original.adjustments[1]).toMatchObject({
      previousOccurredAt: new Date('2026-01-05T20:00:00.000Z'),
      correctedOccurredAt: new Date('2026-01-05T21:00:00.000Z'),
    });

    const finalHistory = await request(app.getHttpServer())
      .get('/attendance/history')
      .query({ from: WORK_DATE, to: WORK_DATE })
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(finalHistory.body.days[0]).toMatchObject({
      workedMinutes: 540,
      balanceMinutes: 60,
      status: 'OVERTIME',
      correctionCount: 2,
    });
    expect(finalHistory.body.days[0].chronology.punches.at(-1)).toMatchObject({
      originalOccurredAt: '2026-01-05T18:00:00.000Z',
      effectiveOccurredAt: '2026-01-05T21:00:00.000Z',
      appliedAdjustmentCount: 2,
    });
    expect(
      await prisma.auditLog.count({
        where: { actorId: adminId, action: AuditAction.TIME_PUNCH_INSERTED },
      }),
    ).toBe(4);
    expect(
      await prisma.auditLog.count({
        where: { actorId: adminId, action: AuditAction.TIME_PUNCH_CORRECTED },
      }),
    ).toBe(2);
  });

  it('accepts a second punch inside five minutes only after the first one gets an adjustment request', async () => {
    const askAdjustment = (timePunchId: string, requestedOccurredAt: string) =>
      request(app.getHttpServer())
        .post('/adjustment-requests')
        .auth(employeeAccessToken, { type: 'bearer' })
        .send({ timePunchId, requestedOccurredAt, reason: 'Esqueci a volta do almoço' });

    for (const instant of ['2026-01-05T11:00:00.000Z', '2026-01-05T15:00:00.000Z']) {
      setClock(instant);
      expect((await punch()).status).toBe(201);
    }
    // The return from lunch (13:00) was forgotten: this one, at the end of the day, is an entry.
    setClock('2026-01-05T20:01:31.000Z');
    const third = await punch();
    expect(third.body.punch.kind).toBe(TimePunchKind.CLOCK_IN);

    setClock('2026-01-05T20:02:10.000Z');
    const refused = await punch();
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('DUPLICATE_PUNCH_WINDOW');
    expect(refused.body.message).toContain('às 17:01');
    expect(refused.body.message).toContain('espere até 17:07');

    // An adjustment that keeps both punches together does not release the next one.
    const punchId = third.body.punch.id as string;
    await askAdjustment(punchId, '2026-01-05T17:01:00-03:00').expect(201);
    expect((await punch()).body.code).toBe('DUPLICATE_PUNCH_WINDOW');
    await prisma.timePunchAdjustmentRequest.updateMany({ data: { status: 'REJECTED' } });

    const adjustment = await askAdjustment(punchId, '2026-01-05T13:00:00-03:00').expect(201);
    const [fourth, simultaneous] = await Promise.all([punch(), punch()]);
    expect([fourth.status, simultaneous.status].sort()).toEqual([201, 409]);
    expect(await prisma.timePunch.count({ where: { employeeId } })).toBe(4);

    const approved = await request(app.getHttpServer())
      .post(`/adjustment-requests/${adjustment.body.id as string}/approve`)
      .set('Idempotency-Key', randomUUID())
      .auth(adminAccessToken, { type: 'bearer' })
      .send({});
    expect(approved.status).toBeLessThan(300);
    const day = await request(app.getHttpServer())
      .get('/attendance/today')
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(day.body).toMatchObject({ punchCount: 4, workedMinutes: 482 });
  });

  it('frees the next punch after five minutes, a correction or a void', async () => {
    const first = await punch();
    setClock('2026-01-05T11:04:59.999Z');
    expect((await punch()).status).toBe(409);
    setClock('2026-01-05T11:05:00.000Z');
    expect((await punch()).status).toBe(201);

    const inserted = await insertManual('2026-01-05T08:05:30-03:00', 'Batida pelo administrador');
    expect(inserted.status).toBe(400);
    setClock('2026-01-05T11:06:00.000Z');
    const manual = await insertManual('2026-01-05T08:05:30-03:00', 'Batida pelo administrador');
    expect(manual.status).toBe(201);
    expect((await punch()).body.message).toContain('às 08:05');
    await request(app.getHttpServer())
      .delete(`/time-punches/${manual.body.punch.id as string}`)
      .set('Idempotency-Key', randomUUID())
      .auth(adminAccessToken, { type: 'bearer' })
      .send({ reason: 'Batida repetida' })
      .expect(200);
    // The punch of 08:05:00 still counts.
    expect((await punch()).body.message).toContain('às 08:05');
    expect(first.status).toBe(201);
    setClock('2026-01-05T11:10:00.000Z');
    expect((await punch()).status).toBe(201);
  });

  it('voids an already corrected duplicate punch in the middle of the day and closes the day', async () => {
    const ids: string[] = [];
    for (const instant of [
      '2026-01-05T07:30:10.500-03:00',
      '2026-01-05T12:10:20.250-03:00',
      '2026-01-05T13:05:05.500-03:00',
      '2026-01-05T13:11:25.400-03:00',
      '2026-01-05T17:00:08.000-03:00',
    ]) {
      setClock(instant);
      const response = await punch();
      expect(response.status).toBe(201);
      ids.push(response.body.punch.id as string);
    }
    const duplicateId = ids[3]!;
    setClock('2026-01-06T11:00:00.000Z');

    const correct = (correctedOccurredAt: string, expectedCurrent: string, sequence: number) =>
      request(app.getHttpServer())
        .post(`/time-punches/${duplicateId}/adjustments`)
        .set('Idempotency-Key', randomUUID())
        .auth(adminAccessToken, { type: 'bearer' })
        .send({
          correctedOccurredAt,
          expectedCurrentOccurredAt: expectedCurrent,
          expectedSequence: sequence,
          reason: 'Bateu duas vezes',
        });
    await correct('2026-01-05T13:11:00-03:00', '2026-01-05T13:11:25.400-03:00', 0).expect(201);
    const conflict = await correct(
      '2026-01-05T13:05:00-03:00',
      '2026-01-05T13:11:00-03:00',
      1,
    ).expect(409);
    expect(conflict.body.code).toBe('PUNCH_CHRONOLOGY_CONFLICT');

    const key = randomUUID();
    const voidPunch = (idempotencyKey: string) =>
      request(app.getHttpServer())
        .delete(`/time-punches/${duplicateId}`)
        .set('Idempotency-Key', idempotencyKey)
        .auth(adminAccessToken, { type: 'bearer' })
        .send({ reason: 'Bateu duas vezes' });
    const voided = await voidPunch(key).expect(200);
    expect(voided.body.success).toBe(true);
    const replay = await voidPunch(key).expect(200);
    expect(replay.headers['idempotency-replayed']).toBe('true');
    const again = await voidPunch(randomUUID()).expect(409);
    expect(again.body.code).toBe('PUNCH_ALREADY_VOIDED');

    const remaining = await app
      .get(EffectiveTimePunchService)
      .listForBusinessDate(employeeId, WORK_DATE);
    expect(remaining.map((entry) => [entry.id, entry.kind])).toEqual([
      [ids[0], TimePunchKind.CLOCK_IN],
      [ids[1], TimePunchKind.CLOCK_OUT],
      [ids[2], TimePunchKind.CLOCK_IN],
      [ids[4], TimePunchKind.CLOCK_OUT],
    ]);
    const history = await request(app.getHttpServer())
      .get('/attendance/history')
      .query({ from: WORK_DATE, to: WORK_DATE })
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(history.body.days[0]).toMatchObject({ isFinalized: true, punchCount: 4 });
    expect(history.body.days[0].status).not.toBe('INCOMPLETE');
    expect(history.body.days[0].workedMinutes).toBe(515);

    expect(await prisma.timePunch.count({ where: { employeeId } })).toBe(5);
    expect(await prisma.timeAdjustment.count({ where: { timePunchId: duplicateId } })).toBe(1);
    expect(await prisma.timePunchVoid.count({ where: { timePunchId: duplicateId } })).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { targetId: duplicateId, action: AuditAction.TIME_PUNCH_DELETED },
      }),
    ).toBe(1);
  });

  it('marks a finalized odd sequence incomplete and excludes it from monthly balance totals', async () => {
    setClock('2026-01-20T15:00:00.000Z');
    for (const [occurredAt, reason] of [
      ['2026-01-05T08:00:00-03:00', 'Entrada adicionada'],
      ['2026-01-05T12:00:00-03:00', 'Saída para almoço adicionada'],
      ['2026-01-05T13:00:00-03:00', 'Volta do almoço adicionada'],
    ] as const) {
      await insertManual(occurredAt, reason).then((response) => expect(response.status).toBe(201));
    }

    const day = await request(app.getHttpServer())
      .get('/attendance/history')
      .query({ from: WORK_DATE, to: WORK_DATE })
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(day.body.days[0]).toMatchObject({
      isFinalized: true,
      status: 'INCOMPLETE',
      expectedMinutes: 480,
      workedMinutes: 240,
      balanceMinutes: null,
      punchCount: 3,
    });
    expect(day.body.totals).toMatchObject({
      completeDayCount: 0,
      incompleteDayCount: 1,
      expectedMinutes: 0,
      workedMinutes: 0,
      balanceMinutes: 0,
      knownPartialWorkedMinutes: 240,
    });

    const monthly = await request(app.getHttpServer())
      .get('/attendance/monthly')
      .query({ month: '2026-01' })
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(monthly.body.days).toHaveLength(17);
    expect(monthly.body.days.at(-1)).toMatchObject({
      businessDate: '2026-01-20',
      isFinalized: false,
    });
    expect(monthly.body.totals).toMatchObject({
      year: 2026,
      month: 1,
      incompleteDayCount: 1,
      knownPartialWorkedMinutes: 240,
      provisionalDayCount: 1,
    });
  });

  it('keeps historical São Paulo DST-day punch queries inside the correct local date', async () => {
    setClock('2026-01-20T15:00:00.000Z');
    const priorDay = await insertManual(
      '2018-11-03T23:30:00-03:00',
      'Ponto limítrofe do dia anterior',
    );
    expect(priorDay.status).toBe(201);
    expect(priorDay.body.punch.kind).toBe(TimePunchKind.CLOCK_IN);
    expect(
      await app.get(EffectiveTimePunchService).listForBusinessDate(employeeId, '2018-11-04'),
    ).toEqual([]);

    const transitionKinds = [];
    for (const [occurredAt, reason] of [
      ['2018-11-04T01:30:00-02:00', 'Entrada no dia de transição'],
      ['2018-11-04T02:30:00-02:00', 'Saída no dia de transição'],
    ] as const) {
      const response = await insertManual(occurredAt, reason);
      expect(response.status, `${occurredAt}: ${JSON.stringify(response.body)}`).toBe(201);
      transitionKinds.push(response.body.punch.kind);
    }
    expect(transitionKinds).toEqual([TimePunchKind.CLOCK_IN, TimePunchKind.CLOCK_OUT]);

    const persisted = await prisma.timePunch.findMany({
      where: { employeeId },
      orderBy: { occurredAt: 'asc' },
      select: { occurredAt: true, kind: true },
    });
    expect(persisted).toEqual([
      {
        occurredAt: new Date('2018-11-04T02:30:00.000Z'),
        kind: TimePunchKind.CLOCK_IN,
      },
      {
        occurredAt: new Date('2018-11-04T03:30:00.000Z'),
        kind: TimePunchKind.CLOCK_IN,
      },
      {
        occurredAt: new Date('2018-11-04T04:30:00.000Z'),
        kind: TimePunchKind.CLOCK_OUT,
      },
    ]);

    const history = await request(app.getHttpServer())
      .get('/attendance/history')
      .query({ from: '2018-11-04', to: '2018-11-04' })
      .auth(employeeAccessToken, { type: 'bearer' })
      .expect(200);
    expect(history.body.days[0]).toMatchObject({
      businessDate: '2018-11-04',
      punchCount: 2,
      completedIntervalCount: 1,
      workedMinutes: 60,
      expectedMinutes: 0,
      balanceMinutes: 60,
      status: 'DAY_OFF',
    });
    expect(history.body.days[0].chronology.punches).toHaveLength(2);
  });

  it('queues a WhatsApp alert for administrators when the first clock-in is late', async () => {
    await prisma.adminNotificationPreference.create({
      data: { userId: adminId, whatsappPhone: '5585999990000', lateArrivalAlerts: true },
    });

    // Monday 2026-01-05, opening 08:00 (UTC-3). 08:04 is within the 5-minute tolerance.
    setClock('2026-01-05T11:04:00.000Z');
    expect((await punch()).status).toBe(201);
    await expect.poll(() => prisma.notificationOutbox.count(), { timeout: 2_000 }).toBe(0);

    // Next day the first clock-in happens at 08:17: one alert, then no duplicates
    // for the remaining punches of the same day.
    setClock('2026-01-06T11:17:00.000Z');
    expect((await punch()).status).toBe(201);
    await expect.poll(() => prisma.notificationOutbox.count(), { timeout: 2_000 }).toBe(1);
    const alert = await prisma.notificationOutbox.findFirstOrThrow();
    expect(alert).toMatchObject({
      kind: 'LATE_ARRIVAL',
      status: 'PENDING',
      phone: '5585999990000',
      recipientUserId: adminId,
      subjectUserId: employeeId,
      dedupeKey: `LATE_ARRIVAL:${employeeId}:2026-01-06:${adminId}`,
    });
    expect(alert.message).toContain('*Entrada:* 08:17 (previsto 08:00)');
    expect(alert.message).toContain('*Atraso:* 17 min');

    setClock('2026-01-06T15:00:00.000Z');
    expect((await punch()).status).toBe(201);
    setClock('2026-01-06T16:00:00.000Z');
    expect((await punch()).status).toBe(201);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(await prisma.notificationOutbox.count()).toBe(1);
  });
});
