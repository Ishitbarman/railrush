package com.railrush.engine;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.atomic.LongAccumulator;
import java.util.concurrent.atomic.LongAdder;

/**
 * CONCEPT: producer-consumer with a bounded ArrayBlockingQueue.
 * User threads put() (and block when the queue is full - back-pressure);
 * payment workers take() (and block when it is empty). No manual wait/notify needed.
 */
public class PaymentQueue {

    /** "Poison pill": tells one consumer to stop, after all real work ahead of it. */
    private static final PaymentRequest STOP = new PaymentRequest("STOP", 0);

    private final BlockingQueue<PaymentRequest> queue;
    private final LongAccumulator peakSize = new LongAccumulator(Math::max, 0);
    private final LongAdder produced = new LongAdder();
    private final LongAdder consumed = new LongAdder();

    public PaymentQueue(int capacity) {
        this.queue = new ArrayBlockingQueue<>(capacity);
    }

    void put(PaymentRequest request) throws InterruptedException {
        request.markEnqueued();
        queue.put(request);
        produced.increment();
        peakSize.accumulate(queue.size());
    }

    /** Returns null when this consumer should stop. */
    PaymentRequest take() throws InterruptedException {
        PaymentRequest request = queue.take();
        if (request == STOP) {
            return null;
        }
        consumed.increment();
        return request;
    }

    void putStopSignal() throws InterruptedException {
        queue.put(STOP);
    }

    int size() {
        return queue.size();
    }

    int peakSize() {
        return (int) peakSize.get();
    }

    long produced() {
        return produced.sum();
    }

    long consumed() {
        return consumed.sum();
    }
}
