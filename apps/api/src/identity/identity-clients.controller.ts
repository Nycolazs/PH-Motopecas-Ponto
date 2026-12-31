import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { CurrentUser, Roles } from '../auth/auth.decorators.js';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import { ClientContextService } from '../auth/client-context.service.js';
import { IdentityClientsService } from './identity-clients.service.js';
import {
  CreatedIdentityClientViewDto,
  CreateIdentityClientDto,
  IdentityClientViewDto,
} from './identity.dto.js';

@ApiTags('Sistemas conectados')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('identity-clients')
export class IdentityClientsController {
  public constructor(
    @Inject(IdentityClientsService) private readonly clients: IdentityClientsService,
    @Inject(ClientContextService) private readonly clientContexts: ClientContextService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista os sistemas conectados, inclusive os desconectados' })
  @ApiOkResponse({ type: [IdentityClientViewDto] })
  public list(): Promise<IdentityClientViewDto[]> {
    return this.clients.list();
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Conecta um sistema e devolve a chave uma única vez' })
  @ApiBody({ type: CreateIdentityClientDto })
  @ApiCreatedResponse({ type: CreatedIdentityClientViewDto })
  public create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() input: CreateIdentityClientDto,
    @Req() request: Request,
  ): Promise<CreatedIdentityClientViewDto> {
    return this.clients.create(actor.id, input.name, this.clientContexts.fromRequest(request));
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Desconecta um sistema: a chave deixa de valer na hora' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: IdentityClientViewDto })
  public revoke(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: Request,
  ): Promise<IdentityClientViewDto> {
    return this.clients.revoke(actor.id, id, this.clientContexts.fromRequest(request));
  }
}
