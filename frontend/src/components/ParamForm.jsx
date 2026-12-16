import { Bug, CheckCircle2, RotateCcw } from 'lucide-react';
import { PARAM_DEFS, DEFAULT_PARAMS, MODE_SHORT } from '../data';

/** Mode radio cards. UNSAFE is deliberately dressed up as the buggy one. */
export function ModeSelector({ modes, value, onChange, disabled }) {
  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="text-xs font-semibold uppercase tracking-wider text-slate-400">
        Booking mode — seat inventory strategy
      </legend>
      <div className="space-y-2">
        {modes.map((m) => {
          const key = m.mode ?? m;
          const desc = m.description ?? '';
          const selected = key === value;
          const isUnsafe = key === 'UNSAFE';
          return (
            <label
              key={key}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-all ${
                selected
                  ? isUnsafe
                    ? 'border-red-500/60 bg-red-500/10'
                    : 'border-accent/60 bg-accent/10'
                  : 'border-line bg-panel2 hover:border-slate-500/60'
              } ${disabled ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              <input
                type="radio"
                name="booking-mode"
                value={key}
                checked={selected}
                disabled={disabled}
                onChange={() => onChange(key)}
                className="mt-1 accent-teal-400"
              />
              <span className="flex-1 min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold text-white">{MODE_SHORT[key] || key}</span>
                  <span className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${isUnsafe ? 'bg-red-500/20 text-red-300' : 'bg-accent/15 text-accentbright'}`}>
                    {key}
                  </span>
                  {isUnsafe && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      <Bug className="h-3 w-3" /> Buggy — race condition
                    </span>
                  )}
                </span>
                {desc && <span className="mt-1 block text-xs leading-relaxed text-slate-400">{desc}</span>}
              </span>
              {selected && !isUnsafe && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accentbright" />}
              {selected && isUnsafe && <Bug className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function fillPercent(def, value) {
  const v = Number(value);
  if (!Number.isFinite(v)) return 0;
  return Math.min(100, Math.max(0, ((v - def.min) / (def.max - def.min)) * 100));
}

export function numberFromInput(raw, def) {
  if (raw === '' || raw == null) return def.min;
  const v = Number(raw);
  if (!Number.isFinite(v)) return def.min;
  return Math.min(def.max, Math.max(def.min, v));
}

/** Sliders + number inputs for every simulation parameter. */
export function ParamForm({ params, onChange, disabled }) {
  const set = (key, value) => onChange({ ...params, [key]: value });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Parameters</h3>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange({ ...DEFAULT_PARAMS, mode: params.mode })}
          className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs text-slate-300 hover:bg-panel2 disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset defaults
        </button>
      </div>

      {PARAM_DEFS.map((def) => {
        const value = params[def.key] ?? DEFAULT_PARAMS[def.key];
        const isFloat = def.step < 1;
        return (
          <div key={def.key}>
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={`param-${def.key}`} className="text-sm font-medium text-slate-200">
                {def.label}
              </label>
              <span className="font-mono text-sm font-bold text-accentbright">{def.format(value)}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-3">
              <input
                id={`param-${def.key}`}
                type="range"
                min={def.min}
                max={def.max}
                step={def.step}
                value={value}
                disabled={disabled}
                onChange={(e) => set(def.key, isFloat ? Number(e.target.value) : Math.round(Number(e.target.value)))}
                className="flex-1"
                style={{ '--fill': `${fillPercent(def, value)}%` }}
                aria-label={def.label}
              />
              <input
                type="number"
                min={def.min}
                max={def.max}
                step={def.step}
                value={value}
                disabled={disabled}
                onChange={(e) => {
                  const raw = e.target.value;
                  set(def.key, raw === '' ? '' : Number(raw));
                }}
                onBlur={(e) => set(def.key, numberFromInput(e.target.value, def))}
                className="w-[72px] rounded-lg border border-line bg-ink px-2 py-1.5 text-center font-mono text-sm text-white disabled:opacity-50"
                aria-label={`${def.label} value`}
              />
            </div>
            <p className="mt-1 text-[11px] leading-snug text-slate-500">{def.help}</p>
          </div>
        );
      })}
    </div>
  );
}
