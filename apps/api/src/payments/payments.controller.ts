import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import {
  CheckDiscountDto,
  CreateOrderDto,
  QueryOrdersDto,
  QueryPaymentsDto,
  RefundPaymentDto,
} from './dto/payment.dto.js';
import { PaymentsService } from './payments.service.js';

@Controller({ path: 'payments', version: '1' })
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  /** Public, secret-free gateway status for the checkout page. */
  @Get('status')
  status() {
    return this.payments.status();
  }

  /**
   * Gateway return URL. The browser lands here after paying; the service
   * verifies server-side and redirects to the web result page.
   */
  @Get('callback/:gateway')
  async callback(
    @Param('gateway') gateway: string,
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ): Promise<void> {
    const redirectUrl = await this.payments.handleCallback(gateway, query);
    res.redirect(302, redirectUrl);
  }

  @Get('me')
  @UseGuards(SessionGuard)
  mine(@CurrentUser() user: CurrentUserType) {
    return this.payments.listMyPayments(user.id);
  }

  /**
   * Checkout discount preview (Phase 13): computes the discount for an
   * amount without claiming usage, so the student sees the final total
   * before creating the order.
   */
  @Post('discounts/check')
  @HttpCode(200)
  @UseGuards(SessionGuard)
  checkDiscount(
    @CurrentUser() _user: CurrentUserType,
    @Body() dto: CheckDiscountDto,
  ) {
    return this.payments.previewDiscount(dto.code, dto.amount);
  }
}

@Controller({ path: 'orders', version: '1' })
@UseGuards(SessionGuard)
export class OrdersController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  create(
    @CurrentUser() user: CurrentUserType,
    @Body() dto: CreateOrderDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.createOrder(user.id, dto, idempotencyKey);
  }

  @Get('me')
  mine(
    @CurrentUser() user: CurrentUserType,
    @Query() query: QueryOrdersDto,
  ) {
    return this.payments.listMyOrders(user.id, query);
  }

  @Get(':id')
  get(@CurrentUser() user: CurrentUserType, @Param('id') id: string) {
    return this.payments.getOrder(user.id, user.role, id);
  }

  @Post(':id/pay')
  @HttpCode(200)
  pay(
    @CurrentUser() user: CurrentUserType,
    @Param('id') id: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.payments.initiatePayment(user.id, id, idempotencyKey);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: CurrentUserType, @Param('id') id: string) {
    return this.payments.cancelOrder(user.id, id);
  }
}

@Controller({ path: 'invoices', version: '1' })
@UseGuards(SessionGuard)
export class InvoicesController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('me')
  mine(@CurrentUser() user: CurrentUserType) {
    return this.payments.listMyInvoices(user.id);
  }

  @Get(':orderId')
  get(@CurrentUser() user: CurrentUserType, @Param('orderId') orderId: string) {
    return this.payments.getInvoice(user.id, user.role, orderId);
  }
}

@Controller({ path: 'admin', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class PaymentsAdminController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('orders')
  listOrders(@Query() query: QueryOrdersDto) {
    return this.payments.adminListOrders(query);
  }

  @Get('orders/:id')
  getOrder(@Param('id') id: string) {
    return this.payments.adminGetOrder(id);
  }

  @Get('payments')
  listPayments(@Query() query: QueryPaymentsDto) {
    return this.payments.adminListPayments(query);
  }

  @Get('payments/reports')
  reports() {
    return this.payments.paymentReports();
  }

  @Post('payments/:id/refund')
  @HttpCode(200)
  refund(
    @Param('id') id: string,
    @Body() dto: RefundPaymentDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.payments.refundPayment(id, dto, user.id);
  }
}
