package com.railrush.engine;

import java.util.List;

/** One seat as shown to the outside world. */
public record SeatView(int seatNo, Status status, List<String> owners) {
    public enum Status { FREE, HELD, BOOKED, DOUBLE_BOOKED }
}
