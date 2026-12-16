# RailRush — Frontend

Tatkal train ticket booking simulator that visualises Java multithreading. Dark,
live-operations-dashboard style UI with a streaming seat map, payment-queue counters,
semaphore lights, a pipeline strip, an event log, mode comparison charts and a
deadlock lab.

Stack: React + Vite + Tailwind CSS + React Router + lucide-react + Recharts.

The frontend talks to the Java backend at `http://localhost:8080` (see
`src/config.js` — the base URL comes from `VITE_API_URL`, defaulting to
`http://localhost:8080`).

## Run

```bash
npm install
npm run dev
```

Then open <http://localhost:5173>. The Vite dev server runs on port **5173**
(the backend's CORS config allows exactly this origin).

Make sure the backend is running first, in the `backend/` folder:

```bash
mvn spring-boot:run
```

If the backend is down, the UI shows a friendly “Start the backend on port 8080”
message instead of a blank page, and the navbar status pill turns red.

## Build

```bash
npm run build
npm run preview   # serves the production build on http://localhost:4173
```

## Configuration

Copy `.env.example` to `.env.local` to point at a different backend:

```dotenv
VITE_API_URL=http://localhost:8080
```

## Pages

| Route       | What it does                                                                 |
|-------------|------------------------------------------------------------------------------|
| `/`         | Hero, the problem explained, tool cards, and the “Concepts used” grid.      |
| `/simulate` | Live Simulation: mode selector + all parameters, streaming seat map (polled every 500 ms), live counters, pipeline strip, event log (last 300, filterable), confirmed/queue chart, metrics + integrity result banner. Uses Server-Sent Events (`EventSource`), closed on finish/cancel/unmount. |
| `/compare`  | Compare Modes: same parameters, one “Run all 4” button, results table + bar charts (time, throughput, overbooked, avg queue wait) and an auto-written takeaway. |
| `/deadlock` | Deadlock Lab: two-clerks/two-coaches diagram, NAIVE / ORDERED / TRYLOCK runs, per-thread step timelines, stuck-thread highlighting. |

## API used

- `GET  /api/modes`
- `POST /api/simulations` → `{ simulationId }`
- `GET  /api/simulations/{id}` → status, metrics, integrity check
- `GET  /api/simulations/{id}/events` → Server-Sent Events (including the backend's
  throttled `BATCH` events and standalone `STATS` / `DONE`)
- `GET  /api/simulations/{id}/seats`
- `POST /api/simulations/{id}/cancel`
- `POST /api/compare`
- `POST /api/deadlock` `{ strategy }`
