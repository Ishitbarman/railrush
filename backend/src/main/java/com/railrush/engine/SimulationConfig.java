package com.railrush.engine;

/**
 * Immutable settings for one simulation. Immutability is itself a concurrency tool:
 * every thread can read these values without any synchronization.
 *
 * @param speed time multiplier: all simulated delays (including the hold timeout) are divided by it
 */
public record SimulationConfig(
        BookingMode mode,
        int seats,
        int users,
        int threadPoolSize,
        int paymentWorkers,
        int paymentSlots,
        int queueCapacity,
        double paymentFailureRate,
        double holdSeconds,
        double speed) {

    public SimulationConfig {
        require(mode != null, "mode is required");
        require(seats >= 1 && seats <= 1000, "seats must be between 1 and 1000");
        require(users >= 1 && users <= 5000, "users must be between 1 and 5000");
        require(threadPoolSize >= 1 && threadPoolSize <= 200, "threadPoolSize must be between 1 and 200");
        require(paymentWorkers >= 1 && paymentWorkers <= 200, "paymentWorkers must be between 1 and 200");
        require(paymentSlots >= 1 && paymentSlots <= 200, "paymentSlots must be between 1 and 200");
        require(queueCapacity >= 1 && queueCapacity <= 10_000, "queueCapacity must be between 1 and 10000");
        require(paymentFailureRate >= 0 && paymentFailureRate <= 1, "paymentFailureRate must be between 0 and 1");
        require(holdSeconds > 0 && holdSeconds <= 60, "holdSeconds must be greater than 0 and at most 60");
        require(speed >= 0.1 && speed <= 1000, "speed must be between 0.1 and 1000");
    }

    private static void require(boolean condition, String message) {
        if (!condition) {
            throw new IllegalArgumentException(message);
        }
    }

    /** The default scenario: 100 seats, 500 users. */
    public static SimulationConfig defaults(BookingMode mode) {
        return new SimulationConfig(mode, 100, 500, 50, 4, 5, 50, 0.1, 3, 1.0);
    }

    public SimulationConfig withMode(BookingMode newMode) {
        return new SimulationConfig(newMode, seats, users, threadPoolSize, paymentWorkers,
                paymentSlots, queueCapacity, paymentFailureRate, holdSeconds, speed);
    }
}
