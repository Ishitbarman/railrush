package com.railrush.engine;

import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * CONCEPT: ScheduledExecutorService.
 * When a seat is held a timer is armed. If payment has not been settled when it fires,
 * the seat is released automatically. If payment finishes first, the timer is cancelled.
 */
public class HoldExpiryService implements AutoCloseable {

    private final ScheduledThreadPoolExecutor scheduler =
            new ScheduledThreadPoolExecutor(1, new NamedThreadFactory("hold-expiry-%d"));
    private final BookingContext ctx;
    private final long holdNanos;

    HoldExpiryService(BookingContext ctx) {
        this.ctx = ctx;
        this.holdNanos = (long) (ctx.config.holdSeconds() * 1_000_000_000 / ctx.config.speed());
        scheduler.setRemoveOnCancelPolicy(true);
    }

    void watch(PaymentRequest request) {
        ScheduledFuture<?> timer = scheduler.schedule(() -> expire(request), holdNanos, TimeUnit.NANOSECONDS);
        request.outcome().whenComplete((status, error) -> timer.cancel(false));
    }

    private void expire(PaymentRequest request) {
        if (!request.claim()) {
            return;     // the payment worker got there first
        }
        ctx.holdsExpired.increment();
        ctx.releaseSeat(request.seatNo(), request.userId());
        ctx.events.publish(EventType.HOLD_EXPIRED, request.userId(), request.seatNo(),
                "hold expired, seat released");
        request.outcome().complete(BookingResult.Status.HOLD_EXPIRED);
    }

    @Override
    public void close() {
        scheduler.shutdownNow();
        ExecutorShutdown.shutdownAndAwait(scheduler);
    }
}
