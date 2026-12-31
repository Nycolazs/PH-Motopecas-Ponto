import { createHash, randomBytes } from 'node:crypto';

import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { AuditService } from '../audit/audit.service.js';
import type { ClientContext } from '../auth/auth.types.js';
import { PrismaService } from '../database/prisma.service.js';
import { AuditAction, AuditTargetType, Prisma } from '../generated/prisma/client.js';
import type { CreatedIdentityClientViewDto, IdentityClientViewDto } from './identity.dto.js';

const KEY_LABEL = 'ponto_';
const KEY_PREFIX_LENGTH = KEY_LABEL.length + 6;
const LAST_USE_INTERVAL_MS = 60_000;

const clientSelect = {
  id: true,
  name: true,
  keyPrefix: true,
  createdAt: true,
  lastUsedAt: true,
  revokedAt: true,
  createdBy: { select: { id: true, name: true } },
  revokedBy: { select: { id: true, name: true } },
} satisfies Prisma.IdentityClientSelect;

type ClientRecord = Prisma.IdentityClientGetPayload<{ select: typeof clientSelect }>;

/** The connected system behind a request to the identity API. */
export interface ConnectedSystem {
  id: string;
  name: string;
}

/** Keys carry 256 random bits, so a plain SHA-256 is enough (nothing to brute-force). */
function hashKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

function toView(client: ClientRecord): IdentityClientViewDto {
  return {
    id: client.id,
    name: client.name,
    keyPrefix: client.keyPrefix,
    createdBy: client.createdBy,
    createdAt: client.createdAt.toISOString(),
    lastUsedAt: client.lastUsedAt?.toISOString() ?? null,
    revokedAt: client.revokedAt?.toISOString() ?? null,
    revokedBy: client.revokedBy,
  };
}

@Injectable()
export class IdentityClientsService {
  public constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  public async list(): Promise<IdentityClientViewDto[]> {
    const clients = await this.prisma.identityClient.findMany({
      select: clientSelect,
      orderBy: [{ revokedAt: { sort: 'desc', nulls: 'first' } }, { name: 'asc' }, { id: 'asc' }],
    });
    return clients.map(toView);
  }

  public async create(
    actorId: string,
    name: string,
    context: ClientContext,
  ): Promise<CreatedIdentityClientViewDto> {
    const key = `${KEY_LABEL}${randomBytes(32).toString('base64url')}`;

    try {
      const client = await this.prisma.$transaction(async (transaction) => {
        const created = await transaction.identityClient.create({
          data: {
            name,
            keyPrefix: key.slice(0, KEY_PREFIX_LENGTH),
            keyHash: hashKey(key),
            createdById: actorId,
          },
          select: clientSelect,
        });
        await this.recordChange(AuditAction.IDENTITY_CLIENT_CREATED, actorId, created, {
          context,
          transaction,
        });
        return created;
      });
      return { client: toView(client), key };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: 'IDENTITY_CLIENT_NAME_IN_USE',
          message: 'Já existe um sistema conectado com este nome.',
        });
      }
      throw error;
    }
  }

  public async revoke(
    actorId: string,
    clientId: string,
    context: ClientContext,
  ): Promise<IdentityClientViewDto> {
    return this.prisma.$transaction(async (transaction) => {
      // Only the call that actually revokes writes the audit row; a repeated click is harmless.
      const revoked = await transaction.identityClient.updateMany({
        where: { id: clientId, revokedAt: null },
        data: { revokedAt: new Date(), revokedById: actorId },
      });
      const client = await transaction.identityClient.findUnique({
        where: { id: clientId },
        select: clientSelect,
      });
      if (client === null) {
        throw new NotFoundException({
          code: 'RESOURCE_NOT_FOUND',
          message: 'Sistema conectado não encontrado.',
        });
      }
      if (revoked.count === 1) {
        await this.recordChange(AuditAction.IDENTITY_CLIENT_REVOKED, actorId, client, {
          context,
          transaction,
        });
      }
      return toView(client);
    });
  }

  /** Resolves the system that owns a key; `null` when the key is unknown or revoked. */
  public async authenticate(key: string): Promise<ConnectedSystem | null> {
    const client = await this.prisma.identityClient.findUnique({
      where: { keyHash: hashKey(key) },
      select: { id: true, name: true, revokedAt: true, lastUsedAt: true },
    });
    if (client === null || client.revokedAt !== null) {
      return null;
    }

    // The last use is only informative: at most one write per minute for each system.
    const now = new Date();
    const staleBefore = new Date(now.getTime() - LAST_USE_INTERVAL_MS);
    if (client.lastUsedAt === null || client.lastUsedAt <= staleBefore) {
      await this.prisma.identityClient.updateMany({
        where: {
          id: client.id,
          OR: [{ lastUsedAt: null }, { lastUsedAt: { lte: staleBefore } }],
        },
        data: { lastUsedAt: now },
      });
    }

    return { id: client.id, name: client.name };
  }

  private async recordChange(
    action: AuditAction,
    actorId: string,
    client: ClientRecord,
    { context, transaction }: { context: ClientContext; transaction: Prisma.TransactionClient },
  ): Promise<void> {
    await this.audit.record(
      {
        actorId,
        action,
        targetType: AuditTargetType.IDENTITY_CLIENT,
        targetId: client.id,
        ...context,
        afterState: {
          system: client.name,
          keyPrefix: client.keyPrefix,
          connected: client.revokedAt === null,
        },
      },
      transaction,
    );
  }
}
