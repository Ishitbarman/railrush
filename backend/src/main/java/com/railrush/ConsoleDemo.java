package com.railrush;

import com.railrush.engine.BookingMode;
import com.railrush.engine.DeadlockDemo;
import com.railrush.engine.Metrics;
import com.railrush.engine.ModeComparison;
import com.railrush.engine.SimulationConfig;
import com.railrush.engine.SimulationReport;

import java.util.List;
import java.util.function.Function;

/** Console demonstration, no web server: mvn compile exec:java */
public final class ConsoleDemo {
    private ConsoleDemo() {
    }

    public static void main(String[] args) {
        SimulationConfig config = SimulationConfig.defaults(BookingMode.UNSAFE);
        System.out.printf("RailRush: %d users, %d seats, pool %d, %d payment workers, %d gateway slots, "
                        + "failure rate %.0f%%, hold %.0fs%n%n",
                config.users(), config.seats(), config.threadPoolSize(), config.paymentWorkers(),
                config.paymentSlots(), config.paymentFailureRate() * 100, config.holdSeconds());

        printTable(ModeComparison.run(config));

        for (DeadlockDemo.Strategy strategy : DeadlockDemo.Strategy.values()) {
            DeadlockDemo.Report report = DeadlockDemo.run(strategy);
            System.out.printf("%nDeadlock demo, %s: deadlocked=%s, stuck=%s, resolved by: %s%n",
                    strategy, report.deadlocked(), report.stuckThreads(), report.resolvedBy());
            long start = report.timeline().get(0).timestamp();
            report.timeline().forEach(step -> System.out.printf("  +%4d ms  %-8s %s%n",
                    step.timestamp() - start, step.threadName(), step.action()));
        }
    }

    private static void printTable(List<SimulationReport> reports) {
        row("metric", reports, r -> r.mode().name());
        System.out.println("-".repeat(26 + 16 * reports.size()));
        metric("confirmed", reports, m -> m.confirmed());
        metric("waitlisted", reports, m -> m.waitlisted());
        metric("payment failures", reports, m -> m.paymentFailures());
        metric("holds expired", reports, m -> m.holdsExpired());
        metric("overbooked", reports, m -> m.overbookedCount());
        metric("duplicate seats", reports, m -> m.duplicateSeatAssignments());
        metric("total time (ms)", reports, m -> m.totalTimeMs());
        metric("throughput (bookings/s)", reports, m -> String.format("%.1f", m.throughput()));
        metric("avg lock wait (ms)", reports, m -> String.format("%.3f", m.avgLockWaitMs()));
        metric("max lock wait (ms)", reports, m -> String.format("%.3f", m.maxLockWaitMs()));
        metric("avg queue wait (ms)", reports, m -> String.format("%.1f", m.avgQueueWaitMs()));
        metric("max queue wait (ms)", reports, m -> String.format("%.1f", m.maxQueueWaitMs()));
        metric("peak queue size", reports, m -> m.peakQueueSize());
        metric("peak active threads", reports, m -> m.peakActiveThreads());
        row("integrity check", reports, r -> r.integrity().passed() ? "PASS" : "FAIL");
    }

    private static void metric(String name, List<SimulationReport> reports, Function<Metrics, Object> value) {
        row(name, reports, r -> value.apply(r.metrics()));
    }

    private static void row(String name, List<SimulationReport> reports, Function<SimulationReport, Object> value) {
        System.out.printf("%-26s", name);
        reports.forEach(r -> System.out.printf("%16s", value.apply(r)));
        System.out.println();
    }
}
