import { apiUrl } from './config';

/** Thrown when the backend cannot be reached at all (connection refused / DNS). */
export class BackendDownError extends Error {
  constructor(message = 'Could not reach the backend') {
    super(message);
    this.name = 'BackendDownError';
    this.isBackendDown = true;
  }
}

async function request(path, options = {}) {
  let res;
  try {
    res = await fetch(apiUrl(path), {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
  } catch (err) {
    throw new BackendDownError(`Backend unreachable at ${apiUrl(path)} (${err.message})`);
  }
  if (!res.ok) {
    let detail = '';
    try {
      const body = await res.json();
      detail = body?.message || body?.error || body?.detail || JSON.stringify(body);
    } catch {
      try { detail = await res.text(); } catch { /* ignore */ }
    }
    const err = new Error(detail ? `Request failed (${res.status}): ${detail}` : `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

/** GET /api/modes -> [{ mode, description }] */
export const getModes = () => request('/api/modes');

/** POST /api/simulations -> { simulationId } */
export const startSimulation = (params) =>
  request('/api/simulations', { method: 'POST', body: JSON.stringify(params) });

/** GET /api/simulations/{id} -> SimulationReport {status, mode, metrics, integrity} */
export const getSimulation = (id) => request(`/api/simulations/${encodeURIComponent(id)}`);

/** GET /api/simulations/{id}/seats -> [{seatNo, status, owners}] */
export const getSeats = (id) => request(`/api/simulations/${encodeURIComponent(id)}/seats`);

/** POST /api/simulations/{id}/cancel */
export const cancelSimulation = (id) =>
  request(`/api/simulations/${encodeURIComponent(id)}/cancel`, { method: 'POST' });

/** POST /api/compare -> { results: [SimulationReport] } (accepts a bare array too) */
export async function compareModes(params) {
  const data = await request('/api/compare', { method: 'POST', body: JSON.stringify(params) });
  if (Array.isArray(data)) return data;
  return data?.results ?? data?.metrics ?? [];
}

/** POST /api/deadlock -> {deadlocked, stuckThreads, timeline, resolvedBy} */
export const runDeadlock = (strategy) =>
  request('/api/deadlock', { method: 'POST', body: JSON.stringify({ strategy }) });

/** Lightweight reachability probe used by the navbar status pill. */
export async function pingBackend(signal) {
  const res = await fetch(apiUrl('/api/modes'), { signal });
  if (!res.ok) throw new Error(`Backend responded ${res.status}`);
  return res.json();
}

export const EVENT_TYPES = [
  'USER_STARTED', 'SEAT_HELD', 'PAYMENT_QUEUED', 'PAYMENT_STARTED', 'PAYMENT_OK',
  'PAYMENT_FAILED', 'HOLD_EXPIRED', 'CONFIRMED', 'WAITLISTED', 'OVERBOOKED',
  'NOTIFICATION_SENT', 'STATS', 'DONE',
];
