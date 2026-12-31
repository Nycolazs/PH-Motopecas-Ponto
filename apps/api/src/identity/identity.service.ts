import { Inject, Injectable } from '@nestjs/common';

import { AuditService } from '../audit/audit.service.js';
import type { ClientContext } from '../auth/auth.types.js';
import { PasswordService } from '../auth/password.service.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  AuditAction,
  AuditOutcome,
  AuditTargetType,
  type Prisma,
} from '../generated/prisma/client.js';
import type { ConnectedSystem } from './identity-clients.service.js';
import type {
  IdentityUserListViewDto,
  IdentityUserViewDto,
  IdentityVerificationViewDto,
  VerifyIdentityDto,
} from './identity.dto.js';

const identityUserSelect = {
  id: true,
  name: true,
  login: true,
  role: true,
  isActive: true,
  accessEnabled: true,
  credentialVersion: true,
} satisfies Prisma.UserSelect;

type IdentityUserRecord = Prisma.UserGetPayload<{ select: typeof identityUserSelect }>;

/** Explicit field list: nothing else about a person ever leaves through this API. */
function toIdentityUser(user: IdentityUserRecord): IdentityUserViewDto {
  return {
    id: user.id,
    name: user.name,
    login: user.login,
    role: user.role,
    active: user.isActive && user.accessEnabled,
    credentialVersion: user.credentialVersion,
  };
}

@Injectable()
export class IdentityService {
  public constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  public async listUsers(): Promise<IdentityUserListViewDto> {
    const generatedAt = new Date().toISOString();
    const users = await this.prisma.user.findMany({
      select: identityUserSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return { generatedAt, users: users.map(toIdentityUser) };
  }

  /** Checks a password without opening a session or rehashing it. */
  public async verify(
    system: ConnectedSystem,
    input: VerifyIdentityDto,
    context: ClientContext,
  ): Promise<IdentityVerificationViewDto> {
    const checked = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: { passwordHash: true, credentialVersion: true },
    });
    if (checked === null) {
      await this.passwords.verifyUnknownLogin(input.password);
      return this.refuse(system, null, 'user_not_found', context);
    }

    const { valid } = await this.passwords.verifyOrThrow(input.password, checked.passwordHash);
    if (!valid) {
      return this.refuse(system, input.userId, 'invalid_credentials', context);
    }

    // Argon2 takes a while: the answer must reflect the person as they are now.
    const current = await this.prisma.user.findUniqueOrThrow({
      where: { id: input.userId },
      select: identityUserSelect,
    });
    if (current.credentialVersion !== checked.credentialVersion) {
      return this.refuse(system, current.id, 'identity_changed_during_login', context);
    }

    const user = toIdentityUser(current);
    if (!user.active) {
      return this.refuse(system, user.id, 'inactive_user', context);
    }

    await this.audit.record({
      actorId: user.id,
      action: AuditAction.IDENTITY_VERIFY_SUCCEEDED,
      targetType: AuditTargetType.IDENTITY_CLIENT,
      targetId: system.id,
      ...context,
      metadata: { system: system.name },
    });
    return { valid: true, user };
  }

  private async refuse(
    system: ConnectedSystem,
    userId: string | null,
    reason:
      'user_not_found' | 'invalid_credentials' | 'inactive_user' | 'identity_changed_during_login',
    context: ClientContext,
  ): Promise<IdentityVerificationViewDto> {
    await this.audit.record({
      actorId: userId,
      action: AuditAction.IDENTITY_VERIFY_FAILED,
      outcome: AuditOutcome.FAILURE,
      targetType: AuditTargetType.IDENTITY_CLIENT,
      targetId: system.id,
      ...context,
      metadata: { system: system.name, reason },
    });
    // Only a correct password reveals that the account is inactive.
    return {
      valid: false,
      reason: reason === 'inactive_user' ? 'INACTIVE' : 'INVALID_CREDENTIALS',
    };
  }
}
