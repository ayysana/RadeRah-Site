import type { ConfigService } from '@nestjs/config';
import {
  PaymentGatewayName,
  type EnvironmentVariables,
} from '../../config/env.validation.js';
import { IdpayGateway } from './idpay.gateway.js';
import { MockGateway } from './mock.gateway.js';
import type { PaymentGateway } from './payment-gateway.js';
import { ZarinpalGateway } from './zarinpal.gateway.js';

/**
 * Builds the configured gateway client. When payments are disabled or no
 * gateway is selected, a disabled stub is returned — it is never called
 * because PaymentsService checks PAYMENT_ENABLED first.
 */
export function paymentGatewayFactory(
  config: ConfigService<EnvironmentVariables, true>,
): PaymentGateway {
  const gateway = config.get('PAYMENT_GATEWAY', { infer: true });
  switch (gateway) {
    case PaymentGatewayName.Zarinpal:
      return new ZarinpalGateway(config);
    case PaymentGatewayName.Idpay:
      return new IdpayGateway(config);
    case PaymentGatewayName.Mock:
      return new MockGateway();
    default:
      return new DisabledGateway();
  }
}

export class DisabledGateway implements PaymentGateway {
  readonly name = 'none';

  createPayment(): Promise<never> {
    return Promise.reject(new Error('Payment gateway is disabled'));
  }

  verifyPayment(): Promise<never> {
    return Promise.reject(new Error('Payment gateway is disabled'));
  }

  parseCallback(): { authority: string | null; canceled: boolean } {
    return { authority: null, canceled: true };
  }
}
