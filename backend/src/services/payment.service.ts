import crypto from 'node:crypto';
import prisma from '../lib/prisma.js';
import type { PaymentConfig } from '../../prisma/generated/prisma/client.js';
import sseService from './sse.service.js';
import { getPaymentConfig } from './payment-config.service.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { totalFromItems } from '../lib/pricing.js';
import { roundMoney } from '../lib/money.js';

type PayableMethod = 'CASH' | 'CARD' | 'UPI';

interface InitiateOptions {
  branchId?: string;
}

/** The subset of a Razorpay webhook body this service reads. */
interface RazorpayWebhookPayload {
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        notes?: { paymentId?: string };
      };
    };
  };
  entity?: {
    id?: string;
    notes?: { paymentId?: string };
  };
  notes?: { paymentId?: string };
}

/**
 * Demo payments let a demo/staging build mark a payment as PAID without a real
 * PSP callback. This is explicit: it must be switched on, and it defaults to
 * off in production. It is never inferred from a missing webhook secret.
 */
export function demoPaymentsEnabled(): boolean {
  const raw = process.env.DEMO_PAYMENTS_ENABLED;
  if (raw !== undefined) return raw === 'true' || raw === '1';
  return process.env.NODE_ENV !== 'production';
}

function assertMethodEnabled(method: PayableMethod, config: PaymentConfig | null) {
  if (!config) return; // No config yet — treat defaults as enabled (cash/card) except UPI.
  if (method === 'CASH' && !config.cashEnabled) {
    throw badRequest('Cash payments are disabled', 'METHOD_DISABLED');
  }
  if (method === 'CARD' && !config.cardEnabled) {
    throw badRequest('Card payments are disabled', 'METHOD_DISABLED');
  }
  if (method === 'UPI' && !config.upiEnabled && !demoPaymentsEnabled()) {
    throw badRequest('UPI payments are disabled for this café', 'METHOD_DISABLED');
  }
}

/**
 * An order can only be billed once every line has been served. A previously
 * failed/refunded payment leaves the order in PAYMENT_PENDING, so that state is
 * payable too (it is only ever reached after the order was served).
 */
function assertOrderPayable(order: {
  status: string;
  items: Array<{ itemStatus: string }>;
}) {
  const allServed = order.items.length > 0 && order.items.every((item) => item.itemStatus === 'SERVED');
  const payableStatus = order.status === 'SERVED' || order.status === 'PAYMENT_PENDING';
  if (!allServed || !payableStatus) {
    throw conflict('All items must be served before taking payment', 'ORDER_NOT_SERVED');
  }
}

