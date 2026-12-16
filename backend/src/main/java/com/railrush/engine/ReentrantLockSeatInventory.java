package com.railrush.engine;

import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

/**
 * CONCEPT: ReentrantLock with fairness and tryLock(timeout).
 * <ul>
 *   <li>fair = true: the longest-waiting thread gets the lock next (like a real queue).</li>
 *   <li>tryLock(timeout): unlike synchronized, a user can stop waiting and give up.</li>
 *   <li>unlock() is always in a finally block.</li>
 * </ul>
 * confirm/release use lock() because a payment already taken must not be abandoned.
 */
public class ReentrantLockSeatInventory implements SeatInventory {

    private final ReentrantLock lock = new ReentrantLock(true);
    private final SeatTable table;
    private final WaitStats lockWait;
    private final long timeoutMillis;

    public ReentrantLockSeatInventory(int seats, WaitStats lockWait, long timeoutMillis) {
        this.table = new SeatTable(seats);
        this.lockWait = lockWait;
        this.timeoutMillis = timeoutMillis;
    }

    @Override
    public HoldResult holdSeat(String userId) throws InterruptedException {
        long asked = System.nanoTime();
        boolean locked = lock.tryLock(timeoutMillis, TimeUnit.MILLISECONDS);
        lockWait.record(System.nanoTime() - asked);
        if (!locked) {
            return HoldResult.gaveUp();
        }
        try {
            return table.hold(userId);
        } finally {
            lock.unlock();
        }
    }

    @Override
    public boolean confirm(int seatNo, String userId) {
        lock.lock();
        try {
            return table.confirm(seatNo, userId);
        } finally {
            lock.unlock();
        }
    }

    @Override
    public boolean release(int seatNo, String userId) {
        lock.lock();
        try {
            return table.release(seatNo, userId);
        } finally {
            lock.unlock();
        }
    }

    @Override
    public int availableSeats() {
        lock.lock();
        try {
            return table.available();
        } finally {
            lock.unlock();
        }
    }

    /** For tests: lets a test occupy the lock to demonstrate the tryLock timeout. */
    ReentrantLock lock() {
        return lock;
    }
}
