package com.railrush.engine;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The item passed from producer (user thread) to consumer (payment worker).
 *
 * CONCEPT: AtomicBoolean as a "claim once" flag. The payment worker and the hold-expiry
 * timer race to decide what happens to the seat; compareAndSet lets exactly one win.
 */
public class PaymentRequest {

    private final String userId;
    private final int seatNo;
    private final AtomicBoolean claimed = new AtomicBoolean();
    private final CompletableFuture<BookingResult.Status> outcome = new CompletableFuture<>();
    private volatile long enqueuedAt;

    public PaymentRequest(String userId, int seatNo) {
        this.userId = userId;
        this.seatNo = seatNo;
    }

    String userId() {
        return userId;
    }

    int seatNo() {
        return seatNo;
    }

    /** True for the first caller only. */
    boolean claim() {
        return claimed.compareAndSet(false, true);
    }

    boolean isClaimed() {
        return claimed.get();
    }

    CompletableFuture<BookingResult.Status> outcome() {
        return outcome;
    }

    void markEnqueued() {
        enqueuedAt = System.nanoTime();
    }

    long enqueuedAt() {
        return enqueuedAt;
    }
}
