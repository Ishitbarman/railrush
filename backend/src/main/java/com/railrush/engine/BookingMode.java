package com.railrush.engine;

/** The four seat-inventory strategies that can be compared under the same scenario. */
public enum BookingMode {
    UNSAFE("No synchronization: plain int counter and HashMap. Shows the race condition (overbooking)."),
    SYNCHRONIZED("Intrinsic monitor locks: every check-and-update runs inside a synchronized method or block."),
    REENTRANT_LOCK("Fair ReentrantLock with tryLock(timeout), so a waiting user can give up."),
    ATOMIC("Lock-free: AtomicInteger compareAndSet loop plus ConcurrentHashMap for seat ownership.");

    private final String description;

    BookingMode(String description) {
        this.description = description;
    }

    public String description() {
        return description;
    }
}
