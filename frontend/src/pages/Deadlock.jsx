import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, FlaskConical, Loader2, Lock, Play, RotateCcw, Siren, XCircle,
} from 'lucide-react';
import { runDeadlock } from '../api';
import BackendDownBanner from '../components/BackendDownBanner';
import { useBackendStatus } from '../components/Layout';

const STRATEGIES = [
  {
    key: 'NAIVE',
    label: 'NAIVE',
    title: 'Lock "from", then "to"',
    desc: 'Each clerk grabs the lock for the coach they are leaving, then the one they are entering. clerk-1 holds A and waits for B; clerk-2 holds B and waits for A. Circular wait — nobody moves, ever. The watchdog\'s ThreadMXBean spots the cycle and interrupts both clerks.',
    color: 'border-red-500/60 bg-red-500/10 text-red-200 hover:bg-red-500/20',
    active: 'bg-red-600 border-red-400 text-white',
  },
  {
    key: 'ORDERED',
    label: 'ORDERED',
    title: 'Always lock the lower coach id first',
    desc: 'Both clerks agree on a global order: coach A (id 1) before coach B (id 2) — no matter the direction of travel. One clerk simply waits for the other to finish. A circular wait can never form, so deadlock is impossible.',
    color: 'border-teal-500/50 bg-teal-500/10 text-teal-100 hover:bg-teal-500/20',
    active: 'bg-accent border-accentbright text-emerald-950',
  },
  {
    key: 'TRYLOCK',
    label: 'TRYLOCK',
    title: 'Give up and retry',
    desc: 'If the second lock is not free within 30 ms, the clerk releases the first lock, backs off for a random moment, and tries the whole transfer again. Progress is guaranteed by letting go instead of waiting forever.',
    color: 'border-sky-500/50 bg-sky-500/10 text-sky-100 hover:bg-sky-500/20',
    active: 'bg-sky-600 border-sky-300 text-white',
  },
];

function Diagram({ strategy }) {
  const naive = strategy === 'NAIVE';
  const trylock = strategy === 'TRYLOCK';
  const stroke = naive ? '#f87171' : trylock ? '#38bdf8' : '#2dd4bf';
  return (
    <svg viewBox="0 0 640 270" className="w-full" role="img" aria-label="Two clerks and two coach locks diagram">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={stroke} />
        </marker>
      </defs>

      {/* Coach lock boxes */}
      <g>
        <rect x="70" y="30" width="180" height="74" rx="14" fill="#0d1b30" stroke="#2dd4bf" strokeWidth="2" />
        <text x="160" y="62" textAnchor="middle" fill="#fff" fontSize="17" fontWeight="700">Coach A lock</text>
        <text x="160" y="84" textAnchor="middle" fill="#94a3b8" fontSize="12" fontFamily="monospace">ReentrantLock · id 1</text>
      </g>
      <g>
        <rect x="390" y="30" width="180" height="74" rx="14" fill="#0d1b30" stroke="#2dd4bf" strokeWidth="2" />
        <text x="480" y="62" textAnchor="middle" fill="#fff" fontSize="17" fontWeight="700">Coach B lock</text>
        <text x="480" y="84" textAnchor="middle" fill="#94a3b8" fontSize="12" fontFamily="monospace">ReentrantLock · id 2</text>
      </g>

      {/* Order arrows between locks */}
      {naive ? (
        <>
          <path d="M255 55 L382 55" stroke={stroke} strokeWidth="2.5" fill="none" markerEnd="url(#arrow)" />
          <path d="M385 82 L258 82" stroke={stroke} strokeWidth="2.5" fill="none" markerEnd="url(#arrow)" />
          <text x="320" y="44" textAnchor="middle" fill="#fca5a5" fontSize="12">clerk-1 wants B</text>
          <text x="320" y="100" textAnchor="middle" fill="#fca5a5" fontSize="12">clerk-2 wants A</text>
        </>
      ) : trylock ? (
        <>
          <line x1="258" y1="62" x2="382" y2="62" stroke={stroke} strokeWidth="2.5" strokeDasharray="7 5" markerEnd="url(#arrow)" />
          <line x1="382" y1="82" x2="258" y2="82" stroke={stroke} strokeWidth="2.5" strokeDasharray="7 5" markerEnd="url(#arrow)" />
          <path d="M480 122 q0 34 -52 34 l-250 0 q-58 0 -58 -34" stroke="#38bdf8" strokeWidth="2" fill="none" strokeDasharray="4 5" markerEnd="url(#arrow)" />
          <text x="320" y="180" textAnchor="middle" fill="#7dd3fc" fontSize="12">timeout → release → back off → retry</text>
        </>
      ) : (
        <>
          <line x1="258" y1="67" x2="382" y2="67" stroke={stroke} strokeWidth="3" markerEnd="url(#arrow)" />
          <text x="320" y="56" textAnchor="middle" fill="#5eead4" fontSize="12" fontWeight="700">everyone: A before B</text>
          <text x="320" y="88" textAnchor="middle" fill="#94a3b8" fontSize="11">one global lock order</text>
        </>
      )}

      {/* Clerk nodes */}
      <g>
        <rect x="70" y="190" width="180" height="58" rx="12" fill="#071120" stroke="#475569" strokeWidth="1.5" />
        <text x="160" y="216" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="700" fontFamily="monospace">clerk-1</text>
        <text x="160" y="236" textAnchor="middle" fill="#94a3b8" fontSize="11">{strategy === 'ORDERED' ? 'move A → B' : 'move A → B'}</text>
      </g>
      <g>
        <rect x="390" y="190" width="180" height="58" rx="12" fill="#071120" stroke="#475569" strokeWidth="1.5" />
        <text x="480" y="216" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="700" fontFamily="monospace">clerk-2</text>
        <text x="480" y="236" textAnchor="middle" fill="#94a3b8" fontSize="11">{strategy === 'ORDERED' ? 'move B → A (via A)' : 'move B → A'}</text>
      </g>

      {/* Clerk -> first lock arrows */}
      <line x1="160" y1="188" x2="160" y2="112" stroke="#64748b" strokeWidth="2" markerEnd="url(#arrow)" />
      {strategy === 'ORDERED' ? (
        <path d="M480 188 L480 120 Q480 108 462 108 L270 108" stroke="#64748b" strokeWidth="2" fill="none" markerEnd="url(#arrow)" />
      ) : (
        <line x1="480" y1="188" x2="480" y2="112" stroke="#64748b" strokeWidth="2" markerEnd="url(#arrow)" />
      )}
    </svg>
  );
}

