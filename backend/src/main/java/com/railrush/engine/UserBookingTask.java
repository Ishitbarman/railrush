package com.railrush.engine;

import java.util.concurrent.Callable;
import java.util.concurrent.ExecutionException;

/**
 * CONCEPT: Callable - a task that returns a value (collected later through a Future).
 * One instance = one user: check and hold a seat, queue for payment, wait for the result.
 */
public class UserBookingTask implements Callable<BookingResult> {

    private final String userId;
    private final BookingContext ctx;
    private final StartGate gate;
    private final HoldExpiryService expiry;
    private final NotificationService notifications;

    UserBookingTask(String userId, BookingContext ctx, StartGate gate,
                    HoldExpiryService expiry, NotificationService notifications) {
        this.userId = userId;
        this.ctx = ctx;
        this.gate = gate;
        this.expiry = expiry;
        this.notifications = notifications;
    }

    @Override
    public BookingResult call() throws ExecutionException {
        try {
            gate.awaitTenAm();                  // everyone waits here, then rushes
            if (ctx.cancellation.isCancelled()) {
                return result(BookingResult.Status.CANCELLED, 0);
            }
            ctx.threadBusy();
            try {
                return book();
            } finally {
                ctx.threadIdle();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return result(BookingResult.Status.CANCELLED, 0);
        } finally {
            gate.userFinished();
        }
    }

    private BookingResult book() throws InterruptedException, ExecutionException {
        ctx.events.publish(EventType.USER_STARTED, userId, null, "checking availability");

        HoldResult hold = ctx.inventory.holdSeat(userId);
        if (hold.status() != HoldResult.Status.HELD) {
            boolean gaveUp = hold.status() == HoldResult.Status.GAVE_UP;
            if (gaveUp) {
                ctx.gaveUp.increment();
            }
            ctx.waitlist.add(userId);
            ctx.events.publish(EventType.WAITLISTED, userId, null,
                    gaveUp ? "gave up waiting for the lock, waitlisted" : "no seat left, waitlisted");
            return result(BookingResult.Status.WAITLISTED, 0);
        }

        int seat = hold.seatNo();
        ctx.view.held(seat, userId);
        ctx.events.publish(EventType.SEAT_HELD, userId, seat, "holding seat " + seat);

        PaymentRequest request = new PaymentRequest(userId, seat);
        expiry.watch(request);
        ctx.events.publish(EventType.PAYMENT_QUEUED, userId, seat, "waiting in the payment queue");
        ctx.queue.put(request);                 // producer side; blocks if the queue is full

        BookingResult.Status status = request.outcome().get();     // wait for worker or timer
        if (status == BookingResult.Status.CONFIRMED) {
            notifications.confirmationFor(userId, seat);
        }
        return result(status, seat);
    }

    private BookingResult result(BookingResult.Status status, int seat) {
        return new BookingResult(userId, status, seat);
    }
}