class PaymentService {
  /**
   * Start a payment for an order. Idempotent: re-initiating a still-pending
   * payment returns the existing row instead of creating a duplicate, while a
   * failed/refunded attempt is re-armed so the order can still be settled
   * (orderId is unique, so a fresh row cannot be created).
   */
  private async initiate(orderId: string, method: PayableMethod, _userId: string, options: InitiateOptions = {}) {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, payment: true },
    });

    if (!order) throw notFound('Order not found', 'ORDER_NOT_FOUND');
    if (options.branchId && order.branchId !== options.branchId) {
      throw forbidden('Order does not belong to the selected branch', 'BRANCH_MISMATCH');
    }

    if (order.payment) {
      if (order.payment.status === 'PAID') {
        throw conflict('This order has already been paid', 'ALREADY_PAID');
      }
      // Retry/refresh of the same pending intent — hand back the same row.
      if (order.payment.status === 'PENDING' && order.payment.method === method) {
        return order.payment;
      }
      // PENDING for a different method (e.g. an abandoned UPI intent) or
      // FAILED / REFUNDED: fall through and re-arm the row below.
    }

    assertOrderPayable(order);

    const config = await getPaymentConfig();
    assertMethodEnabled(method, config);

    if (method === 'UPI' && !demoPaymentsEnabled()) {
      if (!config?.upiEnabled || !config.upiId) {
        throw badRequest('UPI payments are not configured for this café', 'UPI_NOT_CONFIGURED');
      }
    }

    const { taxTotal, total } = totalFromItems(order.items);
    const upiName = config?.upiName || 'Cafe POS';
    const realUpiId = config?.upiId?.trim();
    const upiQrData =
      method === 'UPI'
        ? realUpiId
          ? `upi://pay?pa=${encodeURIComponent(realUpiId)}&pn=${encodeURIComponent(upiName)}&am=${total}&cu=INR&tn=${encodeURIComponent(
              `Order-${order.orderNumber}`,
            )}`
          : `DEMO_UPI_PAYMENT|order=${order.orderNumber}|amount=${total}`
        : null;

    const payment = await prisma.$transaction(async (tx) => {
      // Re-check inside the transaction so two concurrent taps cannot both create a row.
      const existing = await tx.payment.findUnique({ where: { orderId } });

      if (existing) {
        if (existing.status === 'PAID') {
          throw conflict('This order has already been paid', 'ALREADY_PAID');
        }
        if (existing.status === 'PENDING' && existing.method === method) {
          return existing;
        }

        // Re-arm a failed/refunded attempt, or switch an abandoned pending
        // intent to the requested method, so the cashier can collect it.
        const reset = await tx.payment.update({
          where: { orderId },
          data: {
            method,
            status: 'PENDING',
            amount: total,
            taxTotal,
            upiQrData: upiQrData ?? null,
            razorpayId: null,
            confirmedById: null,
            amountTendered: null,
            change: null,
          },
        });

        await tx.order.update({ where: { id: orderId }, data: { status: 'PAYMENT_PENDING' } });
        return reset;
      }

      const created = await tx.payment.create({
        data: {
          orderId,
          method,
          amount: total,
          taxTotal,
          status: 'PENDING',
          ...(upiQrData ? { upiQrData } : {}),
        },
      });

      await tx.order.update({ where: { id: orderId }, data: { status: 'PAYMENT_PENDING' } });
      return created;
    });

    sseService.broadcast(
      'order:status_updated',
      { orderId, status: 'PAYMENT_PENDING', paymentId: payment.id, method },
      { targetBranchId: order.branchId },
    );

    return payment;
  }

  async initiateCashOrCard(
    orderId: string,
    method: 'CASH' | 'CARD',
    userId: string,
    options: InitiateOptions = {},
  ) {
    return this.initiate(orderId, method, userId, options);
  }

  async initiateUPI(orderId: string, userId: string, options: InitiateOptions = {}) {
    return this.initiate(orderId, 'UPI', userId, options);
  }

  /**
   * Confirm a pending payment. Idempotent: confirming an already-PAID payment
   * returns the stored row so webhook retries and double taps are safe.
   */
  async confirmPayment(
    paymentId: string,
    userId: string,
    amountTendered?: number,
    userRole?: string,
    options: InitiateOptions = {},
  ) {
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { order: true },
    });

    if (!payment) throw notFound('Payment not found', 'PAYMENT_NOT_FOUND');
    if (options.branchId && payment.order.branchId !== options.branchId) {
      throw forbidden('Payment does not belong to the selected branch', 'BRANCH_MISMATCH');
    }
    if (userRole === 'WAITER' && !demoPaymentsEnabled()) {
      throw forbidden('Waiters cannot confirm payments', 'FORBIDDEN');
    }

    if (payment.status === 'PAID') return payment;
    if (payment.status !== 'PENDING') {
      throw conflict(`Payment is ${payment.status} and cannot be confirmed`, 'PAYMENT_NOT_PENDING');
    }

    let change: number | undefined;
    if (payment.method === 'CASH') {
      const tendered = Number(amountTendered);
      if (!Number.isFinite(tendered) || tendered < payment.amount) {
        throw badRequest('Insufficient cash tendered', 'INSUFFICIENT_TENDER');
      }
      change = roundMoney(tendered - payment.amount);
    }

    const { updatedPayment, orderSettled } = await prisma.$transaction(async (tx) => {
      const current = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!current) throw notFound('Payment not found', 'PAYMENT_NOT_FOUND');
      if (current.status === 'PAID') {
        return { updatedPayment: current, orderSettled: false };
      }

      const updated = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: 'PAID',
          confirmedById: userId === 'system' ? null : userId,
          ...(payment.method === 'CASH'
            ? { amountTendered: roundMoney(Number(amountTendered)), change }
            : {}),
        },
      });

      // A prepaid self-order can be paid online while still PENDING/COOKING.
      // Only settle the order once it is served (or explicitly awaiting
      // payment); otherwise it would disappear from the kitchen/waiter queues.
      // Serving later closes it as PAID because the payment is already PAID.
      const order = await tx.order.findUnique({
        where: { id: current.orderId },
        select: { status: true },
      });
      const shouldSettleOrder =
        order?.status === 'SERVED' || order?.status === 'PAYMENT_PENDING';

      if (shouldSettleOrder) {
        await tx.order.update({ where: { id: current.orderId }, data: { status: 'PAID' } });
      }

      return { updatedPayment: updated, orderSettled: shouldSettleOrder };
    });

    sseService.broadcast(
      'payment:confirmed',
      {
        paymentId,
        orderId: payment.orderId,
        method: payment.method,
        amount: payment.amount,
      },
      { targetBranchId: payment.order.branchId },
    );

    if (orderSettled) {
      sseService.broadcast(
        'order:status_updated',
        { orderId: payment.orderId, status: 'PAID' },
        { targetBranchId: payment.order.branchId },
      );
    }

    return updatedPayment;
  }

  /**
   * Verify and apply a Razorpay webhook.
   *
   * With a configured secret, the signature must match the raw request body.
   * Without a secret we only accept the callback in explicitly-enabled demo
   * mode; otherwise it is rejected so a public endpoint cannot mark orders paid.
   */
  async handleRazorpayWebhook(
    payload: RazorpayWebhookPayload,
    signature: string | undefined,
    rawBody?: Buffer,
  ) {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!webhookSecret) {
      if (!demoPaymentsEnabled()) {
        throw unauthorized('Webhook signing secret is not configured', 'WEBHOOK_NOT_CONFIGURED');
      }
      console.warn('⚡ Razorpay webhook accepted in DEMO mode (no signature verification)');
    } else {
      if (!signature) throw unauthorized('Missing webhook signature', 'INVALID_SIGNATURE');
      const expected = crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody ?? Buffer.from(JSON.stringify(payload)))
        .digest('hex');

      const provided = signature.trim().toLowerCase();
      const valid =
        provided.length === expected.length &&
        crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
      if (!valid) throw unauthorized('Invalid webhook signature', 'INVALID_SIGNATURE');
    }

    const paymentId =
      payload?.payload?.payment?.entity?.notes?.paymentId ??
      payload?.entity?.notes?.paymentId ??
      payload?.notes?.paymentId;
    const razorpayId =
      payload?.payload?.payment?.entity?.id ?? payload?.entity?.id ?? undefined;

    if (!paymentId) {
      // Nothing to apply; acknowledge so Razorpay does not keep retrying unknown events.
      return { applied: false };
    }

    const payment = await prisma.payment.findUnique({
      where: { id: String(paymentId) },
      select: { id: true, status: true },
    });
    if (!payment) return { applied: false };
    if (payment.status === 'PAID') return { applied: true };

    if (razorpayId) {
      await prisma.payment.update({ where: { id: payment.id }, data: { razorpayId: String(razorpayId) } });
    }

    await this.confirmPayment(payment.id, 'system');
    return { applied: true };
  }
}

export const paymentService = new PaymentService();
export default paymentService;
