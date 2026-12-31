import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  BUSINESS_TIME_ZONE,
  DISPLAY_LOCALE,
  nextPunchAllowedAt,
  REPEATED_PUNCH_WINDOW_MINUTES,
} from '@ph-ponto/shared';

import { AuditService } from '../audit/audit.service.js';
import { toDailyAttendanceView } from '../attendance/attendance.view.js';
import type { AuthenticatedUser, ClientContext } from '../auth/auth.types.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  AdjustmentRequestStatus,
  AuditAction,
  AuditTargetType,
  IdempotencyOperation,
  TimePunchKind,
  TimePunchOrigin,
  type Prisma,
} from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/idempotency.service.js';
import {
  NotificationsService,
  type FirstClockInEvent,
} from '../notifications/notifications.service.js';
import { MutationLockService } from '../idempotency/mutation-lock.service.js';
import {
  ATTENDANCE_SUMMARY_RESOLVER,
  type AttendanceSummaryResolver,
} from './attendance-summary.port.js';
import { businessDateFromInstant } from './business-date.js';
import { TIME_PUNCH_CLOCK, type TimePunchClock } from './clock.js';
import type {
  AdminTimePunchMutationResponseDto,
  ManualTimePunchDto,
  TimePunchMutationResponseDto,
  TimePunchViewDto,
} from './time-punch.dto.js';
import {
  EffectiveTimePunchService,
  type EffectiveTimePunch,
} from './effective-time-punch.service.js';
import { toIdempotencyJson, type MutationHttpResult } from './time-punch.types.js';

const REPEATED_PUNCH_WINDOW_MILLISECONDS = REPEATED_PUNCH_WINDOW_MINUTES * 60_000;
const CREATED_STATUS = 201;

const timeFormatter = new Intl.DateTimeFormat(DISPLAY_LOCALE, {
  timeZone: BUSINESS_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

function normalizeReason(reason: string): string {
  const normalized = reason.trim();
  if (normalized.length === 0) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Informe o motivo da inclusão manual.',
    });
  }

  return normalized;
}

function chronologyConflict(): ConflictException {
  return new ConflictException({
    code: 'PUNCH_CHRONOLOGY_CONFLICT',
    message: 'O horário informado entra em conflito com a sequência de pontos.',
  });
}

function databaseCode(error: unknown, depth = 0): string | undefined {
  if (depth > 5 || typeof error !== 'object' || error === null) {
    return undefined;
  }

  for (const property of ['code', 'originalCode', 'sqlState'] as const) {
    const value = (error as Record<string, unknown>)[property];
    if (typeof value === 'string') {
      if (value === '23514' || value === '23505') {
        return value;
      }
    }
  }

  for (const property of ['cause', 'meta', 'driverAdapterError'] as const) {
    const nested = databaseCode((error as Record<string, unknown>)[property], depth + 1);
    if (nested !== undefined) {
      return nested;
    }
  }

  return undefined;
}

function toPunchView(punch: EffectiveTimePunch): TimePunchViewDto {
  return {
    id: punch.id,
    employeeId: punch.employeeId,
    occurredAt: punch.originalOccurredAt.toISOString(),
    effectiveOccurredAt: punch.effectiveOccurredAt.toISOString(),
    kind: punch.kind,
    origin: punch.origin,
    createdByAdminId: punch.createdByAdminId,
    insertionReason: punch.insertionReason,
    adjustmentSequence: punch.adjustmentSequence,
    createdAt: punch.createdAt.toISOString(),
  };
}

function createdPunch(input: {
  id: string;
  employeeId: string;
  occurredAt: Date;
  kind: TimePunchKind;
  origin: TimePunchOrigin;
  createdByAdminId: string | null;
  insertionReason: string | null;
  createdAt: Date;
}): EffectiveTimePunch {
  return {
    ...input,
    originalOccurredAt: input.occurredAt,
    effectiveOccurredAt: input.occurredAt,
    adjustmentSequence: 0,
  };
}

@Injectable()
export class TimePunchService {
  private readonly logger = new Logger(TimePunchService.name);

