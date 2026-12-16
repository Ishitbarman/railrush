package com.railrush.engine;

import java.util.Collection;
import java.util.HashSet;
import java.util.Set;

/** Final audit of the ledger: no seat sold twice, and no more tickets than seats. */
public record IntegrityCheck(
        boolean passed,
        boolean noSeatAssignedTwice,
        boolean confirmedWithinCapacity,
        int duplicateSeatAssignments,
        int overbookedCount) {

    static IntegrityCheck of(Collection<Confirmation> ledger, int seats) {
        Set<Integer> sold = new HashSet<>();
        int total = 0;
        int duplicates = 0;
        for (Confirmation c : ledger) {
            total++;
            if (!sold.add(c.seatNo())) {
                duplicates++;
            }
        }
        int overbooked = Math.max(0, total - seats);
        return new IntegrityCheck(duplicates == 0 && overbooked == 0,
                duplicates == 0, overbooked == 0, duplicates, overbooked);
    }
}
