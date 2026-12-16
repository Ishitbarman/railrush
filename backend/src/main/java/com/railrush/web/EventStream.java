package com.railrush.web;

import com.railrush.engine.BookingEvent;
import com.railrush.engine.EventType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

/**
 * The events of one simulation and the browsers listening to them.
 *
 * Engine threads only append to a list (fast, never blocked by a slow browser). A timer
 * sends what is new every 100 ms. Each subscriber has its own position in the list, so
 * one that connects late still receives everything from the start.
 *
 * Throttling: if more than 20 events are due in one 100 ms tick (over 200 per second),
 * they are sent together as one SSE event named BATCH whose data is a JSON array.
 * STATS and DONE are always sent on their own.
 *
 * CONCEPT: synchronized guards the shared list; CopyOnWriteArrayList holds subscribers.
 */
class EventStream {

    private static final int BATCH_THRESHOLD = 20;

    private static final class Subscriber {
        final SseEmitter emitter;
        int next;

        Subscriber(SseEmitter emitter) {
            this.emitter = emitter;
        }
    }

    private final List<BookingEvent> history = new ArrayList<>();
    private final List<Subscriber> subscribers = new CopyOnWriteArrayList<>();
    private final ScheduledFuture<?> ticker;

    EventStream(ScheduledExecutorService scheduler) {
        ticker = scheduler.scheduleWithFixedDelay(this::flush, 100, 100, TimeUnit.MILLISECONDS);
    }

    /** Called from engine threads. */
    synchronized void publish(BookingEvent event) {
        history.add(event);
    }

    SseEmitter subscribe() {
        SseEmitter emitter = new SseEmitter(30 * 60 * 1000L);
        Subscriber subscriber = new Subscriber(emitter);
        emitter.onCompletion(() -> subscribers.remove(subscriber));
        emitter.onTimeout(() -> subscribers.remove(subscriber));
        emitter.onError(error -> subscribers.remove(subscriber));
        subscribers.add(subscriber);
        return emitter;
    }

    void close() {
        ticker.cancel(false);
        subscribers.forEach(s -> s.emitter.complete());
        subscribers.clear();
    }

    private void flush() {
        for (Subscriber subscriber : subscribers) {
            List<BookingEvent> due;
            synchronized (this) {
                due = new ArrayList<>(history.subList(subscriber.next, history.size()));
            }
            if (due.isEmpty()) {
                continue;
            }
            subscriber.next += due.size();
            try {
                send(subscriber.emitter, due);
                if (due.get(due.size() - 1).type() == EventType.DONE) {
                    subscribers.remove(subscriber);
                    subscriber.emitter.complete();
                }
            } catch (IOException | IllegalStateException e) {
                subscribers.remove(subscriber);     // browser went away
            }
        }
    }

    private void send(SseEmitter emitter, List<BookingEvent> due) throws IOException {
        boolean batch = due.size() > BATCH_THRESHOLD;
        List<BookingEvent> pending = new ArrayList<>();
        for (BookingEvent event : due) {
            boolean alone = event.type() == EventType.STATS || event.type() == EventType.DONE;
            if (batch && !alone) {
                pending.add(event);
                continue;
            }
            sendBatch(emitter, pending);
            emitter.send(SseEmitter.event().name(event.type().name()).data(event));
        }
        sendBatch(emitter, pending);
    }

    private void sendBatch(SseEmitter emitter, List<BookingEvent> pending) throws IOException {
        if (!pending.isEmpty()) {
            emitter.send(SseEmitter.event().name("BATCH").data(List.copyOf(pending)));
            pending.clear();
        }
    }
}
