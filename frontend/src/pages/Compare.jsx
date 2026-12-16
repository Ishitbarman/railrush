import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowLeftRight, CheckCircle2, Crown, Loader2, Play, XCircle,
} from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { compareModes } from '../api';
import { DEFAULT_PARAMS, MODE_SHORT, toRequestBody } from '../data';
import { ParamForm } from '../components/ParamForm';
import BackendDownBanner from '../components/BackendDownBanner';
import { useBackendStatus } from '../components/Layout';

const MODE_COLORS = {
  UNSAFE: '#ef4444',
  SYNCHRONIZED: '#38bdf8',
  REENTRANT_LOCK: '#a78bfa',
  ATOMIC: '#14b8a6',
};

const fmt = (v, d = 0) =>
  v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: d, minimumFractionDigits: d });

function MetricBar({ title, unit, data, dataKey, digits = 0 }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-5">
      <h3 className="text-sm font-bold text-white">{title} <span className="font-mono text-xs font-normal text-slate-500">({unit})</span></h3>
      <div className="mt-3 h-[210px]">
        {data.length ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 5, right: 8, bottom: 0, left: -8 }}>
              <CartesianGrid stroke="#1c314d" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="short" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={{ stroke: '#1c314d' }} interval={0} />
              <YAxis tick={{ fill: '#64748b', fontSize: 11 }} allowDecimals={false} tickFormatter={(v) => fmt(v, digits)} />
              <Tooltip
                cursor={{ fill: 'rgba(45,212,191,0.06)' }}
                contentStyle={{ background: '#071120', border: '1px solid #1c314d', borderRadius: 10, fontSize: 12 }}
                formatter={(value, name) => [`${fmt(value, digits)} ${unit}`, name]}
              />
              <Bar dataKey={dataKey} name={title} radius={[6, 6, 0, 0]} maxBarSize={56}>
                {data.map((d) => (
                  <Cell key={d.mode} fill={MODE_COLORS[d.mode] || '#14b8a6'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="flex h-full items-center justify-center text-sm text-slate-500">No results yet.</p>
        )}
      </div>
    </div>
  );
}

