package com.railrush.engine;

import java.util.concurrent.ThreadFactory;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * CONCEPT: custom ThreadFactory.
 * Gives every pool thread a readable name (user-042, payment-worker-3) so that logs,
 * events and thread dumps make sense.
 */
public class NamedThreadFactory implements ThreadFactory {

    private final String format;
    private final AtomicInteger sequence = new AtomicInteger();

    /** @param format a String.format pattern with one %d, e.g. "user-%03d" */
    public NamedThreadFactory(String format) {
        this.format = format;
    }

    @Override
    public Thread newThread(Runnable task) {
        return new Thread(task, String.format(format, sequence.incrementAndGet()));
    }
}
