package com.railrush.engine;

import java.util.Map;
import java.util.Queue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.LongAdder;

/**
 * CONCEPT: CompletableFuture chain.
 * After a confirmation: generate PNR -> send SMS -> send email, each step running
 * asynchronously after the previous one, without blocking the user's thread.
 */
public class NotificationService implements AutoCloseable {

    private final ExecutorService pool = Executors.newFixedThreadPool(8, new NamedThreadFactory("notify-%d"));
    private final Queue<CompletableFuture<Void>> chains = new ConcurrentLinkedQueue<>();
    private final AtomicLong pnrSequence =
            new AtomicLong(ThreadLocalRandom.current().nextLong(1_000_000_000L, 9_000_000_000L));
    private final LongAdder sent = new LongAdder();
    private final EventPublisher events;
    private final double speed;

    NotificationService(EventPublisher events, double speed) {
        this.events = events;
        this.speed = speed;
    }

    void confirmationFor(String userId, int seatNo) {
        CompletableFuture<Void> chain = CompletableFuture
                .supplyAsync(() -> {
                    String pnr = Long.toString(pnrSequence.incrementAndGet());
                    events.publish(EventType.CONFIRMED, userId, seatNo, "CONFIRMED, PNR " + pnr,
                            Map.of("pnr", pnr));
                    return pnr;
                }, pool)
                .thenApplyAsync(pnr -> {
                    pause(30);      // "send SMS"
                    events.publish(EventType.NOTIFICATION_SENT, userId, seatNo, "SMS sent for PNR " + pnr);
                    return pnr;
                }, pool)
                .thenAcceptAsync(pnr -> {
                    pause(40);      // "send email"
                    events.publish(EventType.NOTIFICATION_SENT, userId, seatNo, "email sent for PNR " + pnr);
                    sent.increment();
                }, pool);
        chains.add(chain);
    }

    private void pause(double millis) {
        try {
            SimulatedDelay.sleep(millis, speed);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("notification interrupted", e);
        }
    }

    /** Waits for every chain started so far. */
    void awaitAll() throws InterruptedException {
        try {
            CompletableFuture.allOf(chains.toArray(CompletableFuture[]::new)).get(120, TimeUnit.SECONDS);
        } catch (ExecutionException | TimeoutException e) {
            throw new IllegalStateException("notifications did not finish", e);
        }
    }

    /** Number of completed chains (PNR, SMS and email all done). */
    long sent() {
        return sent.sum();
    }

    @Override
    public void close() {
        ExecutorShutdown.shutdownAndAwait(pool);
    }
}
