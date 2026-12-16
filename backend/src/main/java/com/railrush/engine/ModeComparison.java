package com.railrush.engine;

import java.util.ArrayList;
import java.util.List;

/** Runs all four modes one after another with otherwise identical settings. */
public final class ModeComparison {
    private ModeComparison() {
    }

    public static List<SimulationReport> run(SimulationConfig base) {
        List<SimulationReport> reports = new ArrayList<>();
        for (BookingMode mode : BookingMode.values()) {
            reports.add(new BookingSimulation(base.withMode(mode), event -> { }).run());
        }
        return reports;
    }
}
