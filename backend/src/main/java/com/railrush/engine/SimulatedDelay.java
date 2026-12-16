package com.railrush.engine;

import java.util.concurrent.TimeUnit;

/** Stands in for slow I/O (bank, SMS gateway, mail server). Divided by the speed factor. */
final class SimulatedDelay {
    private SimulatedDelay() {
    }

    static void sleep(double millis, double speed) throws InterruptedException {
        TimeUnit.NANOSECONDS.sleep((long) (millis * 1_000_000 / speed));
    }
}
