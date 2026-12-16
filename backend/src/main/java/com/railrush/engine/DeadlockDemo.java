package com.railrush.engine;

import java.lang.management.ManagementFactory;
import java.lang.management.ThreadMXBean;
import java.util.ArrayList;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

/**
 * CONCEPT: deadlock - how it happens, how to detect it, and two ways to prevent it.
 *
 * Two clerks move a passenger's seat between coaches. Each move needs BOTH coach locks.
 * clerk-1 moves A -> B, clerk-2 moves B -> A.
 * <ul>
 *   <li>NAIVE: lock "from" then "to". clerk-1 holds A and wants B, clerk-2 holds B and
 *       wants A: a circular wait, so neither can ever continue.</li>
 *   <li>ORDERED: always lock the lower coach id first. A circle cannot form.</li>
 *   <li>TRYLOCK: if the second lock is not free in time, give up the first and retry.</li>
 * </ul>
 * lockInterruptibly() is used so the watchdog can free the stuck threads; a thread
 * blocked on "synchronized" cannot be interrupted.
 */
public class DeadlockDemo {

    public enum Strategy { NAIVE, ORDERED, TRYLOCK }

    public record Step(String threadName, String action, long timestamp) {
    }

    public record Report(boolean deadlocked, List<String> stuckThreads, List<Step> timeline, String resolvedBy) {
    }

    private record Coach(int id, String name, ReentrantLock lock) {
        Coach(int id, String name) {
            this(id, name, new ReentrantLock());
        }
    }

    private final Queue<Step> timeline = new ConcurrentLinkedQueue<>();

    public static Report run(Strategy strategy) {
        return new DeadlockDemo().execute(strategy);
    }

    private Report execute(Strategy strategy) {
        Coach a = new Coach(1, "coach A");
        Coach b = new Coach(2, "coach B");
        // Makes both clerks take their first lock before either asks for the second.
        CountDownLatch bothHoldFirst = new CountDownLatch(2);
        NamedThreadFactory factory = new NamedThreadFactory("clerk-%d");
        List<Thread> clerks = List.of(
                factory.newThread(() -> transfer(strategy, a, b, bothHoldFirst)),
                factory.newThread(() -> transfer(strategy, b, a, bothHoldFirst)));
        clerks.forEach(t -> t.setDaemon(true));
        clerks.forEach(Thread::start);

        try {
            if (strategy == Strategy.NAIVE) {
                return watchForDeadlock(clerks);
            }
            // Timed tryLock() calls can look like a cycle for a moment, so for the fixed
            // strategies "deadlocked" means: the clerks did not manage to finish.
            for (Thread clerk : clerks) {
                clerk.join(5_000);
            }
            List<String> stuck = clerks.stream().filter(Thread::isAlive).map(Thread::getName).toList();
            clerks.forEach(Thread::interrupt);
            return report(!stuck.isEmpty(), stuck, !stuck.isEmpty() ? "interrupt after timeout"
                    : strategy == Strategy.ORDERED ? "lock ordering by coach id" : "tryLock timeout and retry");
        } catch (InterruptedException e) {
            clerks.forEach(Thread::interrupt);
            Thread.currentThread().interrupt();
            return report(false, List.of(), "cancelled");
        }
    }

    private Report watchForDeadlock(List<Thread> clerks) throws InterruptedException {
        ThreadMXBean mx = ManagementFactory.getThreadMXBean();
        List<String> stuck = new ArrayList<>();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
        while (stuck.isEmpty() && System.nanoTime() < deadline) {
            Thread.sleep(20);
            long[] ids = mx.findDeadlockedThreads();     // sees ReentrantLock cycles too
            if (ids != null) {
                for (long id : ids) {
                    clerks.stream().filter(t -> t.threadId() == id).forEach(t -> stuck.add(t.getName()));
                }
            }
        }
        stuck.sort(null);
        log("watchdog", stuck.isEmpty() ? "no deadlock found" : "DEADLOCK detected: " + stuck);
        clerks.forEach(Thread::interrupt);
        for (Thread clerk : clerks) {
            clerk.join(2_000);
        }
        log("watchdog", "interrupted the clerks");
        return report(!stuck.isEmpty(), stuck, "watchdog interrupted the stuck threads (lockInterruptibly)");
    }

    private Report report(boolean deadlocked, List<String> stuck, String resolvedBy) {
        return new Report(deadlocked, stuck, List.copyOf(timeline), resolvedBy);
    }

    private void transfer(Strategy strategy, Coach from, Coach to, CountDownLatch bothHoldFirst) {
        String me = Thread.currentThread().getName();
        log(me, "wants to move a seat from " + from.name() + " to " + to.name());
        try {
            switch (strategy) {
                case NAIVE -> naive(from, to, bothHoldFirst);
                case ORDERED -> ordered(from, to);
                case TRYLOCK -> tryLock(from, to, bothHoldFirst);
            }
        } catch (InterruptedException e) {
            log(me, "interrupted, gave up and released its locks");
        }
    }

    private void naive(Coach from, Coach to, CountDownLatch bothHoldFirst) throws InterruptedException {
        lock(from);
        try {
            bothHoldFirst.countDown();
            bothHoldFirst.await();
            lock(to);
            try {
                moved(from, to);
            } finally {
                to.lock().unlock();
            }
        } finally {
            from.lock().unlock();
        }
    }

    private void ordered(Coach from, Coach to) throws InterruptedException {
        Coach first = from.id() < to.id() ? from : to;
        Coach second = first == from ? to : from;
        lock(first);
        try {
            Thread.sleep(30);       // give the other clerk every chance to interfere
            lock(second);
            try {
                moved(from, to);
            } finally {
                second.lock().unlock();
            }
        } finally {
            first.lock().unlock();
        }
    }

    private void tryLock(Coach from, Coach to, CountDownLatch bothHoldFirst) throws InterruptedException {
        String me = Thread.currentThread().getName();
        for (int attempt = 1; ; attempt++) {
            lock(from);
            try {
                bothHoldFirst.countDown();
                bothHoldFirst.await();      // only blocks on the first attempt
                log(me, "tries to lock " + to.name() + " (attempt " + attempt + ")");
                if (to.lock().tryLock(30, TimeUnit.MILLISECONDS)) {
                    try {
                        moved(from, to);
                        return;
                    } finally {
                        to.lock().unlock();
                    }
                }
                log(me, "timed out, releases " + from.name() + " and backs off");
            } finally {
                from.lock().unlock();
            }
            // random back-off stops both clerks retrying in step forever (livelock)
            Thread.sleep(ThreadLocalRandom.current().nextInt(5, 60));
        }
    }

    private void lock(Coach coach) throws InterruptedException {
        String me = Thread.currentThread().getName();
        log(me, "requests " + coach.name());
        coach.lock().lockInterruptibly();
        log(me, "locked " + coach.name());
    }

    private void moved(Coach from, Coach to) {
        log(Thread.currentThread().getName(), "moved the seat from " + from.name() + " to " + to.name());
    }

    private void log(String thread, String action) {
        timeline.add(new Step(thread, action, System.currentTimeMillis()));
    }
}
