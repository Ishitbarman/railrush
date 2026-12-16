# RailRush

A Tatkal train ticket booking engine that demonstrates Java multithreading.
500 users try to book 100 seats at the same instant, using one of four concurrency strategies.
All state is in memory. No database, external services or API keys.

## Run

Needs JDK 21 and Maven 3.9+ (check with `mvn -version`; it must report Java 21).
Maven uses `JAVA_HOME`, not the `java` on PATH, so if it reports Java 8, point `JAVA_HOME` at a JDK 21.

```
mvn spring-boot:run          # REST API on http://localhost:8080
mvn test                     # JUnit 5 tests (takes a minute or two)
mvn compile exec:java        # console demo: all 4 modes + deadlock demo, no web server
```

## Layout

- `com.railrush.engine` - the whole booking engine in plain Java, no Spring imports
- `com.railrush.web` - thin Spring Boot layer (REST + Server-Sent Events)
- `com.railrush.ConsoleDemo` - console runner

## How one booking works

```
startGate opens -> UserBookingTask (user-NNN) -> SeatInventory.holdSeat
   no seat  -> WAITLISTED
   seat     -> PaymentQueue.put -> PaymentWorker (payment-worker-N) -> PaymentGateway (Semaphore)
                                     success -> CONFIRMED -> PNR -> SMS -> email
                                     failure -> seat released
              (HoldExpiryService releases the seat if payment is not settled in time)
```

Event field `threadName` is the pool thread (`user-001`..`user-050`); `userId` is the person (`U001`..`U500`).

## Java concept -> class

| Concept | Class |
|---|---|
| Race condition (deliberately broken) | `UnsafeSeatInventory` |
| `synchronized` method and block | `SynchronizedSeatInventory` |
| `ReentrantLock` (fair), `tryLock(timeout)` | `ReentrantLockSeatInventory` |
| `AtomicInteger` CAS loop, `ConcurrentHashMap` | `AtomicSeatInventory` |
| `ReentrantReadWriteLock` | `AvailabilityView` |
| `ExecutorService` fixed pool, `Future` | `BookingSimulation` |
| `Callable` | `UserBookingTask` |
| `CountDownLatch` (start gate, finish latch) | `StartGate` |
| Producer-consumer, `ArrayBlockingQueue` | `PaymentQueue` (producer: `UserBookingTask`, consumer: `PaymentWorker`) |
| `Semaphore` | `PaymentGateway` |
| `ScheduledExecutorService` | `HoldExpiryService` |
| `CompletableFuture` chain | `NotificationService` |
| `AtomicBoolean` (settle a race once) | `PaymentRequest` |
| `LongAdder`, `LongAccumulator` | `WaitStats` |
| `volatile` | `CancellationFlag` |
| `shutdown()` / `awaitTermination()` | `ExecutorShutdown` |
| Custom `ThreadFactory` | `NamedThreadFactory` |
| Deadlock, lock ordering, `ThreadMXBean` | `DeadlockDemo` |

## API

| Method | Path | Description |
|---|---|---|
| GET | `/api/modes` | The four modes with descriptions |
| POST | `/api/simulations` | Start a simulation, returns `{"simulationId": "..."}` |
| GET | `/api/simulations/{id}` | `status` (RUNNING, DONE, CANCELLED), `metrics`, `integrity` |
| GET | `/api/simulations/{id}/events` | SSE stream |
| GET | `/api/simulations/{id}/seats` | Seats: FREE, HELD, BOOKED, DOUBLE_BOOKED with owners |
| POST | `/api/simulations/{id}/cancel` | Cancel a running simulation |
| POST | `/api/compare` | Run all 4 modes with the same settings (answers when all are done) |
| POST | `/api/deadlock` | Body `{"strategy": "NAIVE" \| "ORDERED" \| "TRYLOCK"}` |

Request body (only `mode` is required for `/api/simulations`; the values shown are the defaults):

```json
{"mode":"UNSAFE","seats":100,"users":500,"threadPoolSize":50,"paymentWorkers":4,
 "paymentSlots":5,"queueCapacity":50,"paymentFailureRate":0.1,"holdSeconds":3,"speed":1.0}
```

Limits: users 1-5000, seats 1-1000, threadPoolSize 1-200, paymentWorkers 1-200, paymentSlots 1-200,
queueCapacity 1-10000, failure rate 0-1, holdSeconds up to 60, speed 0.1-1000.
Invalid input gives 400 with `{"message": "..."}`. `speed` divides every simulated delay, including the hold time.

SSE event names are the event types (`USER_STARTED` ... `DONE`). When more than 200 events per second
are due, they arrive as an event named `BATCH` containing a JSON array; `STATS` and `DONE` are always
sent individually. A client that connects late receives the whole history first. Close the
`EventSource` on `DONE`, otherwise the browser reconnects and replays it.

## Things to know when demonstrating

- A released seat (failed payment or expired hold) is **not** offered to the waitlist. If everyone has
  already been waitlisted it stays free, so safe modes can confirm fewer than 100.
- With the default 3 s, holds rarely expire. Use `"holdSeconds": 1.5` to see some expiries.
  A request waits up to about 1.5 s in the payment queue, so at 1 s most holds expire.
- Demonstrate overbooking with the default `holdSeconds`. With many expiries, UNSAFE may show
  duplicate seats but no overbooked count.
- With the defaults (4 workers, 5 slots) the semaphore never blocks. Use `"paymentWorkers": 10` to see it at work.
- Only `threadPoolSize` users can be at the start gate at once; the rest wait in the executor's queue.
- UNSAFE and ATOMIC take no locks, so their lock wait is 0.
- A booking's user thread waits for its payment result, so "peak active threads" includes blocked threads.
- The last 10 simulations are kept; at most 4 run at the same time (others wait their turn).
