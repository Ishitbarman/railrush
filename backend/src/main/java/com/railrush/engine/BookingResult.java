package com.railrush.engine;

/** What a user task (Callable) returns through its Future. */
public record BookingResult(String userId, Status status, int seatNo) {
    public enum Status { CONFIRMED, WAITLISTED, PAYMENT_FAILED, HOLD_EXPIRED, CANCELLED }
}
