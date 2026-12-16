package com.railrush.web;

import com.railrush.engine.BookingMode;
import com.railrush.engine.DeadlockDemo;
import com.railrush.engine.ModeComparison;
import com.railrush.engine.SeatView;
import com.railrush.engine.SimulationConfig;
import com.railrush.engine.SimulationReport;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class ApiController {

    record ModeInfo(BookingMode mode, String description) {
    }

    record DeadlockRequest(DeadlockDemo.Strategy strategy) {
    }

    record Comparison(List<SimulationReport> results) {
    }

    private final SimulationService service;

    public ApiController(SimulationService service) {
        this.service = service;
    }

    @GetMapping("/modes")
    List<ModeInfo> modes() {
        return Arrays.stream(BookingMode.values()).map(m -> new ModeInfo(m, m.description())).toList();
    }

    @PostMapping("/simulations")
    Map<String, String> start(@RequestBody SimulationRequest request) {
        return Map.of("simulationId", service.start(request.toConfig(request.mode())));
    }

    @GetMapping("/simulations/{id}")
    SimulationReport status(@PathVariable String id) {
        return service.find(id).simulation().report();
    }

    @GetMapping(value = "/simulations/{id}/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    SseEmitter events(@PathVariable String id) {
        return service.find(id).events().subscribe();
    }

    @GetMapping("/simulations/{id}/seats")
    List<SeatView> seats(@PathVariable String id) {
        return service.find(id).simulation().seats();
    }

    @PostMapping("/simulations/{id}/cancel")
    Map<String, String> cancel(@PathVariable String id) {
        service.find(id).simulation().cancel();
        return Map.of("simulationId", id, "message", "cancel requested");
    }

    /** Runs synchronously: the response arrives after all four modes have finished. */
    @PostMapping("/compare")
    Comparison compare(@RequestBody SimulationRequest request) {
        SimulationConfig config = request.toConfig(BookingMode.UNSAFE);
        return new Comparison(ModeComparison.run(config));
    }

    @PostMapping("/deadlock")
    DeadlockDemo.Report deadlock(@RequestBody DeadlockRequest request) {
        if (request.strategy() == null) {
            throw new IllegalArgumentException("strategy is required: NAIVE, ORDERED or TRYLOCK");
        }
        return DeadlockDemo.run(request.strategy());
    }
}
