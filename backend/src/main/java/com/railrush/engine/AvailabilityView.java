package com.railrush.engine;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.locks.ReentrantReadWriteLock;

/**
 * CONCEPT: ReentrantReadWriteLock (many readers, few writers).
 *
 * The train's public availability chart. Any number of readers (REST calls, the live
 * stats thread) can look at it together; a writer gets exclusive access.
 *
 * It is an independent observer, not part of the inventory: it remembers EVERY user who
 * was told a seat is theirs, so in UNSAFE mode double bookings become visible.
 */
public class AvailabilityView {

    private final ReentrantReadWriteLock lock = new ReentrantReadWriteLock();
    /** per seat: userId -> booked? */
    private final List<Map<String, Boolean>> seats = new ArrayList<>();

    public AvailabilityView(int seatCount) {
        for (int i = 0; i < seatCount; i++) {
            seats.add(new LinkedHashMap<>());
        }
    }

    public void held(int seatNo, String userId) {
        write(() -> seats.get(seatNo - 1).put(userId, false));
    }

    public void booked(int seatNo, String userId) {
        write(() -> seats.get(seatNo - 1).put(userId, true));
    }

    public void released(int seatNo, String userId) {
        write(() -> seats.get(seatNo - 1).remove(userId));
    }

    public int availableSeats() {
        lock.readLock().lock();
        try {
            return (int) seats.stream().filter(Map::isEmpty).count();
        } finally {
            lock.readLock().unlock();
        }
    }

    public List<SeatView> snapshot() {
        lock.readLock().lock();
        try {
            List<SeatView> result = new ArrayList<>(seats.size());
            for (int i = 0; i < seats.size(); i++) {
                Map<String, Boolean> owners = seats.get(i);
                SeatView.Status status = owners.isEmpty() ? SeatView.Status.FREE
                        : owners.size() > 1 ? SeatView.Status.DOUBLE_BOOKED
                        : owners.containsValue(true) ? SeatView.Status.BOOKED
                        : SeatView.Status.HELD;
                result.add(new SeatView(i + 1, status, List.copyOf(owners.keySet())));
            }
            return result;
        } finally {
            lock.readLock().unlock();
        }
    }

    private void write(Runnable change) {
        lock.writeLock().lock();
        try {
            change.run();
        } finally {
            lock.writeLock().unlock();
        }
    }
}
