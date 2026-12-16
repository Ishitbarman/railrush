package com.railrush.engine;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

@Timeout(60)
class PaymentPipelineTest {

    /** 20 producers and 4 consumers through a queue of only 5: nothing lost, nothing twice. */
    @Test
    void producerConsumerHandlesEveryRequest() throws Exception {
        PaymentQueue queue = new PaymentQueue(5);
        Set<String> handled = ConcurrentHashMap.newKeySet();
        ExecutorService consumers = Executors.newFixedThreadPool(4);
        ExecutorService producers = Executors.newFixedThreadPool(20);
        for (int i = 0; i < 4; i++) {
            consumers.submit(() -> {
                PaymentRequest request;
                while ((request = queue.take()) != null) {
                    assertTrue(handled.add(request.userId()), "handled twice");
                }
                return null;
            });
        }
        List<Runnable> puts = new ArrayList<>();
        for (int i = 0; i < 2000; i++) {
            PaymentRequest request = new PaymentRequest("U" + i, 1);
            puts.add(() -> {
                try {
                    queue.put(request);
                } catch (InterruptedException e) {
                    throw new IllegalStateException(e);
                }
            });
        }
        puts.forEach(producers::execute);
        producers.shutdown();
        assertTrue(producers.awaitTermination(30, TimeUnit.SECONDS));
        for (int i = 0; i < 4; i++) {
            queue.putStopSignal();
        }
        consumers.shutdown();
        assertTrue(consumers.awaitTermination(30, TimeUnit.SECONDS));

        assertEquals(2000, handled.size());
        assertEquals(2000, queue.produced());
        assertEquals(2000, queue.consumed());
        assertTrue(queue.peakSize() <= 5);
    }
}
