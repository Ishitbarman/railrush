import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Activity, ArrowLeftRight, FlaskConical, Home, Server, ServerOff, TrainFront } from 'lucide-react';
import { pingBackend } from '../api';

export const BackendStatusContext = createContext({ backendUp: null, recheck: () => {} });
export const useBackendStatus = () => useContext(BackendStatusContext);

const NAV = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/simulate', label: 'Live Simulation', icon: Activity },
  { to: '/compare', label: 'Compare Modes', icon: ArrowLeftRight },
  { to: '/deadlock', label: 'Deadlock Lab', icon: FlaskConical },
];

function useBackendProbe() {
  const [backendUp, setBackendUp] = useState(null); // null = unknown/checking
  const abortRef = useRef(null);

  const recheck = useCallback(async () => {
    abortRef.current?.abort?.();
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      await pingBackend(controller.signal);
      setBackendUp(true);
    } catch {
      setBackendUp(false);
    } finally {
      clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    recheck();
    const id = setInterval(recheck, 20000);
    return () => {
      clearInterval(id);
      abortRef.current?.abort?.();
    };
  }, [recheck]);

  return { backendUp, recheck };
}

function StatusPill({ backendUp, onRecheck }) {
  if (backendUp === null) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-line bg-panel px-3 py-1.5 text-xs text-slate-400">
        <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" /> Checking backend…
      </span>
    );
  }
  if (backendUp) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
        <Server className="h-3.5 w-3.5" /> Backend :8080 online
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onRecheck}
      title="Backend unreachable — click to retry"
      className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20 transition-colors"
    >
      <ServerOff className="h-3.5 w-3.5" /> Backend offline — retry
      <span className="h-2 w-2 rounded-full bg-red-400" />
    </button>
  );
}

export default function Layout() {
  const status = useBackendProbe();
  const { backendUp, recheck } = status;

  return (
    <BackendStatusContext.Provider value={status}>
      <div className="min-h-screen bg-ink bg-grid flex flex-col">
        <header className="sticky top-0 z-40 border-b border-line/80 bg-ink/90 backdrop-blur">
          <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
            <NavLink to="/" className="flex items-center gap-2.5 shrink-0">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/15 text-accentbright ring-1 ring-accent/40">
                <TrainFront className="h-5 w-5" />
              </span>
              <span className="leading-tight">
                <span className="block text-lg font-bold tracking-tight text-white">
                  Rail<span className="text-accentbright">Rush</span>
                </span>
                <span className="hidden sm:block text-[10px] uppercase tracking-[0.18em] text-slate-500">
                  Tatkal · Multithreading Simulator
                </span>
              </span>
            </NavLink>

            <nav className="flex flex-wrap items-center gap-1 sm:gap-2 sm:ml-4" aria-label="Primary">
              {NAV.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-accent/15 text-accentbright ring-1 ring-accent/40'
                        : 'text-slate-300 hover:bg-panel2 hover:text-white'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden md:inline">{label}</span>
                  <span className="md:hidden">{label.split(' ')[0]}</span>
                </NavLink>
              ))}
            </nav>

            <div className="ml-auto">
              <StatusPill backendUp={backendUp} onRecheck={recheck} />
            </div>
          </div>
        </header>

        <main className="flex-1 w-full mx-auto max-w-[1500px] px-4 py-6 sm:px-6">
          <Outlet />
        </main>

        <footer className="border-t border-line/80 py-4">
          <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-2 px-4 sm:px-6 text-xs text-slate-500">
            <span>RailRush — a Java multithreading visualiser</span>
            <span>Java Multithreading Project, JSS STU</span>
          </div>
        </footer>
      </div>
    </BackendStatusContext.Provider>
  );
}