  public constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(MutationLockService) private readonly locks: MutationLockService,
    @Inject(EffectiveTimePunchService)
    private readonly effectivePunches: EffectiveTimePunchService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ATTENDANCE_SUMMARY_RESOLVER)
    private readonly summaries: AttendanceSummaryResolver,
    @Inject(TIME_PUNCH_CLOCK) private readonly clock: TimePunchClock,
    @Inject(NotificationsService) private readonly notifications: NotificationsService,
  ) {}

  public async createEmployeePunch(
    actor: AuthenticatedUser,
    idempotencyKey: string,
  ): Promise<MutationHttpResult<TimePunchMutationResponseDto>> {
    const claimInstant = this.clock();
    let firstClockIn: FirstClockInEvent | null = null;

    try {
      const result = await this.prisma.$transaction(async (transaction) => {
        const start = await this.idempotency.begin<TimePunchMutationResponseDto>(transaction, {
          actorId: actor.id,
          requiredRole: 'EMPLOYEE',
          operation: IdempotencyOperation.CREATE_TIME_PUNCH,
          key: idempotencyKey,
          fingerprintPayload: { action: 'create-own-time-punch' },
          now: claimInstant,
        });
        if (start.kind === 'REPLAY') {
          return { body: start.response, replayed: true };
        }

        await this.locks.lockEmployee(transaction, actor.id, true);
        await this.locks.lockEmployeeStream(transaction, actor.id);

        const occurredAt = this.clock();
        const businessDate = businessDateFromInstant(occurredAt);
        await this.rejectRepeatedPunch(transaction, actor.id, occurredAt);
        const currentPunches = await this.effectivePunches.listForBusinessDate(
          actor.id,
          businessDate,
          transaction,
        );
        const latest = currentPunches.at(-1);
        if (latest !== undefined && latest.effectiveOccurredAt.getTime() >= occurredAt.getTime()) {
          throw chronologyConflict();
        }

        const kind =
          currentPunches.length % 2 === 0 ? TimePunchKind.CLOCK_IN : TimePunchKind.CLOCK_OUT;
        const persisted = await transaction.timePunch.create({
          data: {
            employeeId: actor.id,
            occurredAt,
            kind,
            origin: TimePunchOrigin.EMPLOYEE,
            idempotencyRecordId: start.recordId,
            createdAt: occurredAt,
          },
          select: { id: true },
        });
        const punch = createdPunch({
          id: persisted.id,
          employeeId: actor.id,
          occurredAt,
          kind,
          origin: TimePunchOrigin.EMPLOYEE,
          createdByAdminId: null,
          insertionReason: null,
          createdAt: occurredAt,
        });
        const dailySummary = await this.summaries.resolveDaily({
          employeeId: actor.id,
          businessDate,
          evaluationInstant: occurredAt,
          transaction,
        });
        if (kind === TimePunchKind.CLOCK_IN && currentPunches.length === 0) {
          firstClockIn = {
            employeeId: actor.id,
            businessDate,
            clockInAt: occurredAt,
            expectation: dailySummary.expectation,
          };
        }
        const response: TimePunchMutationResponseDto = {
          punch: toPunchView(punch),
          dailySummary: toDailyAttendanceView(dailySummary),
          idempotencyKey,
        };
        await this.idempotency.complete(
          transaction,
          start.recordId,
          CREATED_STATUS,
          toIdempotencyJson(response),
        );
        return { body: response, replayed: false };
      });
      if (firstClockIn !== null && !result.replayed) {
        // Alerts are best-effort side effects of a committed punch.
        this.notifications.onFirstClockIn(firstClockIn).catch((error: unknown) => {
          this.logger.error('Falha ao avaliar alerta de atraso.', error as Error);
        });
      }
      return result;
    } catch (error) {
      if (databaseCode(error) !== undefined) {
        throw chronologyConflict();
      }

      throw error;
    }
  }

  public async insertManualPunch(
    actor: AuthenticatedUser,
    input: ManualTimePunchDto,
    idempotencyKey: string,
    context: ClientContext,
  ): Promise<MutationHttpResult<AdminTimePunchMutationResponseDto>> {
    const occurredAt = new Date(input.occurredAt);
    const reason = normalizeReason(input.reason);
    const claimInstant = this.clock();
    const fingerprintPayload = {
      employeeId: input.employeeId,
      occurredAt: occurredAt.toISOString(),
      reason,
    };

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const start = await this.idempotency.begin<AdminTimePunchMutationResponseDto>(transaction, {
          actorId: actor.id,
          requiredRole: 'ADMIN',
          operation: IdempotencyOperation.INSERT_TIME_PUNCH,
          key: idempotencyKey,
          fingerprintPayload,
          now: claimInstant,
        });
        if (start.kind === 'REPLAY') {
          return { body: start.response, replayed: true };
        }

        await this.locks.lockEmployee(transaction, input.employeeId, false);
        await this.locks.lockEmployeeStream(transaction, input.employeeId);

        const evaluationInstant = this.clock();
        if (occurredAt.getTime() > evaluationInstant.getTime()) {
          throw new BadRequestException({
            code: 'FUTURE_TIME_PUNCH',
            message: 'Não é possível inserir um ponto em uma data ou horário futuro.',
          });
        }

        const businessDate = businessDateFromInstant(occurredAt);
        const currentPunches = await this.effectivePunches.listForBusinessDate(
          input.employeeId,
          businessDate,
          transaction,
        );
        const insertionIndex = currentPunches.findIndex(
          (punch) => punch.effectiveOccurredAt.getTime() >= occurredAt.getTime(),
        );
        if (
          insertionIndex >= 0 &&
          currentPunches[insertionIndex]!.effectiveOccurredAt.getTime() === occurredAt.getTime()
        ) {
          throw chronologyConflict();
        }

        const position = insertionIndex === -1 ? currentPunches.length : insertionIndex;
        const kind = position % 2 === 0 ? TimePunchKind.CLOCK_IN : TimePunchKind.CLOCK_OUT;
        const persisted = await transaction.timePunch.create({
          data: {
            employeeId: input.employeeId,
            occurredAt,
            kind,
            origin: TimePunchOrigin.ADMIN_INSERTION,
            createdByAdminId: actor.id,
            insertionReason: reason,
            idempotencyRecordId: start.recordId,
            createdAt: evaluationInstant,
          },
          select: { id: true },
        });

        const punch = createdPunch({
          id: persisted.id,
          employeeId: input.employeeId,
          occurredAt,
          kind,
          origin: TimePunchOrigin.ADMIN_INSERTION,
          createdByAdminId: actor.id,
          insertionReason: reason,
          createdAt: evaluationInstant,
        });
        const dailySummary = await this.summaries.resolveDaily({
          employeeId: input.employeeId,
          businessDate,
          evaluationInstant,
          transaction,
        });
        const employeeRecord = await transaction.user.findUnique({
          where: { id: input.employeeId },
          select: { name: true, login: true },
        });

        const auditEventId = await this.audit.record(
          {
            actorId: actor.id,
            action: AuditAction.TIME_PUNCH_INSERTED,
            targetType: AuditTargetType.TIME_PUNCH,
            targetId: persisted.id,
            ...context,
            afterState: {
              employeeId: input.employeeId,
              employeeName: employeeRecord?.name ?? null,
              employeeLogin: employeeRecord?.login ?? null,
              occurredAt: occurredAt.toISOString(),
              kind,
              origin: TimePunchOrigin.ADMIN_INSERTION,
            },
            metadata: {
              reason,
              employeeName: employeeRecord?.name ?? null,
              employeeLogin: employeeRecord?.login ?? null,
            },
          },
          transaction,
        );
        const response: AdminTimePunchMutationResponseDto = {
          punch: toPunchView(punch),
          dailySummary: toDailyAttendanceView(dailySummary),
          auditEventId,
          idempotencyKey,
        };
        await this.idempotency.complete(
          transaction,
          start.recordId,
          CREATED_STATUS,
          toIdempotencyJson(response),
        );
        return { body: response, replayed: false };
      });
    } catch (error) {
      if (databaseCode(error) !== undefined) {
        throw chronologyConflict();
      }

      throw error;
    }
  }

  public async deletePunch(
    actor: AuthenticatedUser,
    punchId: string,
    reason: string,
    idempotencyKey: string,
    context: ClientContext,
  ): Promise<{
    body: { success: boolean; message: string; auditEventId: string };
    replayed: boolean;
  }> {
    const normalizedReason = reason.trim();
    if (!normalizedReason || normalizedReason.length > 500) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Informe o motivo da anulação (até 500 caracteres).',
      });
    }
    const now = this.clock();
    return this.prisma.$transaction(async (transaction) => {
      const claim = await this.idempotency.begin<{
        success: boolean;
        message: string;
        auditEventId: string;
      }>(transaction, {
        actorId: actor.id,
        requiredRole: 'ADMIN',
        operation: IdempotencyOperation.DELETE_TIME_PUNCH,
        key: idempotencyKey,
        fingerprintPayload: { punchId, reason: normalizedReason },
        now,
      });
      if (claim.kind === 'REPLAY') return { body: claim.response, replayed: true };
      const target = await transaction.timePunch.findUnique({
        where: { id: punchId },
        include: {
          employee: { select: { name: true } },
          adjustments: { orderBy: { sequence: 'asc' } },
        },
      });
      if (!target)
        throw new NotFoundException({
          code: 'RESOURCE_NOT_FOUND',
          message: 'Ponto não encontrado.',
        });
      await this.locks.lockEmployee(transaction, target.employeeId, false);
      await this.locks.lockEmployeeStream(transaction, target.employeeId);
      if (await transaction.timePunchVoid.findUnique({ where: { timePunchId: punchId } })) {
        throw new ConflictException({
          code: 'PUNCH_ALREADY_VOIDED',
          message: 'Este ponto já foi anulado. Atualize os dados.',
        });
      }
      await transaction.timePunchVoid.create({
        data: {
          timePunchId: punchId,
          adminId: actor.id,
          reason: normalizedReason,
          idempotencyRecordId: claim.recordId,
          createdAt: now,
        },
      });
      await transaction.timePunchAdjustmentRequest.updateMany({
        where: { timePunchId: punchId, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          reviewedById: actor.id,
          reviewedAt: now,
          reviewComment: 'Solicitação encerrada porque o ponto foi anulado pelo administrador.',
        },
      });
      const auditEventId = await this.audit.record(
        {
          actorId: actor.id,
          action: AuditAction.TIME_PUNCH_DELETED,
          targetType: AuditTargetType.TIME_PUNCH,
          targetId: punchId,
          ...context,
          beforeState: {
            employeeId: target.employeeId,
            employeeName: target.employee.name,
            occurredAt: target.occurredAt.toISOString(),
            effectiveOccurredAt: (
              target.adjustments.at(-1)?.correctedOccurredAt ?? target.occurredAt
            ).toISOString(),
            kind: target.kind,
            adjustmentsCount: target.adjustments.length,
          },
          metadata: {
            reason: normalizedReason,
            operation: 'VOID',
            originalPreserved: true,
            employeeId: target.employeeId,
          },
        },
        transaction,
      );
      const body = {
        success: true,
        message: 'Ponto anulado. O registro original e seu histórico foram preservados.',
        auditEventId,
      };
      await this.idempotency.complete(transaction, claim.recordId, 200, toIdempotencyJson(body));
      return { body, replayed: false };
    });
  }

  /**
   * Refuses a punch right after another one, unless the person has already asked to move the
   * previous one back (a forgotten punch). Installed apps show this message as it is.
   */
  private async rejectRepeatedPunch(
    transaction: Prisma.TransactionClient,
    employeeId: string,
    occurredAt: Date,
  ): Promise<void> {
    const windowStart = new Date(occurredAt.getTime() - REPEATED_PUNCH_WINDOW_MILLISECONDS);
    const previous = await transaction.timePunch.findFirst({
      where: { employeeId, void: null, occurredAt: { gt: windowStart, lte: occurredAt } },
      select: {
        occurredAt: true,
        adjustments: {
          select: { correctedOccurredAt: true },
          orderBy: { sequence: 'desc' },
          take: 1,
        },
        adjustmentRequests: {
          select: { requestedOccurredAt: true },
          where: { status: AdjustmentRequestStatus.PENDING },
        },
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    });
    if (previous === null) return;

    const effectiveAt = previous.adjustments[0]?.correctedOccurredAt ?? previous.occurredAt;
    const earliest = new Date(
      Math.min(
        previous.occurredAt.getTime(),
        effectiveAt.getTime(),
        ...previous.adjustmentRequests.map((request) => request.requestedOccurredAt.getTime()),
      ),
    );
    if (earliest.getTime() <= windowStart.getTime()) return;

    const time = timeFormatter.format(effectiveAt);
    throw new ConflictException({
      code: 'DUPLICATE_PUNCH_WINDOW',
      message:
        `Você já bateu o ponto às ${time}. Se foi engano, não precisa fazer nada. ` +
        `Se esqueceu uma batida antes dessa, clique no lápis ao lado das ${time}, peça o ajuste com a hora certa (pelo menos ${String(REPEATED_PUNCH_WINDOW_MINUTES)} minutos antes) e bata de novo. ` +
        `Se for mesmo outra batida, espere até ${timeFormatter.format(nextPunchAllowedAt(earliest))}.`,
    });
  }
}
