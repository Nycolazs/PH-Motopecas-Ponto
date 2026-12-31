import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBody, ApiOkResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { Public } from '../auth/auth.decorators.js';
import { ClientContextService } from '../auth/client-context.service.js';
import { CurrentSystem, IdentityClientGuard } from './identity-client.guard.js';
import type { ConnectedSystem } from './identity-clients.service.js';
import {
  IdentityUserListViewDto,
  IdentityVerificationViewDto,
  VerifyIdentityDto,
} from './identity.dto.js';
import { IdentityService } from './identity.service.js';

/** Server-to-server contract described in docs/identity-api.md. `@Public()` skips only the person's bearer token. */
@ApiTags('Identidade (sistemas conectados)')
@ApiSecurity('identity-key')
@Public()
@UseGuards(IdentityClientGuard)
@Controller('identity')
export class IdentityController {
  public constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ClientContextService) private readonly clientContexts: ClientContextService,
  ) {}

  @Get('users')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lista completa de pessoas, inclusive inativas' })
  @ApiOkResponse({ type: IdentityUserListViewDto })
  public listUsers(): Promise<IdentityUserListViewDto> {
    return this.identity.listUsers();
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Confere a senha de uma pessoa, sem criar sessão' })
  @ApiBody({ type: VerifyIdentityDto })
  @ApiOkResponse({ type: IdentityVerificationViewDto })
  public verify(
    @CurrentSystem() system: ConnectedSystem,
    @Body() input: VerifyIdentityDto,
    @Req() request: Request,
  ): Promise<IdentityVerificationViewDto> {
    return this.identity.verify(system, input, this.clientContexts.fromRequest(request));
  }
}
