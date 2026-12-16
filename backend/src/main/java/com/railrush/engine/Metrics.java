package com.railrush.engine;

/** Measurements of one simulation. throughput = confirmed bookings per second. */
public record Metrics(
        int seats,
        int users,
        int confirmed,
        int waitlisted,
        long paymentFailures,
        long holdsExpired,
        int overbookedCount,
        int duplicateSeatAssignments,
        long gaveUp,
        long totalTimeMs,
        double throughput,
        double avgLockWaitMs,
        double maxLockWaitMs,
        double avgQueueWaitMs,
        double maxQueueWaitMs,
        int peakQueueSize,
        int peakActiveThreads,
        long paymentRequests,
        long paymentRequestsConsumed,
        long notificationsSent) {
}
