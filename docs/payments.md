# Payment system (Phase 5)

RadeRah sells courses through a server-side order → payment → verification
flow. Prices are always read from the database, never from the browser, and
course access is granted only after the gateway verification succeeds on the
server.

## Data model

| Model | Purpose |
| --- | --- |
| `Order` | A purchase order with a unique `orderNumber`, frozen totals, status (`PENDING`, `PAID`, `FAILED`, `CANCELED`, `REFUNDED`), optional `idempotencyKey` and expiry. |
| `OrderItem` | Course line items with the title and unit price captured at order time (`courseId` is `SetNull` so order history survives course deletion). |
| `Payment` | One gateway attempt (`INITIATED`, `VERIFIED`, `FAILED`, `REFUNDED`, `CANCELED`) with a unique gateway `authority`, `refId`, stored `amount`, and error details. |
| `Refund` | An admin refund record (amount, reason, requester, status). |
| `Invoice` | Immutable JSON snapshot issued once an order is paid (`invoiceNumber` = `INV-<orderNumber>`). |

Migration: `apps/api/prisma/migrations/20261229093519_phase5_payments_orders_invoices`.

## Flow

1. `POST /api/v1/orders` — the server validates that every course is published,
   that the student is not already enrolled, computes `subtotal`/`total` from
   the database, and stores the order. An `Idempotency-Key` header makes retries
   return the same order. A zero-total order completes immediately (enrollment
   + invoice) without touching a gateway.
2. `POST /api/v1/orders/:id/pay` — refuses with `503` while
   `PAYMENT_ENABLED=false`; otherwise creates a `Payment` row and calls the
   configured gateway. Returns `{ paymentId, authority, redirectUrl }`.
3. The customer pays on the bank page and the gateway redirects the browser to
   `GET /api/v1/payments/callback/:gateway`.
4. The callback handler resolves the `Payment` by its `authority`, verifies it
   with the gateway **using the amount stored in the database**, and inside one
   transaction marks the payment `VERIFIED`, the order `PAID`, upserts an
   `ACTIVE` enrollment (`source: PURCHASE`), and issues the invoice. SpotPlayer
   license pre-issuance runs best-effort after the commit.
5. The browser is redirected to `PAYMENT_RESULT_URL` (`/#/payment/result`)
   with `status`, `order` and `ref` query parameters.

Duplicate callbacks are safe: an already-`VERIFIED` payment returns the
success redirect without re-verifying, and the transaction re-checks the
payment status so concurrent callbacks cannot double-grant access.

## Endpoints

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/payments/status` | public | `{ enabled, gateway, currency }` (no secrets) |
| `POST` | `/api/v1/orders` | student | create an order (`{ courseIds }`, optional `Idempotency-Key`) |
| `GET` | `/api/v1/orders/me` | student | paginated own orders |
| `GET` | `/api/v1/orders/:id` | owner / admin | order detail with payments + invoice summary |
| `POST` | `/api/v1/orders/:id/pay` | owner | initiate payment, returns gateway redirect URL |
| `POST` | `/api/v1/orders/:id/cancel` | owner | cancel a pending/failed order |
| `GET` | `/api/v1/payments/callback/:gateway` | public | gateway return URL → verify → redirect |
| `GET` | `/api/v1/payments/me` | student | own payment attempts |
| `GET` | `/api/v1/invoices/me` | student | own invoices |
| `GET` | `/api/v1/invoices/:orderId` | owner / admin | invoice snapshot |
| `GET` | `/api/v1/admin/orders` | ADMIN | all orders (filter by status/user/search/date) |
| `GET` | `/api/v1/admin/orders/:id` | ADMIN | order detail with buyer |
| `GET` | `/api/v1/admin/payments` | ADMIN | all payments + refunds |
| `GET` | `/api/v1/admin/payments/reports` | ADMIN | totals, by-gateway and 30-day daily series |
| `POST` | `/api/v1/admin/payments/:id/refund` | ADMIN | record refund, mark order refunded, revoke access/licenses |

## Gateways

All providers implement `PaymentGateway`
(`apps/api/src/payments/gateways/payment-gateway.ts`) and are selected by
`PAYMENT_GATEWAY`. Amounts are Toman at the service boundary; gateways that
expect Rial multiply by 10.

### Zarinpal (recommended)

- Request: `POST https://payment.zarinpal.com/pg/v4/payment/request.json`
- StartPay: `https://payment.zarinpal.com/pg/StartPay/{authority}`
- Verify: `POST https://payment.zarinpal.com/pg/v4/payment/verify.json`
- Callback query: `Authority`, `Status=OK|NOK`
- Verify codes `100` and `101` (already verified) are treated as success.
- Sandbox: `PAYMENT_SANDBOX=true` switches to `sandbox.zarinpal.com`.

### IDPay (alternative)

- Create: `POST https://api.idpay.ir/v1.1/payment` (`X-API-KEY`, `X-SANDBOX`)
- Verify: `POST https://api.idpay.ir/v1.1/payment/verify`
- Callback query: `id`, `order_id`, `status` (`100`/`101` = paid)

### Mock (tests only)

`MockGateway` is deterministic and used by the automated e2e suite. It is
rejected by environment validation when `NODE_ENV=production`, so it can never
fake a successful payment on a live deployment.

## Keeping the gateway disabled until launch

The gateway stays off by default (`PAYMENT_ENABLED=false`,
`PAYMENT_GATEWAY=none`). In that state:

- `GET /payments/status` returns `{ enabled: false, gateway: "none" }`.
- `POST /orders/:id/pay` returns `503` with
  «درگاه پرداخت هنوز فعال نشده است…».
- The checkout page shows a clear Persian notice instead of a pay button.

### Activating after eNAMAD approval

1. Obtain the gateway merchant credentials (Zarinpal merchant ID or IDPay API
   key) and confirm the domain is verified with eNAMAD.
2. Set the environment variables on the API host:

   ```env
   PAYMENT_ENABLED=true
   PAYMENT_GATEWAY=zarinpal
   ZARINPAL_MERCHANT_ID=<merchant-id>
   PAYMENT_CALLBACK_BASE_URL=https://raderah.ir
   PAYMENT_RESULT_URL=https://raderah.ir/#/payment/result
   PAYMENT_SANDBOX=false
   ```

3. Ensure `https://raderah.ir/api/v1/payments/callback/zarinpal` is publicly
   reachable over HTTPS (the reverse proxy must forward `/api` to the API).
4. Test once with `PAYMENT_SANDBOX=true` on the sandbox credentials, then
   switch to live credentials.
5. Verify the result page, the enrollment, the invoice, and the admin payment
   report.

No code changes are required to switch gateways — only configuration.

## Refunds

Zarinpal and IDPay do not expose a public refund API. The admin refund endpoint
records the refund, marks the payment/order `REFUNDED`, revokes the purchase
enrollment, and revokes the SpotPlayer license (best-effort). Returning the
money itself is performed in the gateway merchant panel; the refund record
keeps the platform's financial history consistent.

## Tests

- Unit: `pnpm --filter @raderah/api test` covers gateway request/verify
  mapping (mocked `fetch`) and environment validation rules.
- E2E: `test/payments.e2e-spec.ts` runs the real order/payment/callback/
  refund/report flow against PostgreSQL with `MockGateway`, including
  idempotency, duplicate callbacks, failed/canceled payments, zero-total
  orders, RBAC and the disabled-gateway `503` path.
- Web: `src/lib/payments.spec.ts` covers the client headers and query strings.
