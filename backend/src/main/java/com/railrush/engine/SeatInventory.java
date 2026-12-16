package com.railrush.engine;

/**
 * The shared resource that all user threads fight over. Each concurrency mode is one
 * implementation. A seat goes FREE -> HELD -> BOOKED, or HELD -> FREE when released.
 */
public interface SeatInventory {

    /** Checks availability and holds one seat for the user (atomically, except in UNSAFE). */
    HoldResult holdSeat(String userId) throws InterruptedException;

    /** HELD by this user -> BOOKED. Returns false if the user no longer holds the seat. */
    boolean confirm(int seatNo, String userId);

    /** HELD by this user -> FREE. Returns false if the user does not hold the seat. */
    boolean release(int seatNo, String userId);

    /** The inventory's own free-seat counter (may be wrong in UNSAFE mode). */
    int availableSeats();

    static SeatInventory create(BookingMode mode, int seats, double speed, WaitStats lockWait) {
        return switch (mode) {
            case UNSAFE -> new UnsafeSeatInventory(seats);
            case SYNCHRONIZED -> new SynchronizedSeatInventory(seats, lockWait);
            case REENTRANT_LOCK -> new ReentrantLockSeatInventory(
                    seats, lockWait, Math.max(100, (long) (2000 / speed)));
            case ATOMIC -> new AtomicSeatInventory(seats);
        };
    }
}
