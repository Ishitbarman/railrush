package com.railrush.web;

import com.railrush.engine.BookingSimulation;
import com.railrush.engine.ExecutorShutdown;
import com.railrush.engine.NamedThreadFactory;
import com.railrush.engine.SimulationConfig;
import com.railrush.engine.SimulationStatus;
import jakarta.annotation.PreDestroy;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;

/** Starts simulations in the background and remembers the most recent ones. */
@Service
public class SimulationService {

    private static final int REMEMBERED = 10;

    record Entry(BookingSimulation simulation, EventStream events) {
    }

    private final ExecutorService runners = Executors.newFixedThreadPool(4, new NamedThreadFactory("sim-runner-%d"));
    private final ScheduledExecutorService flusher =
            Executors.newScheduledThreadPool(2, new NamedThreadFactory("sse-flush-%d"));
    private final Map<String, Entry> simulations = new LinkedHashMap<>();

    synchronized String start(SimulationConfig config) {
        String id = UUID.randomUUID().toString();
        EventStream events = new EventStream(flusher);
        BookingSimulation simulation = new BookingSimulation(config, events::publish);
        simulations.put(id, new Entry(simulation, events));
        forgetOldFinishedRuns();
        runners.execute(simulation::run);
        return id;
    }

    synchronized Entry find(String id) {
        Entry entry = simulations.get(id);
        if (entry == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No simulation with id " + id);
        }
        return entry;
    }

    private void forgetOldFinishedRuns() {
        List<String> finished = new ArrayList<>();
        simulations.forEach((id, e) -> {
            if (e.simulation().status() != SimulationStatus.RUNNING) {
                finished.add(id);
            }
        });
        for (String id : finished) {
            if (simulations.size() <= REMEMBERED) {
                return;
            }
            simulations.remove(id).events().close();
        }
    }

    @PreDestroy
    synchronized void shutdown() {
        simulations.values().forEach(e -> e.simulation().cancel());
        ExecutorShutdown.shutdownAndAwait(runners);
        ExecutorShutdown.shutdownAndAwait(flusher);
    }
}
