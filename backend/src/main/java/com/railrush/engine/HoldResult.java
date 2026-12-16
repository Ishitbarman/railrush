package com.railrush.engine;

/** Outcome of trying to hold a seat. */
public record HoldResult(Status status, int seatNo) {

    public enum Status { HELD, SOLD_OUT, GAVE_UP }

    static HoldResult held(int seatNo) {
        return new HoldResult(Status.HELD, seatNo);
    }

    static HoldResult soldOut() {
        return new HoldResult(Status.SOLD_OUT, 0);
    }

    static HoldResult gaveUp() {
        return new HoldResult(Status.GAVE_UP, 0);
    }
}
