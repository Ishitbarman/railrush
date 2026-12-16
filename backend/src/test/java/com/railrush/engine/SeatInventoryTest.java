package com.railrush.engine;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import java.util.concurrent.CompletableFuture;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Timeout(30)
class SeatInventoryTest {

    @Test
    void userGivesUpWhenTheLockIsNotFreeInTime() throws Exception {
        ReentrantLockSeatInventory inventory = new ReentrantLockSeatInventory(10, new WaitStats(), 50);
        inventory.lock().lock();        // the test thread hogs the lock
        try {
            HoldResult result = CompletableFuture.supplyAsync(() -> {
                try {
                    return inventory.holdSeat("late-user");
                } catch (InterruptedException e) {
                    throw new IllegalStateException(e);
                }
            }).get();
            assertEquals(HoldResult.Status.GAVE_UP, result.status());
        } finally {
            inventory.lock().unlock();
        }
        assertEquals(10, inventory.availableSeats());
    }

    @Test
    void onlyTheHolderCanConfirmOrRelease() throws Exception {
        for (BookingMode mode : BookingMode.values()) {
            if (mode == BookingMode.UNSAFE) {
                continue;
            }
            SeatInventory inventory = SeatInventory.create(mode, 1, 1, new WaitStats());
            int seat = inventory.holdSeat("a").seatNo();
            assertEquals(HoldResult.Status.SOLD_OUT, inventory.holdSeat("b").status(), mode.name());
            assertFalse(inventory.release(seat, "b"), mode.name());
            assertFalse(inventory.confirm(seat, "b"), mode.name());
            assertTrue(inventory.confirm(seat, "a"), mode.name());
            assertFalse(inventory.release(seat, "a"), "a booked seat cannot be released: " + mode);
            assertEquals(0, inventory.availableSeats(), mode.name());
        }
    }
}
