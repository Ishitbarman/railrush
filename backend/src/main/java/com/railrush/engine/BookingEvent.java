package com.railrush.engine;

import java.util.Map;

/** An immutable message saying what just happened, safe to hand between threads. */
public record BookingEvent(
        EventType type,
        long timestamp,
        String threadName,
        String userId,
        Integer seatNo,
        String message,
        Map<String, Object> data) {
}
