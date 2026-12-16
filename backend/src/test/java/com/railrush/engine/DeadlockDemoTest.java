package com.railrush.engine;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Timeout(120)
class DeadlockDemoTest {

    @Test
    void naiveLockingDeadlocksAndIsCleanedUp() {
        DeadlockDemo.Report report = DeadlockDemo.run(DeadlockDemo.Strategy.NAIVE);

        assertTrue(report.deadlocked());
        assertEquals(List.of("clerk-1", "clerk-2"), report.stuckThreads());
        assertTrue(Thread.getAllStackTraces().keySet().stream()
                .noneMatch(t -> t.getName().startsWith("clerk-") && t.isAlive()), "clerk threads left behind");
    }

    @ParameterizedTest
    @EnumSource(value = DeadlockDemo.Strategy.class, names = {"ORDERED", "TRYLOCK"})
    void fixedStrategiesNeverDeadlock(DeadlockDemo.Strategy strategy) {
        for (int i = 0; i < 20; i++) {
            DeadlockDemo.Report report = DeadlockDemo.run(strategy);
            assertFalse(report.deadlocked(), strategy + " run " + i);
            assertEquals(2, report.timeline().stream().filter(s -> s.action().startsWith("moved")).count(),
                    "both transfers must complete");
        }
    }
}
