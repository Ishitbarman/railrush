package com.railrush.engine;

/**
 * CONCEPT: the consumer half of producer-consumer.
 * Runs in its own pool (payment-worker-N): takes a request, pays, and settles the seat.
 */
public class PaymentWorker implements Runnable {

    private final BookingContext ctx;

    PaymentWorker(BookingContext ctx) {
        this.ctx = ctx;
    }

    @Override
    public void run() {
        try {
            PaymentRequest request;
            while (!ctx.cancellation.isCancelled() && (request = ctx.queue.take()) != null) {
                process(request);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();     // shutting down
        }
    }

    private void process(PaymentRequest request) throws InterruptedException {
        ctx.queueWait.record(System.nanoTime() - request.enqueuedAt());
        String user = request.userId();
        int seat = request.seatNo();
        if (request.isClaimed()) {
            return;     // the hold expired while the request was still queued
        }
        ctx.threadBusy();
        try {
            ctx.events.publish(EventType.PAYMENT_STARTED, user, seat, "payment started");
            boolean paid = ctx.gateway.pay();
            if (!request.claim()) {
                ctx.events.publish(paid ? EventType.PAYMENT_OK : EventType.PAYMENT_FAILED, user, seat,
                        paid ? "paid after the hold expired - refunded" : "payment failed after the hold expired");
                return;
            }
            if (!paid) {
                ctx.paymentFailures.increment();
                ctx.releaseSeat(seat, user);
                ctx.events.publish(EventType.PAYMENT_FAILED, user, seat, "payment failed, seat released");
                request.outcome().complete(BookingResult.Status.PAYMENT_FAILED);
                return;
            }
            ctx.events.publish(EventType.PAYMENT_OK, user, seat, "payment successful");
            if (ctx.inventory.confirm(seat, user)) {
                ctx.recordConfirmation(seat, user);
                request.outcome().complete(BookingResult.Status.CONFIRMED);
            } else {
                request.outcome().complete(BookingResult.Status.HOLD_EXPIRED);
            }
        } finally {
            ctx.threadIdle();
        }
    }
}