function fmtClock(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleTimeString('en-GB', { hour12: false }) + '.' + String(d.getMilliseconds()).padStart(3, '0');
}

export default function DeadlockLab() {
  const { backendUp } = useBackendStatus();
  const [strategy, setStrategy] = useState('NAIVE');
  const [result, setResult] = useState(null);
  const [ranStrategy, setRanStrategy] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [visibleCount, setVisibleCount] = useState(0);
  const revealRef = useRef(null);

  const timeline = result?.timeline || [];
  const stuck = useMemo(() => new Set(result?.stuckThreads || []), [result]);

  const threads = useMemo(() => {
    const order = [];
    const byThread = new Map();
    timeline.forEach((step, idx) => {
      if (!byThread.has(step.threadName)) {
        byThread.set(step.threadName, []);
        order.push(step.threadName);
      }
      byThread.get(step.threadName).push({ ...step, idx });
    });
    // clerks first, then watchdog last
    order.sort((a, b) => {
      const rank = (n) => (n.startsWith('clerk') ? 0 : 1);
      return rank(a) - rank(b) || order.indexOf(a) - order.indexOf(b);
    });
    return order.map((name) => ({ name, steps: byThread.get(name) }));
  }, [timeline]);

  /* Reveal timeline steps one-by-one for presentation */
  useEffect(() => {
    if (!result) return undefined;
    setVisibleCount(0);
    let i = 0;
    revealRef.current = setInterval(() => {
      i += 1;
      setVisibleCount(i);
      if (i >= (result.timeline?.length || 0)) clearInterval(revealRef.current);
    }, 320);
    return () => clearInterval(revealRef.current);
  }, [result]);

  async function handleRun(strat) {
    setStrategy(strat);
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await runDeadlock(strat);
      setResult(data);
      setRanStrategy(strat);
    } catch (err) {
      setError(err?.isBackendDown ? 'backend-down' : err.message || 'Deadlock run failed.');
    } finally {
      setLoading(false);
    }
  }

  function replay() {
    if (revealRef.current) clearInterval(revealRef.current);
    let i = 0;
    setVisibleCount(0);
    revealRef.current = setInterval(() => {
      i += 1;
      setVisibleCount(i);
      if (i >= timeline.length) clearInterval(revealRef.current);
    }, 320);
  }

  const active = STRATEGIES.find((s) => s.key === (ranStrategy || strategy));

  return (
    <div className="animate-fadeup">
      <h1 className="flex items-center gap-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
        <FlaskConical className="h-8 w-8 text-accentbright" /> Deadlock Lab
      </h1>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-400">
        Two clerks need to move a passenger&apos;s seat between coaches — and every move needs <strong className="text-slate-200">both</strong> coach
        locks. Watch what happens with three different locking strategies.
      </p>

      {backendUp === false && <div className="mt-4"><BackendDownBanner compact /></div>}
      {error === 'backend-down' && backendUp !== false && <div className="mt-4"><BackendDownBanner compact /></div>}
      {error && error !== 'backend-down' && (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <XCircle className="h-5 w-5 shrink-0 text-red-400" /> <span>{error}</span>
        </div>
      )}

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* Diagram + controls */}
        <section className="rounded-2xl border border-line bg-panel p-6">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <Lock className="h-4 w-4 text-accentbright" />
            Two clerks · two coach locks · one passenger to move
          </h2>
          <div className="mt-4 rounded-xl bg-ink/70 p-3 ring-1 ring-line">
            <Diagram strategy={strategy} />
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2">
            {STRATEGIES.map((s) => (
              <button
                key={s.key}
                type="button"
                disabled={loading}
                onClick={() => { setStrategy(s.key); handleRun(s.key); }}
                className={`rounded-xl border px-3 py-3 font-mono text-sm font-bold transition-colors disabled:opacity-50 ${
                  strategy === s.key ? s.active : s.color
                }`}
              >
                {loading && strategy === s.key ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : (
                  <span className="inline-flex items-center gap-1.5"><Play className="h-3.5 w-3.5" />{s.label}</span>
                )}
              </button>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-line bg-panel2 px-4 py-3">
            <p className="font-mono text-sm font-bold text-white">{strategy} — {STRATEGIES.find((s) => s.key === strategy)?.title}</p>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
              {STRATEGIES.find((s) => s.key === strategy)?.desc}
            </p>
          </div>

          {/* Result verdict */}
          {result && (
            <div className={`mt-4 rounded-xl border-2 px-5 py-4 animate-fadeup ${
              result.deadlocked ? 'border-red-500 bg-red-600/15' : 'border-emerald-500/60 bg-emerald-500/10'
            }`}>
              {result.deadlocked ? (
                <>
                  <p className="flex items-center gap-2.5 text-lg font-extrabold text-red-200">
                    <Siren className="h-6 w-6 text-red-400 shrink-0" /> DEADLOCK DETECTED
                  </p>
                  <p className="mt-1.5 text-sm text-red-200/85">
                    Stuck threads:{' '}
                    <span className="font-mono font-bold">{(result.stuckThreads || []).join(', ') || '—'}</span>{' '}
                    — each clerk holds one lock and waits forever for the other. The watchdog interrupted them to break the cycle.
                  </p>
                </>
              ) : (
                <>
                  <p className="flex items-center gap-2.5 text-lg font-extrabold text-emerald-200">
                    <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0" /> No deadlock — transfer completed
                  </p>
                  <p className="mt-1.5 text-sm text-emerald-200/85">
                    Both clerks finished. <span className="font-semibold">Resolved by:</span>{' '}
                    <span className="font-mono">{result.resolvedBy}</span>
                  </p>
                </>
              )}
              {result.resolvedBy && result.deadlocked && (
                <p className="mt-1.5 text-sm text-red-200/85">
                  <span className="font-semibold">Resolved by:</span> <span className="font-mono">{result.resolvedBy}</span>
                </p>
              )}
            </div>
          )}

          {ranStrategy && active && ranStrategy !== 'NAIVE' && result && !result.deadlocked && (
            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-slate-500">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" />
              {active.key === 'ORDERED'
                ? 'With a fixed global order a cycle is mathematically impossible — this is the standard fix for lock-ordering deadlocks.'
                : 'tryLock gives up before waiting forever; random back-off stops both clerks retrying in lock-step (livelock).'}
            </p>
          )}
        </section>

        {/* Timeline */}
        <section className="rounded-2xl border border-line bg-panel p-6" aria-label="Deadlock timeline">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-sm font-bold text-white">Step-by-step timeline <span className="font-mono text-xs font-normal text-slate-500">(per thread)</span></h2>
            {result && (
              <>
                <button
                  type="button"
                  onClick={replay}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-panel2"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Replay
                </button>
                <button
                  type="button"
                  onClick={() => { clearInterval(revealRef.current); setVisibleCount(timeline.length); }}
                  className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-panel2"
                >
                  Show all
                </button>
              </>
            )}
          </div>

          {!result && !loading && (
            <div className="mt-6 rounded-xl border border-dashed border-line px-6 py-12 text-center">
              <FlaskConical className="mx-auto h-9 w-9 text-slate-600" />
              <p className="mt-3 font-semibold text-white">Pick a strategy to run the experiment</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
                Start with <span className="font-mono font-bold text-red-300">NAIVE</span> to freeze both clerks,
                then try <span className="font-mono font-bold text-teal-300">ORDERED</span> or{' '}
                <span className="font-mono font-bold text-sky-300">TRYLOCK</span> to watch the same job complete.
              </p>
            </div>
          )}

          {loading && (
            <div className="mt-6 flex flex-col items-center rounded-xl border border-line px-6 py-12 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-accentbright" />
              <p className="mt-3 text-sm text-slate-300">
                Running <span className="font-mono font-bold text-white">{strategy}</span>…
                {strategy === 'NAIVE' && ' waiting for the watchdog to detect the deadlock.'}
              </p>
            </div>
          )}

          {result && threads.length > 0 && (
            <div className={`mt-5 grid gap-4 ${threads.length > 2 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
              {threads.map(({ name, steps }) => {
                const isStuck = stuck.has(name);
                const visibleSteps = steps.filter((s) => s.idx < visibleCount);
                return (
                  <div key={name} className={`rounded-xl border p-3.5 ${isStuck ? 'border-red-500/70 bg-red-500/10' : 'border-line bg-ink/50'}`}>
                    <p className="flex flex-wrap items-center gap-2">
                      <span className={`h-2.5 w-2.5 rounded-full ${isStuck ? 'bg-red-500' : name === 'watchdog' ? 'bg-amber-400' : 'bg-teal-400'}`} />
                      <span className="font-mono text-sm font-bold text-white">{name}</span>
                      {isStuck && (
                        <span className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                          <Siren className="h-3 w-3" /> Deadlock detected
                        </span>
                      )}
                    </p>
                    <ol className="relative mt-4 space-y-3 border-l-2 border-line pl-4 ml-1">
                      {visibleSteps.map((step) => (
                        <li key={step.idx} className="relative animate-fadeup">
                          <span className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ring-2 ring-ink ${
                            isStuck ? 'bg-red-500' : name === 'watchdog' ? 'bg-amber-400' : step.action.includes('moved') ? 'bg-emerald-400' : 'bg-teal-400'
                          }`} />
                          <p className={`text-[13px] leading-snug ${isStuck && step.action.toLowerCase().includes('request') ? 'text-red-200 font-semibold' : 'text-slate-200'}`}>
                            {step.action}
                          </p>
                          <p className="mt-0.5 font-mono text-[10px] text-slate-500">step #{step.idx + 1} · {fmtClock(step.timestamp)}</p>
                        </li>
                      ))}
                      {visibleSteps.length === 0 && <li className="text-xs text-slate-600">waiting…</li>}
                    </ol>
                    {isStuck && result.deadlocked && (
                      <p className="mt-3 rounded-lg bg-red-600/25 px-3 py-2 text-[11px] font-bold text-red-100">
                        STUCK — holding one lock, waiting forever for the other.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {result && (
            <p className="mt-4 font-mono text-[11px] text-slate-500">
              {timeline.length} steps total · revealing {Math.min(visibleCount, timeline.length)} ·{' '}
              {result.deadlocked ? 'watchdog interrupted the stuck clerks (lockInterruptibly)' : `resolved by: ${result.resolvedBy}`}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
