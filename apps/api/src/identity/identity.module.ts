import { Module } from '@nestjs/common';

import { AuditModule } from '../audit/audit.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { IdentityClientsController } from './identity-clients.controller.js';
import { IdentityClientsService } from './identity-clients.service.js';
import { IdentityController } from './identity.controller.js';
import { IdentityService } from './identity.service.js';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [IdentityController, IdentityClientsController],
  providers: [IdentityService, IdentityClientsService],
})
export class IdentityModule {}
