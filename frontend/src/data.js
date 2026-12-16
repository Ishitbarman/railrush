/** Shared simulation parameter definitions (used by Live Simulation + Compare). */

export const DEFAULT_PARAMS = {
  mode: 'SYNCHRONIZED',
  seats: 100,
  users: 500,
  threadPoolSize: 50,
  paymentWorkers: 4,
  paymentSlots: 5,
  queueCapacity: 50,
  paymentFailureRate: 0.1,
  holdSeconds: 3,
  speed: 1,
};

/** Fallback mode list mirroring the backend enum, used if /api/modes can't be reached. */
export const FALLBACK_MODES = [
  {
    mode: 'UNSAFE',
    description: 'No synchronization: plain int counter and HashMap. Shows the race condition (overbooking).',
  },
  {
    mode: 'SYNCHRONIZED',
    description: 'Intrinsic monitor locks: every check-and-update runs inside a synchronized method or block.',
  },
  {
    mode: 'REENTRANT_LOCK',
    description: 'Fair ReentrantLock with tryLock(timeout), so a waiting user can give up.',
  },
  {
    mode: 'ATOMIC',
    description: 'Lock-free: AtomicInteger compareAndSet loop plus ConcurrentHashMap for seat ownership.',
  },
];

export const MODE_LABELS = {
  UNSAFE: 'UNSAFE',
  SYNCHRONIZED: 'SYNCHRONIZED',
  REENTRANT_LOCK: 'REENTRANT_LOCK',
  ATOMIC: 'ATOMIC',
};

export const MODE_SHORT = {
  UNSAFE: 'Unsafe',
  SYNCHRONIZED: 'Synchronized',
  REENTRANT_LOCK: 'ReentrantLock',
  ATOMIC: 'Atomic',
};

/**
 * min/max/step must stay within the backend's SimulationConfig validation ranges.
 */
export const PARAM_DEFS = [
  {
    key: 'seats', label: 'Seats in coach', min: 10, max: 200, step: 1,
    help: 'How many seats are up for grabs. Backend allows 1–1000.',
    format: (v) => `${v}`,
  },
  {
    key: 'users', label: 'Users rushing in', min: 10, max: 1500, step: 10,
    help: 'Every user is one thread/task hitting the gate at 10:00 AM.',
    format: (v) => `${v}`,
  },
  {
    key: 'threadPoolSize', label: 'User thread pool', min: 1, max: 200, step: 1,
    help: 'ExecutorService size — how many user threads run at once.',
    format: (v) => `${v}`,
  },
  {
    key: 'paymentWorkers', label: 'Payment workers', min: 1, max: 20, step: 1,
    help: 'Consumer threads draining the payment queue.',
    format: (v) => `${v}`,
  },
  {
    key: 'paymentSlots', label: 'Payment semaphore slots', min: 1, max: 20, step: 1,
    help: 'Semaphore permits — max simultaneous payments at the gateway.',
    format: (v) => `${v}`,
  },
  {
    key: 'queueCapacity', label: 'Payment queue capacity', min: 5, max: 200, step: 5,
    help: 'Bounded BlockingQueue size. Full queue blocks producers.',
    format: (v) => `${v}`,
  },
  {
    key: 'paymentFailureRate', label: 'Payment failure rate', min: 0, max: 0.6, step: 0.01,
    help: 'Chance a payment fails and the seat is released.',
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'holdSeconds', label: 'Seat hold (seconds)', min: 0.5, max: 15, step: 0.5,
    help: 'How long a held seat waits for payment before expiring.',
    format: (v) => `${v}s`,
  },
  {
    key: 'speed', label: 'Simulation speed', min: 0.1, max: 20, step: 0.1,
    help: 'Time multiplier — delays are divided by this. 10× = fast-forward.',
    format: (v) => `${Number(v).toFixed(1)}×`,
  },
];

export function clampParams(params) {
  const out = { ...params };
  for (const def of PARAM_DEFS) {
    const v = Number(out[def.key]);
    out[def.key] = Number.isFinite(v) ? Math.min(def.max, Math.max(def.min, v)) : DEFAULT_PARAMS[def.key];
  }
  // Backend hard rules that sliders don't guarantee:
  if (!Number.isFinite(out.seats) || out.seats < 1) out.seats = DEFAULT_PARAMS.seats;
  if (!Number.isFinite(out.users) || out.users < 1) out.users = DEFAULT_PARAMS.users;
  if (!Number.isFinite(out.holdSeconds) || out.holdSeconds <= 0) out.holdSeconds = DEFAULT_PARAMS.holdSeconds;
  out.paymentFailureRate = Math.min(1, Math.max(0, Number(out.paymentFailureRate) || 0));
  out.speed = Math.min(1000, Math.max(0.1, Number(out.speed) || 1));
  return out;
}

/** Body for POST /api/simulations and /api/compare (all numeric fields). */
export function toRequestBody(params, { includeMode = true } = {}) {
  const p = clampParams(params);
  const body = {
    seats: Math.round(p.seats),
    users: Math.round(p.users),
    threadPoolSize: Math.round(p.threadPoolSize),
    paymentWorkers: Math.round(p.paymentWorkers),
    paymentSlots: Math.round(p.paymentSlots),
    queueCapacity: Math.round(p.queueCapacity),
    paymentFailureRate: Number(p.paymentFailureRate),
    holdSeconds: Number(p.holdSeconds),
    speed: Number(p.speed),
  };
  if (includeMode) body.mode = p.mode || DEFAULT_PARAMS.mode;
  return body;
}
