package com.railrush.engine;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * CONCEPT: lock-free programming with compare-and-set (CAS) and ConcurrentHashMap.
 *
 * Step 1: reserve a place by decrementing the counter in a CAS loop (never below zero).
 * Step 2: claim a concrete seat number with putIfAbsent (only one thread can win a seat).
 * confirm and release are single atomic map operations: replace(old,new) and remove(key,value).
 */
public class AtomicSeatInventory implements SeatInventory {

    /** Records have value equality, which replace() and remove() rely on. */
    private record Owner(String userId, boolean booked) {
    }

    private final int seats;
    private final AtomicInteger available;
    private final ConcurrentMap<Integer, Owner> owners = new ConcurrentHashMap<>();

    public AtomicSeatInventory(int seats) {
        this.seats = seats;
        this.available = new AtomicInteger(seats);
    }

    @Override
    public HoldResult holdSeat(String userId) {
        while (true) {
            int current = available.get();
            if (current <= 0) {
                return HoldResult.soldOut();
            }
            if (available.compareAndSet(current, current - 1)) {
                break;      // we own one "place"; otherwise someone else was faster: retry
            }
        }
        // A free seat is guaranteed, but it may move while we scan, so keep scanning.
        Owner mine = new Owner(userId, false);
        while (true) {
            for (int seat = 1; seat <= seats; seat++) {
                if (owners.putIfAbsent(seat, mine) == null) {
                    return HoldResult.held(seat);
                }
            }
            Thread.onSpinWait();
        }
    }

    @Override
    public boolean confirm(int seatNo, String userId) {
        return owners.replace(seatNo, new Owner(userId, false), new Owner(userId, true));
    }

    @Override
    public boolean release(int seatNo, String userId) {
        if (owners.remove(seatNo, new Owner(userId, false))) {
            available.incrementAndGet();    // only after the seat is really free
            return true;
        }
        return false;
    }

    @Override
    public int availableSeats() {
        return available.get();
    }
}
