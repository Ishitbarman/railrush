package com.railrush.engine;

import java.util.Map;
import java.util.function.Consumer;

/** Stamps events with time and thread name. The listener must be thread-safe. */
final class EventPublisher {

    private final Consumer<BookingEvent> listener;

    EventPublisher(Consumer<BookingEvent> listener) {
        this.listener = listener;
    }

    void publish(EventType type, String userId, Integer seatNo, String message) {
        publish(type, userId, seatNo, message, null);
    }

    void publish(EventType type, String userId, Integer seatNo, String message, Map<String, Object> data) {
        listener.accept(new BookingEvent(type, System.currentTimeMillis(),
                Thread.currentThread().getName(), userId, seatNo, message, data));
    }
}
