import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AuditModule } from '../common/audit/audit.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SpotplayerClient } from './spotplayer.client.js';
import {
  SpotplayerAdminController,
  SpotplayerController,
  SpotplayerPlayerController,
} from './spotplayer.controller.js';
import { SpotplayerService } from './spotplayer.service.js';

@Module({
  imports: [AuditModule, AuthModule, NotificationsModule],
  controllers: [
    SpotplayerController,
    SpotplayerPlayerController,
    SpotplayerAdminController,
  ],
  providers: [SpotplayerClient, SpotplayerService],
  exports: [SpotplayerService, SpotplayerClient],
})
export class SpotplayerModule {}
