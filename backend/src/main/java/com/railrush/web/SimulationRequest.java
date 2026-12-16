package com.railrush.web;

import com.railrush.engine.BookingMode;
import com.railrush.engine.SimulationConfig;

/** JSON body of POST /api/simulations and /api/compare. Missing fields take the defaults. */
public record SimulationRequest(
        BookingMode mode,
        Integer seats,
        Integer users,
        Integer threadPoolSize,
        Integer paymentWorkers,
        Integer paymentSlots,
        Integer queueCapacity,
        Double paymentFailureRate,
        Double holdSeconds,
        Double speed) {

    /** Range checks happen in the SimulationConfig constructor (IllegalArgumentException -> 400). */
    SimulationConfig toConfig(BookingMode useMode) {
        SimulationConfig d = SimulationConfig.defaults(BookingMode.UNSAFE);
        return new SimulationConfig(useMode,
                or(seats, d.seats()),
                or(users, d.users()),
                or(threadPoolSize, d.threadPoolSize()),
                or(paymentWorkers, d.paymentWorkers()),
                or(paymentSlots, d.paymentSlots()),
                or(queueCapacity, d.queueCapacity()),
                or(paymentFailureRate, d.paymentFailureRate()),
                or(holdSeconds, d.holdSeconds()),
                or(speed, d.speed()));
    }

    private static <T> T or(T value, T fallback) {
        return value != null ? value : fallback;
    }
}
