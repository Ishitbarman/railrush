package com.railrush.engine;

/** Status, metrics and audit of a simulation. */
public record SimulationReport(
        SimulationStatus status,
        BookingMode mode,
        Metrics metrics,
        IntegrityCheck integrity) {
}
