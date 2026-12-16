package com.railrush.engine;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * CONCEPT: orderly shutdown of thread pools.
 * shutdown() stops new work, awaitTermination() waits for running work, and
 * shutdownNow() interrupts whatever is still running after the timeout.
 */
public final class ExecutorShutdown {
    private ExecutorShutdown() {
    }

    public static void shutdownAndAwait(ExecutorService pool) {
        pool.shutdown();
        try {
            if (!pool.awaitTermination(5, TimeUnit.SECONDS)) {
                pool.shutdownNow();
                pool.awaitTermination(5, TimeUnit.SECONDS);
            }
        } catch (InterruptedException e) {
            pool.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }
}