export default function Compare() {
  const { backendUp } = useBackendStatus();
  // Mode field is unused by /api/compare (it runs all four) — param form excludes the selector.
  const [params, setParams] = useState({ ...DEFAULT_PARAMS, mode: 'UNSAFE' });
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading) return undefined;
    const started = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - started), 200);
    return () => clearInterval(id);
  }, [loading]);

  async function handleRun() {
    setLoading(true);
    setElapsed(0);
    setError('');
    try {
      const body = toRequestBody(params, { includeMode: false });
      // Backend ignores `mode` here: all four modes run with these settings.
      const reports = await compareModes({ ...body, mode: 'UNSAFE' });
      setResults(Array.isArray(reports) ? reports : []);
      if (!reports?.length) setError('The backend returned no comparison results.');
    } catch (err) {
      setError(err?.isBackendDown ? 'backend-down' : err.message || 'Comparison failed.');
    } finally {
      setLoading(false);
    }
  }

  const chartData = useMemo(
    () =>
      results.map((r) => ({
        mode: r.mode,
        short: MODE_SHORT[r.mode] || r.mode,
        totalTimeMs: r.metrics?.totalTimeMs ?? 0,
        throughput: Math.round((r.metrics?.throughput ?? 0) * 10) / 10,
        overbookedCount: r.metrics?.overbookedCount ?? r.integrity?.overbookedCount ?? 0,
        avgQueueWaitMs: Math.round((r.metrics?.avgQueueWaitMs ?? 0) * 10) / 10,
      })),
    [results],
  );

  const takeaway = useMemo(() => {
    if (!results.length) return null;
    const safe = results.filter((r) => r.mode !== 'UNSAFE');
    const unsafe = results.find((r) => r.mode === 'UNSAFE');
    const fastestSafe = [...safe].sort((a, b) => (a.metrics?.totalTimeMs ?? Infinity) - (b.metrics?.totalTimeMs ?? Infinity))[0];
    const slowestSafe = [...safe].sort((a, b) => (b.metrics?.totalTimeMs ?? 0) - (a.metrics?.totalTimeMs ?? 0))[0];
    if (!fastestSafe) return null;
    const fm = fastestSafe.metrics || {};
    const lines = [];
    lines.push(
      `Fastest safe mode: ${MODE_SHORT[fastestSafe.mode] || fastestSafe.mode} — ${fmt(fm.totalTimeMs)} ms at ${fmt(fm.throughput, 1)} bookings/s.`,
    );
    if (slowestSafe && slowestSafe.mode !== fastestSafe.mode) {
      const diff = (slowestSafe.metrics?.totalTimeMs ?? 0) - (fm.totalTimeMs ?? 0);
      if (diff > 0) lines.push(`That's ${fmt(diff)} ms quicker than the slowest safe mode (${MODE_SHORT[slowestSafe.mode]}).`);
    }
    if (unsafe) {
      const ob = unsafe.metrics?.overbookedCount ?? 0;
      if (ob > 0) {
        lines.push(`UNSAFE overbooked by ${fmt(ob)} ticket(s) — it was fast because skipping the lock is fast, right up until it sells seats that don't exist.`);
      } else {
        lines.push('UNSAFE happened to stay clean this run — the race is intermittent, which is exactly what makes it dangerous.');
      }
    }
    return lines.join(' ');
  }, [results]);

  const minSafeTime = useMemo(() => {
    const times = results.filter((r) => r.mode !== 'UNSAFE').map((r) => r.metrics?.totalTimeMs ?? Infinity);
    return times.length ? Math.min(...times) : null;
  }, [results]);

  return (
    <div className="animate-fadeup">
      <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Compare Modes</h1>
      <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-400">
        Same rush, four engines. One click runs all four seat-inventory strategies back-to-back with identical
        parameters — the only thing that changes is how the seat table is protected.
      </p>

      {backendUp === false && <div className="mt-4"><BackendDownBanner compact /></div>}
      {error === 'backend-down' && backendUp !== false && <div className="mt-4"><BackendDownBanner compact /></div>}
      {error && error !== 'backend-down' && (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          <XCircle className="h-5 w-5 shrink-0 text-red-400" /> <span>{error}</span>
        </div>
      )}

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[330px_minmax(0,1fr)]">
        <aside className="rounded-2xl border border-line bg-panel p-5 lg:sticky lg:top-24">
          <ParamForm params={params} onChange={setParams} disabled={loading} />
          <button
            type="button"
            onClick={handleRun}
            disabled={loading}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-bold text-emerald-950 hover:bg-accentbright disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 transition-colors"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {loading ? `Running all 4 modes… ${(elapsed / 1000).toFixed(1)}s` : 'Run all 4 modes'}
          </button>
          <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            Runs synchronously on the backend, one mode after another. At speed 1× with 500 users this can take
            several seconds — crank up the speed multiplier for a snappy demo.
          </p>
        </aside>

        <div className="min-w-0 space-y-5">
          {loading && (
            <div className="rounded-2xl border border-line bg-panel px-6 py-10 text-center">
              <Loader2 className="mx-auto h-8 w-8 animate-spin text-accentbright" />
              <p className="mt-3 font-semibold text-white">The four rushes are running back-to-back…</p>
              <p className="mt-1 font-mono text-sm text-slate-400">{(elapsed / 1000).toFixed(1)}s elapsed — UNSAFE → SYNCHRONIZED → REENTRANT_LOCK → ATOMIC</p>
            </div>
          )}

          {!loading && results.length === 0 && (
            <div className="rounded-2xl border border-dashed border-line bg-panel px-6 py-12 text-center">
              <ArrowLeftRight className="mx-auto h-10 w-10 text-slate-600" />
              <p className="mt-3 font-semibold text-white">No comparison yet</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
                Set the rush parameters on the left and press <strong className="text-teal-300">Run all 4 modes</strong> —
                times, throughput, overbooking and wait charts will appear here.
              </p>
            </div>
          )}

          {takeaway && !loading && (
            <div className="rounded-2xl border border-accent/40 bg-accent/10 px-6 py-4 animate-fadeup">
              <p className="flex items-start gap-2.5 text-sm leading-relaxed text-teal-100">
                <Crown className="mt-0.5 h-5 w-5 shrink-0 text-accentbright" />
                <span><strong>Takeaway:</strong> {takeaway}</span>
              </p>
            </div>
          )}

          {results.length > 0 && (
            <>
              {/* Table */}
              <section className="overflow-x-auto rounded-2xl border border-line bg-panel" aria-label="Comparison table">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line bg-panel2 text-xs uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3 font-semibold">Mode</th>
                      <th className="px-4 py-3 font-semibold">Time (ms)</th>
                      <th className="px-4 py-3 font-semibold">Throughput (/s)</th>
                      <th className="px-4 py-3 font-semibold">Confirmed</th>
                      <th className="px-4 py-3 font-semibold">Waitlisted</th>
                      <th className="px-4 py-3 font-semibold">Overbooked</th>
                      <th className="px-4 py-3 font-semibold">Avg lock wait</th>
                      <th className="px-4 py-3 font-semibold">Avg queue wait</th>
                      <th className="px-4 py-3 font-semibold">Pay failures</th>
                      <th className="px-4 py-3 font-semibold">Integrity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((r) => {
                      const m = r.metrics || {};
                      const isUnsafe = r.mode === 'UNSAFE';
                      const isFastestSafe = !isUnsafe && m.totalTimeMs != null && m.totalTimeMs === minSafeTime;
                      const ob = m.overbookedCount ?? r.integrity?.overbookedCount ?? 0;
                      return (
                        <tr key={r.mode} className={`border-b border-line/60 last:border-0 ${isUnsafe ? 'bg-red-500/5' : ''}`}>
                          <td className="px-4 py-3">
                            <span className="flex items-center gap-2 font-semibold text-white">
                              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: MODE_COLORS[r.mode] || '#14b8a6' }} />
                              {MODE_SHORT[r.mode] || r.mode}
                              {isUnsafe && <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-red-300">buggy</span>}
                              {isFastestSafe && <span className="inline-flex items-center gap-1 rounded bg-accent/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-teal-200"><Crown className="h-3 w-3" /> fastest safe</span>}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500">{r.mode}</span>
                          </td>
                          <td className={`px-4 py-3 font-mono ${isFastestSafe ? 'font-bold text-teal-300' : 'text-slate-200'}`}>{fmt(m.totalTimeMs)}</td>
                          <td className="px-4 py-3 font-mono text-slate-200">{fmt(m.throughput, 1)}</td>
                          <td className="px-4 py-3 font-mono text-emerald-300">{fmt(m.confirmed)}</td>
                          <td className="px-4 py-3 font-mono text-slate-300">{fmt(m.waitlisted)}</td>
                          <td className={`px-4 py-3 font-mono font-bold ${ob > 0 ? 'text-red-400' : 'text-slate-400'}`}>{fmt(ob)}</td>
                          <td className="px-4 py-3 font-mono text-slate-300">{fmt(m.avgLockWaitMs, 2)} ms</td>
                          <td className="px-4 py-3 font-mono text-slate-300">{fmt(m.avgQueueWaitMs, 2)} ms</td>
                          <td className="px-4 py-3 font-mono text-slate-300">{fmt(m.paymentFailures)}</td>
                          <td className="px-4 py-3">
                            {r.integrity?.passed ? (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300"><CheckCircle2 className="h-4 w-4" /> Passed</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-300"><XCircle className="h-4 w-4" /> Failed</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>

              {/* Charts */}
              <div className="grid gap-5 xl:grid-cols-2">
                <MetricBar title="Total time" unit="ms" data={chartData} dataKey="totalTimeMs" />
                <MetricBar title="Throughput" unit="bookings/s" data={chartData} dataKey="throughput" digits={1} />
                <MetricBar title="Overbooked count" unit="tickets" data={chartData} dataKey="overbookedCount" />
                <MetricBar title="Average queue wait" unit="ms" data={chartData} dataKey="avgQueueWaitMs" digits={1} />
              </div>
              <p className="text-xs text-slate-500">
                Red = UNSAFE (the buggy baseline). A zero-height Overbooked bar is good news: that mode never sold a seat twice this run.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
