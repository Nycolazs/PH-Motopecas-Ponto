import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import type { AuthenticatedUser, ClientContext } from '../auth/auth.types.js';
import { PasswordService } from '../auth/password.service.js';
import { SessionRevocationService } from '../auth/session-revocation.service.js';
import { AuditService } from '../audit/audit.service.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  AuditAction,
  AuditTargetType,
  SessionRevocationReason,
} from '../generated/prisma/client.js';
import type { ChangeOwnPasswordDto } from './user.dto.js';
import { safeUserSelect, toUserView, type UserViewDto } from './user.view.js';

function invalidCurrentPassword(): BadRequestException {
  return new BadRequestException({
    code: 'INVALID_CURRENT_PASSWORD',
    message: 'A senha atual informada está incorreta.',
  });
}

@Injectable()
export class UsersService {
  public constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PasswordService) private readonly passwords: PasswordService,
    @Inject(SessionRevocationService)
    private readonly sessions: SessionRevocationService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  public async getOwnProfile(userId: string): Promise<UserViewDto> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true },
      select: safeUserSelect,
    });

    if (user === null) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'Perfil não encontrado.',
      });
    }

    return toUserView(user);
  }

  public async changeOwnPassword(
    actor: Pick<AuthenticatedUser, 'id' | 'sessionId'>,
    input: ChangeOwnPasswordDto,
    context: ClientContext,
  ): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: actor.id, isActive: true },
      select: { id: true, role: true, passwordHash: true },
    });

    if (user === null) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'Usuário não encontrado ou inativo.',
      });
    }

    const verification = await this.passwords.verify(input.currentPassword, user.passwordHash);
    if (!verification.valid) {
      throw invalidCurrentPassword();
    }

    const newPasswordHash = await this.passwords.hash(input.newPassword);

    await this.prisma.$transaction(async (transaction) => {
      // A sign-in or refresh of this person holds a share of this lock until it commits, so no
      // session opened with the old password can slip past the revocation below.
      await transaction.$queryRaw`SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE`;

      // An administrator may have reset the password since it was checked above.
      const changed = await transaction.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: newPasswordHash },
      });
      if (changed.count !== 1) {
        throw invalidCurrentPassword();
      }

      await this.sessions.revokeOthersForUser(
        user.id,
        actor.sessionId,
        SessionRevocationReason.PASSWORD_RESET,
        transaction,
      );

      await this.audit.record(
        {
          actorId: user.id,
          action:
            user.role === 'ADMIN'
              ? AuditAction.ADMIN_PASSWORD_RESET
              : AuditAction.USER_PASSWORD_RESET,
          targetType: AuditTargetType.USER,
          targetId: user.id,
          ...context,
          metadata: { selfService: true, credentialChanged: true },
        },
        transaction,
      );
    });
  }
}
