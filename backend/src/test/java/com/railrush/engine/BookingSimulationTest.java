package com.railrush.engine;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.fail;

@Timeout(value = 5, unit = TimeUnit.MINUTES)
class BookingSimulationTest {

    /** speed 50: all simulated delays, and the hold timeout, run 50 times faster. */
    private static SimulationConfig fast(BookingMode mode, int users) {
        return new SimulationConfig(mode, 100, users, 100, 8, 5, 50, 0.1, 3, 50);
    }

    private static SimulationReport run(SimulationConfig config) {
        return new BookingSimulation(config, event -> { }).run();
    }

    @Test
    void unsafeModeCanOverbook() {
        for (int attempt = 1; attempt <= 5; attempt++) {
            Metrics m = run(fast(BookingMode.UNSAFE, 500)).metrics();
            if (m.confirmed() > m.seats() || m.duplicateSeatAssignments() > 0) {
                return;
            }
        }
        fail("UNSAFE mode never overbooked in 5 runs");
    }

    @ParameterizedTest
    @EnumSource(value = BookingMode.class, names = "UNSAFE", mode = EnumSource.Mode.EXCLUDE)
    void safeModeNeverOverbooksAcrossTwentyRuns(BookingMode mode) {
        long expired = 0;
        for (int attempt = 1; attempt <= 20; attempt++) {
            SimulationReport report = run(fast(mode, 1000));
            Metrics m = report.metrics();
            String context = mode + " run " + attempt + ": " + m;
            assertEquals(SimulationStatus.DONE, report.status(), context);
            assertTrue(report.integrity().passed(), context);
            assertTrue(m.confirmed() <= 100, context);
            assertEquals(0, m.duplicateSeatAssignments(), context);
            // every user ends in exactly one of these states
            assertEquals(1000, m.confirmed() + m.waitlisted() + m.paymentFailures() + m.holdsExpired(), context);
            assertEquals(m.paymentRequests(), m.paymentRequestsConsumed(), context);
            assertEquals(m.confirmed(), m.notificationsSent(), context);
            expired += m.holdsExpired();
        }
        System.out.println(mode + ": holds expired over 20 runs = " + expired);
    }

    /** Holds expire while payments are still running: the expiry/payment race must stay safe. */
    @ParameterizedTest
    @EnumSource(value = BookingMode.class, names = "UNSAFE", mode = EnumSource.Mode.EXCLUDE)
    void expiredHoldsNeverCauseDoubleBooking(BookingMode mode) {
        SimulationConfig config = new SimulationConfig(mode, 50, 500, 100, 4, 4, 50, 0.2, 0.2, 2);
        SimulationReport report = run(config);
        Metrics m = report.metrics();
        assertTrue(m.holdsExpired() > 0, "expected some expiries: " + m);
        assertTrue(report.integrity().passed(), m.toString());
        assertEquals(500, m.confirmed() + m.waitlisted() + m.paymentFailures() + m.holdsExpired(), m.toString());
    }

    @Test
    void cancelStopsARunningSimulation() throws Exception {
        CountDownLatch firstHold = new CountDownLatch(1);
        ConcurrentLinkedQueue<BookingEvent> events = new ConcurrentLinkedQueue<>();
        BookingSimulation simulation = new BookingSimulation(
                new SimulationConfig(BookingMode.ATOMIC, 100, 500, 50, 4, 5, 50, 0.1, 30, 0.1), event -> {
                    events.add(event);
                    if (event.type() == EventType.SEAT_HELD) {
                        firstHold.countDown();
                    }
                });
        CompletableFuture<SimulationReport> running = CompletableFuture.supplyAsync(simulation::run);
        assertTrue(firstHold.await(10, TimeUnit.SECONDS));

        simulation.cancel();
        SimulationReport report = running.get(20, TimeUnit.SECONDS);

        assertEquals(SimulationStatus.CANCELLED, report.status());
        assertTrue(report.integrity().passed());
        assertTrue(events.stream().anyMatch(e -> e.type() == EventType.DONE));
    }

    @Test
    void everySeatIsSoldWhenPaymentsNeverFail() {
        for (BookingMode mode : List.of(BookingMode.SYNCHRONIZED, BookingMode.REENTRANT_LOCK, BookingMode.ATOMIC)) {
            SimulationConfig config = new SimulationConfig(mode, 100, 500, 50, 4, 5, 50, 0, 60, 50);
            Metrics m = run(config).metrics();
            assertEquals(100, m.confirmed(), mode.name());
            assertEquals(400, m.waitlisted(), mode.name());
        }
    }

    /** The semaphore, not the number of workers, limits concurrent payments. */
    @Test
    void semaphoreNeverGoesBelowZero() {
        ConcurrentLinkedQueue<Object> free = new ConcurrentLinkedQueue<>();
        SimulationConfig config = new SimulationConfig(BookingMode.ATOMIC, 100, 300, 50, 12, 3, 50, 0.1, 60, 1.0);
        new BookingSimulation(config, event -> {
            if (event.type() == EventType.STATS) {
                free.add(event.data().get("semaphoreAvailable"));
            }
        }).run();
        assertTrue(free.stream().allMatch(v -> (int) v >= 0 && (int) v <= 3), free.toString());
        assertTrue(free.stream().anyMatch(v -> (int) v == 0), "gateway was never full: " + free);
    }
}
