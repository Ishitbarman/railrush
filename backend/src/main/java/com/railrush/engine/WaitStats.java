package com.railrush.engine;

import java.util.concurrent.atomic.LongAccumulator;
import java.util.concurrent.atomic.LongAdder;

/**
 * CONCEPT: LongAdder / LongAccumulator - counters that stay fast when many threads
 * update them at once. Used to measure time spent waiting for a lock or in a queue.
 */
public class WaitStats {

    private final LongAdder totalNanos = new LongAdder();
    private final LongAdder samples = new LongAdder();
    private final LongAccumulator maxNanos = new LongAccumulator(Math::max, 0);

    public void record(long nanos) {
        totalNanos.add(nanos);
        samples.increment();
        maxNanos.accumulate(nanos);
    }

    public double averageMillis() {
        long n = samples.sum();
        return n == 0 ? 0 : totalNanos.sum() / (double) n / 1_000_000;
    }

    public double maxMillis() {
        return maxNanos.get() / 1_000_000.0;
    }
}
