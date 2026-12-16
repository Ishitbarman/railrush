package com.railrush.engine;

import java.util.Queue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.LongAccumulator;
import java.util.concurrent.atomic.LongAdder;
import java.util.function.Consumer;

/**
 * Everything the threads of one simulation share. All counters here are thread-safe in
 * EVERY mode: only the SeatInventory is allowed to be broken, so the measurements
 * of the UNSAFE run can be trusted.
 */
final class BookingContext {

    final SimulationConfig config;
    final EventPublisher events;
    final SeatInventory inventory;
    final AvailabilityView view;
    final PaymentQueue queue;
    final PaymentGateway gateway;
    final CancellationFlag cancellation = new CancellationFlag();

    final WaitStats lockWait = new WaitStats();
    final WaitStats queueWait = new WaitStats();
    final LongAdder paymentFailures = new LongAdder();
    final LongAdder holdsExpired = new LongAdder();
    final LongAdder gaveUp = new LongAdder();
    final Queue<String> waitlist = new ConcurrentLinkedQueue<>();

    /** Independent ledger of every ticket sold; the integrity check reads only this. */
    final Queue<Confirmation> ledger = new ConcurrentLinkedQueue<>();
    final AtomicInteger confirmed = new AtomicInteger();
    private final ConcurrentMap<Integer, AtomicInteger> salesPerSeat = new ConcurrentHashMap<>();

    private final AtomicInteger activeThreads = new AtomicInteger();
    private final LongAccumulator peakActiveThreads = new LongAccumulator(Math::max, 0);

    BookingContext(SimulationConfig config, Consumer<BookingEvent> listener) {
        this.config = config;
        this.events = new EventPublisher(listener);
        this.inventory = SeatInventory.create(config.mode(), config.seats(), config.speed(), lockWait);
        this.view = new AvailabilityView(config.seats());
        this.queue = new PaymentQueue(config.queueCapacity());
        this.gateway = new PaymentGateway(config.paymentSlots(), config.paymentFailureRate(), config.speed());
    }

    void releaseSeat(int seatNo, String userId) {
        view.released(seatNo, userId);      // chart first, so it never shows a false double booking
        inventory.release(seatNo, userId);
    }

    void recordConfirmation(int seatNo, String userId) {
        view.booked(seatNo, userId);
        ledger.add(new Confirmation(seatNo, userId));
        int total = confirmed.incrementAndGet();
        int sales = salesPerSeat.computeIfAbsent(seatNo, k -> new AtomicInteger()).incrementAndGet();
        if (sales > 1) {
            events.publish(EventType.OVERBOOKED, userId, seatNo,
                    "seat " + seatNo + " has now been sold " + sales + " times");
        } else if (total > config.seats()) {
            events.publish(EventType.OVERBOOKED, userId, seatNo,
                    "ticket " + total + " sold for a train with " + config.seats() + " seats");
        }
    }

    void threadBusy() {
        peakActiveThreads.accumulate(activeThreads.incrementAndGet());
    }

    void threadIdle() {
        activeThreads.decrementAndGet();
    }

    int activeThreads() {
        return activeThreads.get();
    }

    int peakActiveThreads() {
        return (int) peakActiveThreads.get();
    }
}
