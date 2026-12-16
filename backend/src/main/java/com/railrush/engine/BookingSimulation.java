package com.railrush.engine;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

/**
 * CONCEPT: ExecutorService fixed thread pools, Callable + Future, cancellation and
 * clean shutdown. This is the coordinator of one "10:00 AM" rush.
 *
 * Threads involved:
 *   user-NNN            pool of threadPoolSize, runs UserBookingTask
 *   payment-worker-N    pool of paymentWorkers, runs PaymentWorker
 *   hold-expiry-1       releases timed-out holds
 *   notify-N            CompletableFuture chain
 *   stats-1             publishes live counters every 250 ms
 *
 * run() blocks until finished; call it once. cancel() may be called from any thread.
 */
public class BookingSimulation {

    private final BookingContext ctx;
    private volatile SimulationStatus status = SimulationStatus.RUNNING;
    private volatile Metrics finalMetrics;
    private volatile long startedAt;
    private volatile NotificationService notifications;

    public BookingSimulation(SimulationConfig config, Consumer<BookingEvent> listener) {
        this.ctx = new BookingContext(config, listener);
    }

    public SimulationReport run() {
        SimulationConfig config = ctx.config;
        ExecutorService userPool = Executors.newFixedThreadPool(
                config.threadPoolSize(), new NamedThreadFactory("user-%03d"));
        ExecutorService paymentPool = Executors.newFixedThreadPool(
                config.paymentWorkers(), new NamedThreadFactory("payment-worker-%d"));
        ScheduledExecutorService statsTimer =
                Executors.newSingleThreadScheduledExecutor(new NamedThreadFactory("stats-%d"));
        List<Future<BookingResult>> futures = new ArrayList<>(config.users());

        try (HoldExpiryService expiry = new HoldExpiryService(ctx);
             NotificationService notify = new NotificationService(ctx.events, config.speed())) {
            notifications = notify;
            for (int i = 0; i < config.paymentWorkers(); i++) {
                paymentPool.execute(new PaymentWorker(ctx));
            }

            StartGate gate = new StartGate(config.threadPoolSize(), config.users());
            for (int i = 1; i <= config.users(); i++) {
                String userId = String.format("U%03d", i);
                futures.add(userPool.submit(new UserBookingTask(userId, ctx, gate, expiry, notify)));
            }
            gate.awaitCrowd();
            statsTimer.scheduleAtFixedRate(this::publishStats, 250, 250, TimeUnit.MILLISECONDS);
            startedAt = System.nanoTime();
            gate.open();                                    // 10:00 AM

            while (!gate.awaitAllFinished(50, TimeUnit.MILLISECONDS)) {
                if (ctx.cancellation.isCancelled()) {
                    break;
                }
            }
            long elapsedNanos = System.nanoTime() - startedAt;

            if (ctx.cancellation.isCancelled()) {
                userPool.shutdownNow();                     // interrupts blocked users
                futures.forEach(f -> f.cancel(true));
                paymentPool.shutdownNow();
            } else {
                for (int i = 0; i < config.paymentWorkers(); i++) {
                    ctx.queue.putStopSignal();              // workers drain the queue, then exit
                }
            }
            ExecutorShutdown.shutdownAndAwait(userPool);
            ExecutorShutdown.shutdownAndAwait(paymentPool);
            if (!ctx.cancellation.isCancelled()) {
                notify.awaitAll();
            }
            finalMetrics = buildMetrics(collect(futures), elapsedNanos);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            ctx.cancellation.cancel();
        } finally {
            userPool.shutdownNow();
            paymentPool.shutdownNow();
            ExecutorShutdown.shutdownAndAwait(statsTimer);
            if (finalMetrics == null) {
                ctx.cancellation.cancel();      // something went wrong: do not report DONE
                finalMetrics = buildMetrics(List.of(), Math.max(0, System.nanoTime() - startedAt));
            }
            status = ctx.cancellation.isCancelled() ? SimulationStatus.CANCELLED : SimulationStatus.DONE;
            publishStats();
            ctx.events.publish(EventType.DONE, null, null, "simulation " + status);
        }
        return report();
    }

    /** Reads every Future; this is how results travel back from the pool threads. */
    private List<BookingResult> collect(List<Future<BookingResult>> futures) throws InterruptedException {
        List<BookingResult> results = new ArrayList<>(futures.size());
        for (Future<BookingResult> future : futures) {
            try {
                results.add(future.get());
            } catch (CancellationException e) {
                // cancelled before it could produce a result
            } catch (ExecutionException e) {
                throw new IllegalStateException("user task failed", e.getCause());
            }
        }
        return results;
    }

    public void cancel() {
        if (status == SimulationStatus.RUNNING) {
            ctx.cancellation.cancel();
        }
    }

    public SimulationStatus status() {
        return status;
    }

    public SimulationConfig config() {
        return ctx.config;
    }

    public List<SeatView> seats() {
        return ctx.view.snapshot();
    }

    /** Live while running, final afterwards. */
    public SimulationReport report() {
        SimulationStatus now = status;
        Metrics metrics = finalMetrics;
        if (metrics == null) {
            long since = startedAt == 0 ? 0 : System.nanoTime() - startedAt;
            metrics = buildMetrics(List.of(), since);
        }
        return new SimulationReport(now, ctx.config.mode(), metrics,
                IntegrityCheck.of(ctx.ledger, ctx.config.seats()));
    }

    private void publishStats() {
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("activeThreads", ctx.activeThreads());
        data.put("queueSize", ctx.queue.size());
        data.put("availableSeats", ctx.view.availableSeats());
        data.put("confirmed", ctx.confirmed.get());
        data.put("waitlisted", ctx.waitlist.size());
        data.put("semaphoreAvailable", ctx.gateway.availableSlots());
        ctx.events.publish(EventType.STATS, null, null, "live counters", data);
    }

    private Metrics buildMetrics(List<BookingResult> results, long elapsedNanos) {
        SimulationConfig config = ctx.config;
        int confirmed = ctx.confirmed.get();
        int waitlisted = results.isEmpty()
                ? ctx.waitlist.size()
                : (int) results.stream().filter(r -> r.status() == BookingResult.Status.WAITLISTED).count();
        IntegrityCheck check = IntegrityCheck.of(ctx.ledger, config.seats());
        double seconds = elapsedNanos / 1e9;
        NotificationService notify = notifications;
        return new Metrics(config.seats(), config.users(), confirmed, waitlisted,
                ctx.paymentFailures.sum(), ctx.holdsExpired.sum(),
                check.overbookedCount(), check.duplicateSeatAssignments(), ctx.gaveUp.sum(),
                elapsedNanos / 1_000_000, seconds > 0 ? confirmed / seconds : 0,
                ctx.lockWait.averageMillis(), ctx.lockWait.maxMillis(),
                ctx.queueWait.averageMillis(), ctx.queueWait.maxMillis(),
                ctx.queue.peakSize(), ctx.peakActiveThreads(),
                ctx.queue.produced(), ctx.queue.consumed(),
                notify == null ? 0 : notify.sent());
    }
}
