package com.railrush.engine;

/**
 * CONCEPT: synchronized (intrinsic / monitor lock), shown both as a method and as a block.
 * Both lock on {@code this}, so check-and-update is one indivisible step and changes are
 * visible to the next thread that takes the lock.
 */
public class SynchronizedSeatInventory implements SeatInventory {

    private final SeatTable table;
    private final WaitStats lockWait;

    public SynchronizedSeatInventory(int seats, WaitStats lockWait) {
        this.table = new SeatTable(seats);
        this.lockWait = lockWait;
    }

    @Override
    public HoldResult holdSeat(String userId) {
        long asked = System.nanoTime();
        synchronized (this) {                                   // synchronized block
            lockWait.record(System.nanoTime() - asked);
            return table.hold(userId);
        }
    }

    @Override
    public synchronized boolean confirm(int seatNo, String userId) {     // synchronized method
        return table.confirm(seatNo, userId);
    }

    @Override
    public synchronized boolean release(int seatNo, String userId) {
        return table.release(seatNo, userId);
    }

    @Override
    public synchronized int availableSeats() {
        return table.available();
    }
}
