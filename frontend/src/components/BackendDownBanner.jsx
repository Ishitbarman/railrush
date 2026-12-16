import { Link } from 'react-router-dom';
import { ServerOff } from 'lucide-react';
import { API_BASE } from '../config';
import { useBackendStatus } from './Layout';

/** Friendly full-width banner shown instead of a blank/broken page when the backend is down. */
export default function BackendDownBanner({ compact = false, onRetry }) {
  const { recheck } = useBackendStatus();
  const retry = () => {
    recheck();
    onRetry?.();
  };

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
        <ServerOff className="h-5 w-5 text-red-400 shrink-0" />
        <span>
          <strong>Backend unreachable.</strong> Start the backend on port 8080 (
          <span className="font-mono text-xs">{API_BASE}</span>), then retry.
        </span>
        <button onClick={retry} className="ml-auto rounded-lg bg-red-500/20 px-3 py-1.5 text-xs font-semibold text-red-100 hover:bg-red-500/30">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl rounded-2xl border border-red-500/40 bg-panel px-6 py-8 text-center animate-fadeup">
      <ServerOff className="mx-auto h-10 w-10 text-red-400" />
      <h2 className="mt-3 text-xl font-bold text-white">The backend isn&apos;t running</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">
        RailRush shows live data from the Java backend on port <strong className="text-slate-200">8080</strong>.
        Start it first, then come back — this page will pick it up automatically.
      </p>
      <pre className="mt-4 rounded-lg bg-ink px-4 py-3 text-left font-mono text-xs text-teal-200 overflow-x-auto">
{`# in the backend/ folder
mvn spring-boot:run
# API base: ${API_BASE}`}
      </pre>
      <div className="mt-5 flex items-center justify-center gap-3">
        <button
          onClick={retry}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-accentbright transition-colors"
        >
          Retry connection
        </button>
        <Link to="/" className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-slate-300 hover:bg-panel2">
          Back to Home
        </Link>
      </div>
    </div>
  );
}
