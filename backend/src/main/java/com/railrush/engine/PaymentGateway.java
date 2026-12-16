package com.railrush.engine;

import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadLocalRandom;

/**
 * CONCEPT: Semaphore.
 * The bank accepts only K payments at the same time. A thread needs one of K permits
 * before it may pay, and gives it back afterwards (in finally).
 * The limit only bites when paymentWorkers is larger than paymentSlots.
 */
public class PaymentGateway {

    private final Semaphore slots;
    private final double failureRate;
    private final double speed;

    public PaymentGateway(int paymentSlots, double failureRate, double speed) {
        this.slots = new Semaphore(paymentSlots, true);
        this.failureRate = failureRate;
        this.speed = speed;
    }

    /** Takes 40-200 ms (before the speed factor). Returns true if the payment succeeded. */
    boolean pay() throws InterruptedException {
        slots.acquire();
        try {
            SimulatedDelay.sleep(ThreadLocalRandom.current().nextInt(40, 201), speed);
            return ThreadLocalRandom.current().nextDouble() >= failureRate;
        } finally {
            slots.release();
        }
    }

    int availableSlots() {
        return slots.availablePermits();
    }
}
