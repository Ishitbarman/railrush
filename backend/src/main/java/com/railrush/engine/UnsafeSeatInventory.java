package com.railrush.engine;

import java.util.HashMap;
import java.util.Map;

/**
 * CONCEPT: race condition (check-then-act and lost update). THIS CLASS IS WRONG ON PURPOSE.
 *
 * Many threads read the same value of {@code available}, all decide a seat is free, all
 * compute the same seat number, pause, and then each writes "my value minus one".
 * Result: several users own one seat, the counter drops by only 1, and more tickets
 * are sold than there are seats. The sleep widens the window so it shows every time.
 */
public class UnsafeSeatInventory implements SeatInventory {

    private final int seats;
    private final Map<Integer, String> owners;   // not thread-safe
    private int available;                       // not volatile, not atomic

    public UnsafeSeatInventory(int seats) {
        this.seats = seats;
        this.available = seats;
        this.owners = new HashMap<>(seats * 2);
    }

    @Override
    public HoldResult holdSeat(String userId) throws InterruptedException {
        int seen = available;                    // 1. CHECK
        if (seen <= 0) {
            return HoldResult.soldOut();
        }
        int seatNo = Math.min(seats, Math.max(1, seats - seen + 1));
        Thread.sleep(5);                         // 2. other threads run here
        available = seen - 1;                    // 3. ACT on stale information
        owners.put(seatNo, userId);
        return HoldResult.held(seatNo);
    }

    @Override
    public boolean confirm(int seatNo, String userId) {
        return true;                             // never verifies ownership
    }

    @Override
    public boolean release(int seatNo, String userId) {
        owners.remove(seatNo);
        available++;                             // also a non-atomic read-modify-write
        return true;
    }

    @Override
    public int availableSeats() {
        return available;
    }
}
