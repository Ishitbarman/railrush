package com.railrush.engine;

/**
 * Plain, NOT thread-safe seat bookkeeping. The two lock-based inventories wrap it,
 * so the only difference between them is the locking.
 */
final class SeatTable {

    private final String[] owner;
    private final boolean[] booked;
    private int available;

    SeatTable(int seats) {
        owner = new String[seats + 1];
        booked = new boolean[seats + 1];
        available = seats;
    }

    HoldResult hold(String userId) {
        if (available == 0) {
            return HoldResult.soldOut();
        }
        for (int seat = 1; seat < owner.length; seat++) {
            if (owner[seat] == null) {
                owner[seat] = userId;
                available--;
                return HoldResult.held(seat);
            }
        }
        throw new IllegalStateException("counter says free but no free seat");
    }

    boolean confirm(int seat, String userId) {
        if (booked[seat] || !userId.equals(owner[seat])) {
            return false;
        }
        booked[seat] = true;
        return true;
    }

    boolean release(int seat, String userId) {
        if (booked[seat] || !userId.equals(owner[seat])) {
            return false;
        }
        owner[seat] = null;
        available++;
        return true;
    }

    int available() {
        return available;
    }
}
