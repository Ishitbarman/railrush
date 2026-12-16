import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Armchair, CheckCircle2, Cpu, ListFilter, Loader2, Play, Square, TicketCheck, Users, XCircle,
} from 'lucide-react';
import {
  CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { apiUrl } from '../config';
import { EVENT_TYPES, cancelSimulation, getModes, getSeats, getSimulation, startSimulation } from '../api';
import { DEFAULT_PARAMS, FALLBACK_MODES, clampParams, toRequestBody } from '../data';
import { ModeSelector, ParamForm } from '../components/ParamForm';
import BackendDownBanner from '../components/BackendDownBanner';
import { useBackendStatus } from '../components/Layout';

const LOG_CAP = 300;
const SEAT_POLL_MS = 500;

const TYPE_STYLE = {
  USER_STARTED: 'bg-slate-500/20 text-slate-200 ring-slate-400/40',
  SEAT_HELD: 'bg-amber-500/20 text-amber-200 ring-amber-400/40',
  PAYMENT_QUEUED: 'bg-sky-500/20 text-sky-200 ring-sky-400/40',
  PAYMENT_STARTED: 'bg-violet-500/20 text-violet-200 ring-violet-400/40',
  PAYMENT_OK: 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/40',
  PAYMENT_FAILED: 'bg-red-500/20 text-red-200 ring-red-400/50',
  HOLD_EXPIRED: 'bg-orange-500/20 text-orange-200 ring-orange-400/40',
  CONFIRMED: 'bg-emerald-500/25 text-emerald-100 ring-emerald-400/60',
  WAITLISTED: 'bg-slate-500/20 text-slate-300 ring-slate-400/40',
  OVERBOOKED: 'bg-red-600/80 text-white ring-red-300',
  NOTIFICATION_SENT: 'bg-teal-500/20 text-teal-200 ring-teal-400/40',
  STATS: 'bg-slate-500/20 text-slate-300 ring-slate-400/30',
  DONE: 'bg-teal-500/30 text-teal-100 ring-teal-300/60',
};

const TERMINAL = new Set(['confirmed', 'failed', 'waitlisted', 'overbooked']);
const STAGE_RANK = { waiting: 0, held: 1, queued: 2, paying: 3, paid: 3, confirmed: 4, failed: 4, waitlisted: 4, overbooked: 4 };

function stageFor(type) {
  switch (type) {
    case 'USER_STARTED': return 'waiting';
    case 'SEAT_HELD': return 'held';
    case 'PAYMENT_QUEUED': return 'queued';
    case 'PAYMENT_STARTED':
    case 'PAYMENT_OK': return type === 'PAYMENT_OK' ? 'paid' : 'paying';
    case 'PAYMENT_FAILED':
    case 'HOLD_EXPIRED': return 'failed';
    case 'CONFIRMED': return 'confirmed';
    case 'OVERBOOKED': return 'overbooked';
    case 'WAITLISTED': return 'waitlisted';
    default: return null;
  }
}

function fmtTime(ts) {
  if (!ts) return '--:--:--';
  const d = new Date(ts);
  return d.toLocaleTimeString('en-GB', { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

function fmtNum(v, digits = 0) {
  if (v == null || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

let keySeq = 0;

export default function Simulate() {
  const { backendUp } = useBackendStatus();
  const [params, setParams] = useState(DEFAULT_PARAMS);
  const [modes, setModes] = useState(FALLBACK_MODES);
  const [runState, setRunState] = useState('idle'); // idle|starting|running|done|cancelled|error
  const [error, setError] = useState('');
  const [simId, setSimId] = useState(null);
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [stats, setStats] = useState(null);
  const [series, setSeries] = useState([]);
  const [seats, setSeats] = useState([]);
  const [report, setReport] = useState(null);
  const [pipeline, setPipeline] = useState({ waiting: 0, held: 0, queued: 0, paying: 0, paid: 0, confirmed: 0, failed: 0, waitlisted: 0, overbooked: 0 });
  const [sseDead, setSseDead] = useState(false);
  const [connLost, setConnLost] = useState(false);

  const sourceRef = useRef(null);
  const stagesRef = useRef(new Map());
  const startedAtRef = useRef(0);
  const finishedRef = useRef(false);
  const simIdRef = useRef(null);
  const runStateRef = useRef(runState);
  runStateRef.current = runState;

  const running = runState === 'running' || runState === 'starting';

  /* ---- modes ---- */
  useEffect(() => {
    let cancelled = false;
    getModes()
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : data?.modes;
        if (list?.length) setModes(list);
      })
      .catch(() => { /* fallback modes already shown; banner explains */ });
    return () => { cancelled = true; };
  }, []);

  const closeSource = useCallback(() => {
    try { sourceRef.current?.close(); } catch { /* ignore */ }
    sourceRef.current = null;
  }, []);

  useEffect(() => () => closeSource(), [closeSource]);

  /* ---- seat polling while running ---- */
  const refreshSeats = useCallback(async (id = simIdRef.current) => {
    if (!id) return null;
    try {
      const data = await getSeats(id);
      if (Array.isArray(data)) {
        setSeats(data);
        return data;
      }
    } catch { /* transient; next poll retries */ }
    return null;
  }, []);

  useEffect(() => {
    if (!simId || runState !== 'running') return undefined;
    refreshSeats(simId);
    const id = setInterval(() => refreshSeats(simId), SEAT_POLL_MS);
    return () => clearInterval(id);
  }, [simId, runState, refreshSeats]);

  /* ---- pipeline bookkeeping ---- */
  const recomputePipeline = useCallback(() => {
    const counts = { waiting: 0, held: 0, queued: 0, paying: 0, paid: 0, confirmed: 0, failed: 0, waitlisted: 0, overbooked: 0 };
    stagesRef.current.forEach((s) => { if (counts[s] != null) counts[s] += 1; });
    setPipeline(counts);
  }, []);

  const applyStage = useCallback((ev) => {
    if (!ev.userId) return;
    const next = stageFor(ev.type);
    if (!next) return;
    const prev = stagesRef.current.get(ev.userId);
    if (!prev) {
      stagesRef.current.set(ev.userId, next);
      return;
    }
    if (TERMINAL.has(prev)) return; // first terminal outcome wins (OVERBOOKED stays red)
    if (STAGE_RANK[next] >= STAGE_RANK[prev]) stagesRef.current.set(ev.userId, next);
  }, []);

  /* ---- finalisation (DONE event, safety poll, or cancel) ---- */
  const finalize = useCallback(async (id) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    closeSource();
    await refreshSeats(id); // once at the end
    try {
      const rep = await getSimulation(id);
      setReport(rep);
      if (rep?.status === 'CANCELLED') setRunState('cancelled');
      else if (rep?.status === 'DONE') setRunState('done');
      else setRunState((s) => (s === 'running' || s === 'starting' ? 'done' : s));
    } catch {
      setRunState('done');
    }
  }, [closeSource, refreshSeats]);

  /* safety poll: catches DONE even if the SSE stream drops */
  useEffect(() => {
    if (!simId || runState !== 'running') return undefined;
    const id = setInterval(async () => {
      try {
        const rep = await getSimulation(simId);
        if (rep?.status === 'DONE' || rep?.status === 'CANCELLED') finalize(simId);
      } catch { /* keep trying */ }
    }, 2000);
    return () => clearInterval(id);
  }, [simId, runState, finalize]);

  /* ---- SSE event handling ---- */
  const handleEvent = useCallback((ev) => {
    if (!ev || typeof ev !== 'object') return;
    if (ev.type === 'STATS') {
      const d = ev.data || {};
      setStats({
        activeThreads: d.activeThreads ?? 0,
        queueSize: d.queueSize ?? 0,
        availableSeats: d.availableSeats ?? 0,
        confirmed: d.confirmed ?? 0,
        waitlisted: d.waitlisted ?? 0,
        semaphoreAvailable: d.semaphoreAvailable ?? 0,
      });
      const t = startedAtRef.current ? Math.round(((ev.timestamp || Date.now()) - startedAtRef.current) / 100) / 10 : 0;
      setSeries((prev) => [...prev.slice(-239), {
        t,
        confirmed: d.confirmed ?? 0,
        queueSize: d.queueSize ?? 0,
        activeThreads: d.activeThreads ?? 0,
      }]);
      return;
    }

    applyStage(ev);
    recomputePipeline();
    setEvents((prev) => [{ ...ev, _key: ++keySeq }, ...prev].slice(0, LOG_CAP));

    if (ev.type === 'DONE' && simIdRef.current) {
      finalize(simIdRef.current);
    }
  }, [applyStage, recomputePipeline, finalize]);

  const openStream = useCallback((id) => {
    closeSource();
    setSseDead(false);
    setConnLost(false);
    const source = new EventSource(apiUrl(`/api/simulations/${encodeURIComponent(id)}/events`));
    sourceRef.current = source;
    let received = false;

    const onData = (raw) => {
      received = true;
      let parsed;
      try { parsed = JSON.parse(raw.data); } catch { return; }
      if (Array.isArray(parsed)) parsed.forEach(handleEvent);
      else handleEvent(parsed);
    };
    // Named events (Spring SseEmitter) + the throttled BATCH event + default messages.
    EVENT_TYPES.forEach((t) => source.addEventListener(t, onData));
    source.addEventListener('BATCH', onData);
    source.onmessage = onData;
    source.onerror = () => {
      // EventSource auto-reconnects; only flag it if we never got anything / it truly closed.
      if (source.readyState === EventSource.CLOSED) {
        setSseDead(true);
        if (!received && !finishedRef.current) setConnLost(true);
        if (!finishedRef.current && simIdRef.current) {
          // let the safety poll detect completion
          getSimulation(simIdRef.current)
            .then((rep) => { if (rep?.status === 'DONE' || rep?.status === 'CANCELLED') finalize(simIdRef.current); })
            .catch(() => {});
        }
      } else {
        setConnLost(true);
      }
    };
    source.onopen = () => { setConnLost(false); setSseDead(false); };
  }, [closeSource, handleEvent, finalize]);

  /* ---- start / cancel ---- */
  async function handleStart() {
    if (running) return;
    const body = toRequestBody({ ...params, mode: params.mode });
    setError('');
    setReport(null);
    setEvents([]);
    setStats(null);
    setSeries([]);
    setPipeline({ waiting: 0, held: 0, queued: 0, paying: 0, paid: 0, confirmed: 0, failed: 0, waitlisted: 0, overbooked: 0 });
    stagesRef.current = new Map();
    finishedRef.current = false;
    startedAtRef.current = Date.now();
    setRunState('starting');
    closeSource();
    try {
      const res = await startSimulation(body);
      const id = res?.simulationId ?? res?.id;
      if (!id) throw new Error('Backend did not return a simulationId');
      simIdRef.current = id;
      setSimId(id);
      setSeats([]); // ghost seats from params show until first poll
      setRunState('running');
      openStream(id);
      refreshSeats(id);
    } catch (err) {
      setRunState('error');
      if (err?.isBackendDown) {
        setError('backend-down');
      } else {
        setError(err.message || 'Could not start the simulation.');
      }
    }
  }

  async function handleCancel() {
    const id = simIdRef.current;
    if (!id || runState !== 'running') return;
    try {
      await cancelSimulation(id);
    } catch (err) {
      if (err?.isBackendDown) setError('backend-down');
      else setError(`Cancel failed: ${err.message}`);
      return;
    }
    // DONE (CANCELLED) arrives over SSE / safety poll; give it a grace period, then force-finish.
    setTimeout(() => { if (!finishedRef.current) finalize(id); }, 2500);
  }

  /* ---- derived display data ---- */
  const displaySeats = useMemo(() => {
    if (seats.length) return seats;
    const n = Math.max(1, Math.round(Number(params.seats) || 100));
    return Array.from({ length: n }, (_, i) => ({ seatNo: i + 1, status: 'FREE', owners: [] }));
  }, [seats, params.seats]);

  const seatCounts = useMemo(() => {
    const c = { FREE: 0, HELD: 0, BOOKED: 0, DOUBLE_BOOKED: 0 };
    displaySeats.forEach((s) => { c[s.status] = (c[s.status] || 0) + 1; });
    return c;
  }, [displaySeats]);

  const queueCapacity = Math.max(1, Number(params.queueCapacity) || 1);
  const queueSize = stats?.queueSize ?? 0;
  const queuePct = Math.min(100, (queueSize / queueCapacity) * 100);
  const semaphoreTotal = Math.max(1, Math.round(Number(params.paymentSlots) || 5));
  const semaphoreFree = stats ? Math.min(semaphoreTotal, Math.max(0, stats.semaphoreAvailable ?? semaphoreTotal)) : semaphoreTotal;

  const visibleEvents = useMemo(
    () => (filter === 'ALL' ? events : events.filter((e) => e.type === filter)),
    [events, filter],
  );

  const metrics = report?.metrics;
  const integrity = report?.integrity;
  const overbooked = metrics?.overbookedCount ?? integrity?.overbookedCount ?? 0;
  const duplicates = metrics?.duplicateSeatAssignments ?? integrity?.duplicateSeatAssignments ?? 0;
  const isOverbookedResult = runState === 'done' && (overbooked > 0 || duplicates > 0);
  const isCleanResult = runState === 'done' && !!report && overbooked === 0 && duplicates === 0 && integrity?.passed !== false;

  const statusChip = {
    idle: 'bg-slate-500/15 text-slate-300 ring-slate-400/30',
    starting: 'bg-amber-500/15 text-amber-200 ring-amber-400/40',
    running: 'bg-teal-500/15 text-teal-200 ring-teal-400/50',
    done: 'bg-emerald-500/15 text-emerald-200 ring-emerald-400/50',
    cancelled: 'bg-orange-500/15 text-orange-200 ring-orange-400/40',
    error: 'bg-red-500/15 text-red-200 ring-red-400/50',
  }[runState];

  const pipelineNodes = [
    { label: 'Waiting at gate', value: pipeline.waiting, cls: 'text-slate-200 ring-slate-400/40 bg-slate-500/15' },
    { label: 'Seat held', value: pipeline.held, cls: 'text-amber-200 ring-amber-400/40 bg-amber-500/15' },
    { label: 'Payment queue', value: pipeline.queued, cls: 'text-sky-200 ring-sky-400/40 bg-sky-500/15' },
    { label: 'Paying', value: pipeline.paying + pipeline.paid, cls: 'text-violet-200 ring-violet-400/40 bg-violet-500/15' },
    { label: 'Confirmed', value: pipeline.confirmed + pipeline.overbooked, cls: 'text-emerald-200 ring-emerald-400/50 bg-emerald-500/15', badge: pipeline.overbooked > 0 ? `${pipeline.overbooked} overbooked` : null },
    { label: 'Failed / expired', value: pipeline.failed, cls: 'text-red-200 ring-red-400/40 bg-red-500/15' },
    { label: 'Waitlisted', value: pipeline.waitlisted, cls: 'text-slate-300 ring-slate-400/40 bg-slate-500/15' },
  ];

  return (
    <div className="animate-fadeup">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Live Simulation</h1>
          <p className="mt-1 text-sm text-slate-400">
            One rush, four strategies. Pick a mode, hit Start, and watch the coach fill up in real time.
          </p>
        </div>
        <span className={`ml-auto inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-wider ring-1 ${statusChip}`}>
          {running && <span className="h-2 w-2 rounded-full bg-teal-300 animate-pulse" />}
          {runState}
          {simId && <span className="font-mono normal-case tracking-normal text-slate-400">· {simId.slice(0, 8)}…</span>}
        </span>
      </div>

      {backendUp === false && (
        <div className="mt-4"><BackendDownBanner compact /></div>
      )}
      {error === 'backend-down' && backendUp !== false && (
        <div className="mt-4"><BackendDownBanner compact /></div>
      )}
      {error && error !== 'backend-down' && (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <XCircle className="h-5 w-5 shrink-0 text-red-400" /> <span>{error}</span>
        </div>
      )}
      {connLost && running && !sseDead && (
        <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          Live stream hiccup — the browser is reconnecting automatically; seat map and counters keep polling.
        </div>
      )}

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[330px_minmax(0,1fr)]">
        {/* ---------- Left control panel ---------- */}
        <aside className="rounded-2xl border border-line bg-panel p-5 lg:sticky lg:top-24">
          <ModeSelector modes={modes} value={params.mode} onChange={(mode) => setParams((p) => ({ ...p, mode }))} disabled={running} />
          <div className="my-5 border-t border-line" />
          <ParamForm params={params} onChange={setParams} disabled={running} />
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={handleStart}
              disabled={running}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-emerald-950 hover:bg-accentbright disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 transition-colors"
            >
              {runState === 'starting' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {runState === 'starting' ? 'Starting…' : runState === 'running' ? 'Running…' : 'Start simulation'}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              disabled={runState !== 'running'}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-500/50 bg-red-500/10 px-4 py-3 text-sm font-bold text-red-200 hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-40 transition-colors"
            >
              <Square className="h-4 w-4" /> Cancel
            </button>
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Try this demo: start in <span className="font-mono text-red-300">UNSAFE</span> and watch for red seats,
            then rerun the <em>identical</em> rush in <span className="font-mono text-teal-300">ATOMIC</span>.
          </p>
        </aside>

        {/* ---------- Right side ---------- */}
        <div className="min-w-0 space-y-5">
          {/* Result banners */}
          {isOverbookedResult && (
            <div className="rounded-2xl border-2 border-red-500 bg-red-600/20 px-6 py-5 animate-fadeup">
              <p className="flex flex-wrap items-center gap-3 text-xl font-extrabold text-red-200 sm:text-2xl">
                <AlertTriangle className="h-7 w-7 text-red-400 shrink-0" />
                OVERBOOKED: {overbooked} ticket{overbooked === 1 ? '' : 's'} sold for seats that don&apos;t exist
              </p>
              <p className="mt-2 text-sm text-red-200/80">
                {duplicates} duplicate seat assignment{duplicates === 1 ? '' : 's'} detected by the integrity check.
                The race condition let multiple users claim seats that were already taken.
              </p>
            </div>
          )}
          {isCleanResult && (
            <div className="rounded-2xl border border-emerald-500/50 bg-emerald-500/10 px-6 py-4 animate-fadeup">
              <p className="flex flex-wrap items-center gap-3 text-lg font-bold text-emerald-200">
                <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" /> Integrity check passed
              </p>
              <p className="mt-1 text-sm text-emerald-200/80">
                No seat was sold twice and confirmed tickets stayed within capacity.
              </p>
            </div>
          )}

          {/* Counters */}
          <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" aria-label="Live counters">
            <div className="rounded-xl border border-line bg-panel p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><Cpu className="h-3.5 w-3.5 text-accentbright" /> Active threads</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-white">{fmtNum(stats?.activeThreads ?? 0)}</p>
            </div>
            <div className="rounded-xl border border-line bg-panel p-4 col-span-2 md:col-span-1">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><ListFilter className="h-3.5 w-3.5 text-accentbright" /> Payment queue</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-white">{fmtNum(queueSize)}<span className="text-sm text-slate-500"> / {fmtNum(queueCapacity)}</span></p>
              <div className="mt-2 h-2 rounded-full bg-deep ring-1 ring-line overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${queuePct > 80 ? 'bg-red-500' : queuePct > 50 ? 'bg-amber-400' : 'bg-accent'}`}
                  style={{ width: `${queuePct}%` }}
                />
              </div>
            </div>
            <div className="rounded-xl border border-line bg-panel p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Semaphore slots free</p>
              <div className="mt-2.5 flex flex-wrap gap-1.5" aria-live="polite">
                {Array.from({ length: semaphoreTotal }, (_, i) => (
                  <span
                    key={i}
                    title={i < semaphoreFree ? 'free permit' : 'in use'}
                    className={`h-3.5 w-3.5 rounded-full ring-1 transition-colors ${i < semaphoreFree ? 'bg-emerald-400 ring-emerald-300 shadow-[0_0_6px_rgba(52,211,153,0.8)]' : 'bg-slate-800 ring-slate-600'}`}
                  />
                ))}
              </div>
              <p className="mt-1.5 font-mono text-xs text-slate-400">{semaphoreFree} / {semaphoreTotal} permits</p>
            </div>
            <div className="rounded-xl border border-line bg-panel p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><Armchair className="h-3.5 w-3.5 text-accentbright" /> Seats left</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-white">{fmtNum(stats ? stats.availableSeats : seatCounts.FREE)}</p>
            </div>
            <div className="rounded-xl border border-emerald-500/30 bg-panel p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><TicketCheck className="h-3.5 w-3.5 text-emerald-400" /> Confirmed</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-300">{fmtNum(stats?.confirmed ?? pipeline.confirmed + pipeline.overbooked)}</p>
            </div>
            <div className="rounded-xl border border-line bg-panel p-4">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><Users className="h-3.5 w-3.5 text-slate-400" /> Waitlisted</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-200">{fmtNum(stats?.waitlisted ?? pipeline.waitlisted)}</p>
            </div>
          </section>

          {/* Pipeline strip */}
          <section className="rounded-2xl border border-line bg-panel p-4" aria-label="Booking pipeline">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">User pipeline</h2>
            <div className="mt-3 flex items-stretch gap-1.5 overflow-x-auto pb-1">
              {pipelineNodes.map((node, i) => (
                <div key={node.label} className="flex items-center gap-1.5 shrink-0">
                  <div className={`min-w-[104px] rounded-xl px-3 py-2.5 text-center ring-1 ${node.cls}`}>
                    <p className="font-mono text-xl font-bold leading-none">{fmtNum(node.value)}</p>
                    <p className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide opacity-90">{node.label}</p>
                    {node.badge && <p className="mt-1 rounded bg-red-600 px-1.5 py-0.5 text-[9px] font-bold text-white">{node.badge}</p>}
                  </div>
                  {i < pipelineNodes.length - 1 && <span className="text-slate-600 font-bold">→</span>}
                </div>
              ))}
            </div>
          </section>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            {/* Seat map + chart */}
            <div className="space-y-5">
              <section className="rounded-2xl border border-line bg-panel p-5" aria-label="Seat map">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-sm font-bold text-white">
                    Coach seat map
                    <span className="ml-2 font-mono text-xs font-normal text-slate-500">{displaySeats.length} seats</span>
                  </h2>
                  <div className="ml-auto flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-slate-700 ring-1 ring-slate-500" /> Free ({seatCounts.FREE})</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-amber-400" /> Held ({seatCounts.HELD})</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-emerald-500" /> Booked ({seatCounts.BOOKED})</span>
                    <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-red-500" /> Double ({seatCounts.DOUBLE_BOOKED || 0})</span>
                  </div>
                </div>
                <div className="mt-4 grid gap-1.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(34px, 1fr))' }}>
                  {displaySeats.map((seat) => {
                    const st = seat.status || 'FREE';
                    const owners = seat.owners || [];
                    const base = 'relative flex h-9 items-center justify-center rounded-md font-mono text-[10px] font-bold transition-colors duration-200';
                    const cls = st === 'HELD'
                      ? 'bg-amber-400 text-amber-950 animate-pulse-soft'
                      : st === 'BOOKED'
                        ? 'bg-emerald-500 text-emerald-950'
                        : st === 'DOUBLE_BOOKED'
                          ? 'bg-red-600 text-white ring-2 ring-red-300'
                          : 'bg-slate-800/90 text-slate-400 ring-1 ring-slate-700 hover:ring-slate-500';
                    return (
                      <span
                        key={seat.seatNo}
                        title={`Seat ${seat.seatNo} · ${st}${owners.length ? ` · ${owners.join(', ')}` : ''}`}
                        className={`${base} ${cls}`}
                      >
                        {st === 'DOUBLE_BOOKED' && <AlertTriangle className="mr-0.5 h-3 w-3 shrink-0" />}
                        {seat.seatNo}
                      </span>
                    );
                  })}
                </div>
                <p className="mt-3 text-[11px] text-slate-500">
                  Refreshing from the backend every {SEAT_POLL_MS} ms while running. Hover a seat to see its owner thread(s).
                </p>
              </section>

              {/* Chart */}
              <section className="rounded-2xl border border-line bg-panel p-5" aria-label="Confirmed and queue over time">
                <h2 className="text-sm font-bold text-white">Confirmed &amp; payment queue over time</h2>
                <div className="mt-3 h-[190px]">
                  {series.length > 1 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={series} margin={{ top: 5, right: 12, bottom: 0, left: -18 }}>
                        <CartesianGrid stroke="#1c314d" strokeDasharray="3 3" />
                        <XAxis dataKey="t" type="number" domain={[0, 'dataMax']} tick={{ fill: '#64748b', fontSize: 11 }} tickFormatter={(v) => `${v}s`} />
                        <YAxis tick={{ fill: '#64748b', fontSize: 11 }} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{ background: '#071120', border: '1px solid #1c314d', borderRadius: 10, fontSize: 12 }}
                          labelFormatter={(v) => `t = ${v}s`}
                        />
                        <Line type="monotone" dataKey="confirmed" name="Confirmed" stroke="#2dd4bf" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                        <Line type="monotone" dataKey="queueSize" name="Queue size" stroke="#f59e0b" strokeWidth={2} dot={false} isAnimationActive={false} />
                      </LineChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-500">
                      Press <strong className="mx-1 text-teal-300">Start simulation</strong> — the chart draws itself live.
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* Event log */}
            <section className="rounded-2xl border border-line bg-panel p-5" aria-label="Live event log">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-sm font-bold text-white">
                  Live event log
                  <span className="ml-2 font-mono text-xs font-normal text-slate-500">latest {Math.min(events.length, LOG_CAP)} of {fmtNum(events.length)} shown · newest first</span>
                </h2>
                <label className="ml-auto inline-flex items-center gap-2 text-xs text-slate-400">
                  <ListFilter className="h-4 w-4 text-accentbright" />
                  <select
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    className="rounded-lg border border-line bg-ink px-2.5 py-1.5 font-mono text-xs text-white"
                    aria-label="Filter log by event type"
                  >
                    <option value="ALL">ALL TYPES</option>
                    {EVENT_TYPES.filter((t) => t !== 'STATS').map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mt-4 h-[480px] overflow-y-auto rounded-xl bg-ink/80 ring-1 ring-line p-2 font-mono text-[11px]">
                {visibleEvents.length === 0 ? (
                  <p className="flex h-full items-center justify-center px-4 text-center text-slate-500">
                    {events.length === 0
                      ? 'No events yet. Start a simulation and thread activity will stream in here.'
                      : `No ${filter} events in the last ${LOG_CAP}.`}
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {visibleEvents.map((ev) => (
                      <li
                        key={ev._key}
                        className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded px-2 py-1.5 ${
                          ev.type === 'OVERBOOKED' ? 'bg-red-600/25 ring-1 ring-red-500/50' : 'hover:bg-panel2'
                        }`}
                      >
                        <span className="text-slate-500">{fmtTime(ev.timestamp)}</span>
                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ring-1 ${TYPE_STYLE[ev.type] || TYPE_STYLE.USER_STARTED}`}>
                          {ev.type}
                        </span>
                        {ev.threadName && <span className="text-teal-300">{ev.threadName}</span>}
                        {ev.userId && <span className="text-slate-300">{ev.userId}</span>}
                        {ev.seatNo != null && <span className="text-amber-300">seat {ev.seatNo}</span>}
                        <span className="text-slate-400">{ev.message}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <p className="mt-3 text-[11px] text-slate-500">
                Capped at the last {LOG_CAP} entries so the page stays smooth on a projector. STATS ticks drive the counters above instead of flooding this log.
              </p>
            </section>
          </div>

          {/* Result card */}
          {report && (
            <section className="rounded-2xl border border-line bg-panel p-6 animate-fadeup" aria-label="Simulation results">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-bold text-white">Result — {report.mode?.replaceAll('_', ' ') || params.mode}</h2>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ring-1 ${statusChip}`}>{report.status}</span>
                {integrity && (
                  <span className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${
                    integrity.passed ? 'bg-emerald-500/15 text-emerald-200 ring-emerald-400/50' : 'bg-red-500/15 text-red-200 ring-red-400/50'
                  }`}>
                    {integrity.passed ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                    Integrity check {integrity.passed ? 'passed' : 'FAILED'}
                  </span>
                )}
              </div>

              {metrics && (
                <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 xl:grid-cols-4">
                  {[
                    ['Seats', fmtNum(metrics.seats)],
                    ['Users', fmtNum(metrics.users)],
                    ['Confirmed', fmtNum(metrics.confirmed)],
                    ['Waitlisted', fmtNum(metrics.waitlisted)],
                    ['Overbooked', fmtNum(metrics.overbookedCount)],
                    ['Duplicate seats', fmtNum(metrics.duplicateSeatAssignments)],
                    ['Payment failures', fmtNum(metrics.paymentFailures)],
                    ['Holds expired', fmtNum(metrics.holdsExpired)],
                    ['Gave up (lock timeout)', fmtNum(metrics.gaveUp)],
                    ['Total time', `${fmtNum(metrics.totalTimeMs)} ms`],
                    ['Throughput', `${fmtNum(metrics.throughput, 1)} /s`],
                    ['Avg lock wait', `${fmtNum(metrics.avgLockWaitMs, 2)} ms`],
                    ['Max lock wait', `${fmtNum(metrics.maxLockWaitMs, 2)} ms`],
                    ['Avg queue wait', `${fmtNum(metrics.avgQueueWaitMs, 2)} ms`],
                    ['Max queue wait', `${fmtNum(metrics.maxQueueWaitMs, 2)} ms`],
                    ['Peak queue size', fmtNum(metrics.peakQueueSize)],
                    ['Peak active threads', fmtNum(metrics.peakActiveThreads)],
                    ['Payment requests', `${fmtNum(metrics.paymentRequestsConsumed)} / ${fmtNum(metrics.paymentRequests)} consumed`],
                    ['Notifications sent', fmtNum(metrics.notificationsSent)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-ink/60 px-3 py-2.5 ring-1 ring-line/70">
                      <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</dt>
                      <dd className="mt-0.5 font-mono text-base font-bold text-white">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {integrity && (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className={`flex items-center gap-2.5 rounded-lg px-4 py-3 text-sm ring-1 ${integrity.noSeatAssignedTwice ? 'bg-emerald-500/10 text-emerald-200 ring-emerald-500/30' : 'bg-red-500/10 text-red-200 ring-red-500/40'}`}>
                    {integrity.noSeatAssignedTwice ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <XCircle className="h-5 w-5 shrink-0" />}
                    No seat assigned twice ({fmtNum(integrity.duplicateSeatAssignments)} duplicates)
                  </div>
                  <div className={`flex items-center gap-2.5 rounded-lg px-4 py-3 text-sm ring-1 ${integrity.confirmedWithinCapacity ? 'bg-emerald-500/10 text-emerald-200 ring-emerald-500/30' : 'bg-red-500/10 text-red-200 ring-red-500/40'}`}>
                    {integrity.confirmedWithinCapacity ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <XCircle className="h-5 w-5 shrink-0" />}
                    Confirmed within capacity ({fmtNum(integrity.overbookedCount)} excess tickets)
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
