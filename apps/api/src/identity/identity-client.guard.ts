import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

import { type ConnectedSystem, IdentityClientsService } from './identity-clients.service.js';

export const IDENTITY_KEY_HEADER = 'X-Identity-Key';

interface IdentityRequest extends Request {
  connectedSystem: ConnectedSystem;
}

/** Authenticates another system (never a person) by the key an administrator gave it. */
@Injectable()
export class IdentityClientGuard implements CanActivate {
  public constructor(
    @Inject(IdentityClientsService) private readonly clients: IdentityClientsService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IdentityRequest>();
    const key = request.header(IDENTITY_KEY_HEADER);
    const system = key === undefined ? null : await this.clients.authenticate(key);
    if (system === null) {
      throw new UnauthorizedException({
        code: 'IDENTITY_KEY_INVALID',
        message: 'Chave de acesso do sistema inválida ou revogada.',
      });
    }

    request.connectedSystem = system;
    return true;
  }
}

export const CurrentSystem = createParamDecorator(
  (_data: unknown, context: ExecutionContext): ConnectedSystem =>
    context.switchToHttp().getRequest<IdentityRequest>().connectedSystem,
);
