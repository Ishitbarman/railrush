# RailRush

**A Tatkal train ticket booking engine that shows Java multithreading at work.**

At 10:00 AM, 500 users try to book 100 seats at the same instant. RailRush runs that rush with four
different concurrency strategies, so you can watch one of them sell seats that don't exist and three
of them get it right.

Java 21 · Spring Boot 3 · JUnit 5 · React · Vite · Tailwind CSS

![Live simulation in UNSAFE mode, showing overbooked and double-booked seats](docs/screenshots/unsafe-overbooked.png)

## Contents

- [What it demonstrates](#what-it-demonstrates)
- [Quick start](#quick-start)
- [How a booking works](#how-a-booking-works)
- [The four modes](#the-four-modes)
- [Deadlock demo](#deadlock-demo)
- [Java concepts and where to find them](#java-concepts-and-where-to-find-them)
- [REST API](#rest-api)
- [Tests](#tests)
- [Project structure](#project-structure)
- [Things to know when demonstrating](#things-to-know-when-demonstrating)

## What it demonstrates

- A **race condition** that reliably overbooks a train, and three ways to fix it
- **Thread pools**, `Callable`, `Future` and `CompletableFuture`
- A **producer-consumer** payment pipeline with a bounded queue
- **Coordination tools**: `CountDownLatch`, `Semaphore`, `ReentrantReadWriteLock`
- A **deadlock**, how to detect it, and two ways to prevent it

All state is kept in memory. There is no database, external service or API key.
Payments, SMS and email are simulated with delays.

## Quick start

### Requirements

| Tool | Version |
|---|---|
| JDK | 21 |
| Maven | 3.9 or later |
| Node.js | 20.19+ or 22.12+ (frontend only) |

`mvn -version` must report Java 21. Maven uses `JAVA_HOME`, so set that to your JDK 21 if it reports
an older version.

### 1. Get the code

```bash
git clone https://github.com/Ishitbarman/railrush.git
cd railrush
```

### 2. Start the backend (port 8080)

```bash
cd backend
mvn spring-boot:run
```

It is ready when the log says `Started RailRushApplication`.

### 3. Start the frontend (port 5173)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The backend accepts browser requests from this address only.

### No browser? Run the console demo

```bash
cd backend
mvn compile exec:java
```

This runs all four modes and the deadlock demo and prints a comparison table.

## How a booking works

```mermaid
flowchart TD
    G["Start gate opens at 10:00 AM<br/>(CountDownLatch)"] --> H{"Hold a seat<br/>(SeatInventory)"}
    H -- "no seat" --> W["WAITLISTED"]
    H -- "seat held" --> Q["Payment queue<br/>(ArrayBlockingQueue)"]
    Q --> P["Payment worker + gateway<br/>(Semaphore)"]
    P -- "success" --> C["CONFIRMED"]
    C --> N["PNR, then SMS, then email<br/>(CompletableFuture)"]
    P -- "failure" --> R["Seat released"]
    Q -. "hold expires<br/>(ScheduledExecutorService)" .-> R
```

Each user is a task on a fixed thread pool. Payment workers run in a separate pool and take requests
from the queue. If payment isn't settled before the hold expires, the seat is freed automatically;
the expiry timer and the payment worker can never both act on the same booking.

## The four modes

All four run the same scenario behind one interface, `SeatInventory`.

| Mode | How it protects the seats | Result |
|---|---|---|
| `UNSAFE` | Not at all: a plain `int` and `HashMap`, with a short sleep between check and update | Overbooks and assigns seats twice |
| `SYNCHRONIZED` | Intrinsic monitor lock | Safe |
| `REENTRANT_LOCK` | Fair `ReentrantLock` with `tryLock(timeout)`, so a user can give up | Safe |
| `ATOMIC` | `AtomicInteger` compare-and-set loop and `ConcurrentHashMap` | Safe |

`UNSAFE` is broken on purpose.

### Sample results

One run of the console demo with the default settings. Your numbers will differ from run to run.

| Metric | UNSAFE | SYNCHRONIZED | REENTRANT_LOCK | ATOMIC |
|---|---|---|---|---|
| Confirmed (of 100 seats) | 160 | 94 | 94 | 95 |
| Overbooked | 60 | 0 | 0 | 0 |
| Duplicate seats | 69 | 0 | 0 | 0 |
| Total time (ms) | 5637 | 3531 | 3089 | 3253 |
| Integrity check | FAIL | PASS | PASS | PASS |

Time here is dominated by the simulated payments, so these figures don't show that one safe strategy
is faster than another. `UNSAFE` takes longer because it sells more tickets, which all need payment.

![Compare Modes page](docs/screenshots/compare-modes.png)

## Deadlock demo

Two clerks move a seat between two coaches. Each move needs both coach locks, and the clerks move in
opposite directions.

| Strategy | What happens |
|---|---|
| `NAIVE` | Each clerk locks one coach and waits for the other: deadlock. It is detected with `ThreadMXBean.findDeadlockedThreads()`, then both threads are interrupted |
| `ORDERED` | Both clerks lock the lower coach id first, so a circular wait can't form |
| `TRYLOCK` | A clerk that can't get the second lock in time releases the first and retries after a random pause |

![Deadlock Lab page](docs/screenshots/deadlock-lab.png)

## Java concepts and where to find them

Classes are in [`backend/src/main/java/com/railrush/engine`](backend/src/main/java/com/railrush/engine).
Each concept class has a header comment explaining it.

| Concept | Class |
|---|---|
| Race condition | `UnsafeSeatInventory` |
| `synchronized` method and block | `SynchronizedSeatInventory` |
| `ReentrantLock` (fair), `tryLock(timeout)` | `ReentrantLockSeatInventory` |
| `AtomicInteger` CAS loop, `ConcurrentHashMap` | `AtomicSeatInventory` |
| `ReentrantReadWriteLock` | `AvailabilityView` |
| `ExecutorService` fixed pool, `Future` | `BookingSimulation` |
| `Callable` | `UserBookingTask` |
| `CountDownLatch` | `StartGate` |
| Producer-consumer, `ArrayBlockingQueue` | `PaymentQueue`, `UserBookingTask`, `PaymentWorker` |
| `Semaphore` | `PaymentGateway` |
| `ScheduledExecutorService` | `HoldExpiryService` |
| `CompletableFuture` chain | `NotificationService` |
| `AtomicBoolean` | `PaymentRequest` |
| `LongAdder`, `LongAccumulator` | `WaitStats` |
| `volatile` | `CancellationFlag` |
| `shutdown()`, `awaitTermination()` | `ExecutorShutdown` |
| Custom `ThreadFactory` | `NamedThreadFactory` |
| Deadlock and lock ordering | `DeadlockDemo` |

The engine is plain Java with no Spring imports. Spring Boot is used only in the `web` package, to
expose the REST API and Server-Sent Events.

## REST API

Base URL: `http://localhost:8080`

| Method | Path | Description |
|---|---|---|
| GET | `/api/modes` | The four modes with descriptions |
| POST | `/api/simulations` | Start a simulation; returns `{"simulationId": "..."}` |
| GET | `/api/simulations/{id}` | Status, metrics and integrity check |
| GET | `/api/simulations/{id}/events` | Live events (Server-Sent Events) |
| GET | `/api/simulations/{id}/seats` | Every seat with its status and owners |
| POST | `/api/simulations/{id}/cancel` | Cancel a running simulation |
| POST | `/api/compare` | Run all four modes with the same settings |
| POST | `/api/deadlock` | Body: `{"strategy": "NAIVE"}`, `"ORDERED"` or `"TRYLOCK"` |

Settings for `/api/simulations` and `/api/compare`, with their defaults. Only `mode` is required, and
only by `/api/simulations`.

| Field | Default | Allowed |
|---|---|---|
| `mode` | none | `UNSAFE`, `SYNCHRONIZED`, `REENTRANT_LOCK`, `ATOMIC` |
| `seats` | 100 | 1 to 1000 |
| `users` | 500 | 1 to 5000 |
| `threadPoolSize` | 50 | 1 to 200 |
| `paymentWorkers` | 4 | 1 to 200 |
| `paymentSlots` | 5 | 1 to 200 |
| `queueCapacity` | 50 | 1 to 10000 |
| `paymentFailureRate` | 0.1 | 0 to 1 |
| `holdSeconds` | 3 | above 0, up to 60 |
| `speed` | 1.0 | 0.1 to 1000 (divides every simulated delay) |

Invalid input returns status 400 with a `message`. Event details, including how events are batched
under load, are in the [backend README](backend/README.md).

## Tests

```bash
cd backend
mvn test
```

The 33 JUnit 5 tests check, among other things, that:

- `UNSAFE` mode can overbook
- each safe mode never overbooks across 20 runs of 1000 users and 100 seats
- expiring holds never cause a double booking
- the payment queue loses no request
- `ORDERED` and `TRYLOCK` never deadlock
- invalid API input returns status 400

## Project structure

```
railrush/
├── backend/
│   └── src/
│       ├── main/java/com/railrush/
│       │   ├── engine/            booking engine, plain Java
│       │   ├── web/               REST API and live events
│       │   └── ConsoleDemo.java   console runner
│       └── test/java/             JUnit 5 tests
├── frontend/
│   └── src/                       React pages and components
└── docs/screenshots/
```

## Things to know when demonstrating

- A seat freed by a failed payment or an expired hold is **not** offered to the waitlist, so safe
  modes can confirm fewer than 100.
- With the default 4 payment workers and 5 slots, the semaphore never blocks. Use 10 workers to see
  it limit payments.
- With the default 3 second hold, holds rarely expire. Use 1.5 seconds to see some.
- On the Live Simulation page, the "overbooked" badge in the user pipeline counts every user involved
  in a double or excess sale, so it can be higher than the overbooked count in the result banner.
