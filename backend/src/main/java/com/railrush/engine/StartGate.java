package com.railrush.engine;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * CONCEPT: CountDownLatch.
 * <ul>
 *   <li>startGate (count 1): user threads block on it, then are all released at "10:00 AM".</li>
 *   <li>finished (count = users): the coordinator waits until every user task is done.</li>
 *   <li>ready: lets the coordinator wait for the pool threads to line up at the gate.</li>
 * </ul>
 * Note: with a pool of P threads, P tasks are waiting at the gate when it opens;
 * the remaining tasks are in the executor's queue and follow as threads become free.
 */
public class StartGate {

    private final CountDownLatch startGate = new CountDownLatch(1);
    private final CountDownLatch ready;
    private final CountDownLatch finished;

    public StartGate(int threads, int users) {
        this.ready = new CountDownLatch(Math.min(threads, users));
        this.finished = new CountDownLatch(users);
    }

    /** Called by a user thread: "I am ready", then wait for 10:00 AM. */
    public void awaitTenAm() throws InterruptedException {
        ready.countDown();
        startGate.await();
    }

    public void awaitCrowd() throws InterruptedException {
        ready.await(5, TimeUnit.SECONDS);
    }

    public void open() {
        startGate.countDown();
    }

    public void userFinished() {
        finished.countDown();
    }

    public boolean awaitAllFinished(long timeout, TimeUnit unit) throws InterruptedException {
        return finished.await(timeout, unit);
    }
}
