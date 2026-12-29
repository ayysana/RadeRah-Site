import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module.js';
import { AuditModule } from '../common/audit/audit.module.js';
import { SpotplayerModule } from '../spotplayer/spotplayer.module.js';
import { AdminModule } from '../admin/admin.module.js';
import { NotificationsModule } from '../notifications/notification.module.js';
import { paymentGatewayFactory } from './gateways/gateway.factory.js';
import { PAYMENT_GATEWAY_CLIENT } from './gateways/payment-gateway.js';
import {
  InvoicesController,
  OrdersController,
  PaymentsAdminController,
  PaymentsController,
} from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [AuditModule, AuthModule, SpotplayerModule, AdminModule, NotificationsModule],
  controllers: [
    PaymentsController,
    OrdersController,
    InvoicesController,
    PaymentsAdminController,
  ],
  providers: [
    PaymentsService,
    {
      provide: PAYMENT_GATEWAY_CLIENT,
      useFactory: paymentGatewayFactory,
      inject: [ConfigService],
    },
  ],
  exports: [PaymentsService, PAYMENT_GATEWAY_CLIENT],
})
export class PaymentsModule {}
