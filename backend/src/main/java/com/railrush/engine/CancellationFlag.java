package com.railrush.engine;

/**
 * CONCEPT: volatile.
 * One thread (the REST request) writes this flag while many others read it. volatile
 * guarantees that readers see the new value instead of a cached copy.
 * It is enough here because the only write is a plain "set to true" (no read-modify-write).
 */
public class CancellationFlag {

    private volatile boolean cancelled;

    public void cancel() {
        cancelled = true;
    }

    public boolean isCancelled() {
        return cancelled;
    }
}
