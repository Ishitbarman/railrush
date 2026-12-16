import { Link } from 'react-router-dom';
import {
  Activity, ArrowLeftRight, ArrowRight, Atom, BellRing, CalendarClock, ClipboardList,
  FlaskConical, LayoutGrid, ListOrdered, Lock, LockKeyhole, Play, Radar, Rows3,
  ScanSearch, ShieldCheck, Timer, Users, Zap,
} from 'lucide-react';

const TOOLS = [
  {
    to: '/simulate',
    icon: Activity,
    title: 'Live Simulation',
    tag: 'The main event',
    desc: 'Start the 10:00 AM rush and watch 500 user threads fight over 100 seats — seat map, payment queue, semaphore lights and a live event log, all streaming in real time.',
    cta: 'Open the control room',
  },
  {
    to: '/compare',
    icon: ArrowLeftRight,
    title: 'Compare Modes',
    tag: 'Same rush, four engines',
    desc: 'Run UNSAFE, SYNCHRONIZED, REENTRANT_LOCK and ATOMIC on identical settings and compare time, throughput, overbooking and wait times side by side.',
    cta: 'Run all four modes',
  },
  {
    to: '/deadlock',
    icon: FlaskConical,
    title: 'Deadlock Lab',
    tag: 'When nobody can move',
    desc: 'Two clerks, two coach locks, one circular wait. Trigger a real deadlock and watch the watchdog detect it — then see ORDERED and TRYLOCK prevent it.',
    cta: 'Enter the lab',
  },
];

const CONCEPTS = [
  { icon: LayoutGrid, name: 'ExecutorService', desc: 'Fixed thread pools run the user rush and the payment workers — no thread is ever created by hand in the hot path.' },
  { icon: Play, name: 'CountDownLatch', desc: 'The start gate: every thread waits, then the latch hits zero and 500 users rush in at exactly the same instant.' },
  { icon: Rows3, name: 'BlockingQueue', desc: 'A bounded queue between booking and payment. Producers block when it is full; workers block when it is empty.' },
  { icon: LockKeyhole, name: 'Semaphore', desc: 'Limits simultaneous payments at the gateway — only N permits exist, everyone else waits for one to free up.' },
  { icon: Lock, name: 'ReentrantLock', desc: 'A fair, timeout-aware lock around the seat table, so a stuck user can tryLock, give up, and join the waitlist.' },
  { icon: Atom, name: 'AtomicInteger', desc: 'Lock-free seat counter: compareAndSet loops claim a seat without any thread ever blocking on a monitor.' },
  { icon: Timer, name: 'ScheduledExecutorService', desc: 'Powers the hold-expiry timer and the 250 ms stats ticker that streams live counters to your browser.' },
  { icon: Zap, name: 'CompletableFuture', desc: 'Chains async payment outcomes and confirmation notifications without callbacks piling up.' },
  { icon: ShieldCheck, name: 'ReadWriteLock', desc: 'Many threads may read seat availability at once; only one writer updates it — reads never queue behind reads.' },
  { icon: Radar, name: 'Deadlock detection', desc: 'The JVM ThreadMXBean finds lock cycles and the watchdog frees stuck clerks via interruption.' },
];

const MINI_SEATS = [
  'free', 'free', 'held', 'free', 'booked', 'free', 'held', 'booked', 'free', 'free',
  'booked', 'held', 'free', 'double', 'free', 'booked', 'free', 'held', 'free', 'booked',
];

const seatClass = {
  free: 'bg-slate-700/70 ring-slate-600',
  held: 'bg-amber-400 animate-pulse-soft ring-amber-300',
  booked: 'bg-emerald-500 ring-emerald-400',
  double: 'bg-red-500 ring-red-400',
};

export default function Home() {
  return (
    <div className="animate-fadeup">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-line bg-panel px-6 py-10 sm:px-10 sm:py-14">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative grid gap-10 lg:grid-cols-[1.35fr_1fr] lg:items-center">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.2em] text-accentbright">
              <span className="h-2 w-2 rounded-full bg-accentbright animate-blink" />
              Tatkal booking · live simulation
            </p>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
              10:00 AM.{' '}
              <span className="text-accentbright">500 users.</span>{' '}
              100 seats. Who gets in?
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              When Tatkal bookings open, hundreds of threads hit the same seat inventory at the exact same
              moment. If the check &ldquo;is a seat free?&rdquo; and the update &ldquo;give it to me&rdquo; are
              not one atomic step, two users can both see the seat as free — and both be sold it. RailRush is a
              working Java simulator of that rush: pick a concurrency strategy, throw the crowd at it, and watch
              the race condition happen (or not) seat by seat.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/simulate"
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-emerald-950 shadow-lg shadow-accent/20 hover:bg-accentbright transition-colors"
              >
                <Play className="h-4 w-4" /> Run the live simulation
              </Link>
              <Link
                to="/deadlock"
                className="inline-flex items-center gap-2 rounded-xl border border-line bg-panel2 px-5 py-3 text-sm font-semibold text-slate-200 hover:border-slate-500 transition-colors"
              >
                <FlaskConical className="h-4 w-4 text-accentbright" /> Try the Deadlock Lab
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5 text-accentbright" /> gate opens 10:00:00.000</span>
              <span className="inline-flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-accentbright" /> 1 user = 1 task</span>
              <span className="inline-flex items-center gap-1.5"><ScanSearch className="h-3.5 w-3.5 text-accentbright" /> integrity check at the end</span>
            </div>
          </div>

          {/* Mini seat-map teaser */}
          <div className="rounded-2xl border border-line bg-ink/70 p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-widest text-slate-400">Coach S4 · live</span>
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> streaming
              </span>
            </div>
            <div className="mt-4 grid grid-cols-5 gap-2" aria-hidden="true">
              {MINI_SEATS.map((s, i) => (
                <span
                  key={i}
                  className={`flex h-9 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white ring-1 ${seatClass[s]}`}
                  style={{ animationDelay: `${(i % 5) * 0.12}s` }}
                >
                  {i + 1}
                </span>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-slate-700 ring-1 ring-slate-600" /> Free</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-amber-400" /> Held</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-emerald-500" /> Booked</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded bg-red-500" /> Double-booked</span>
            </div>
            <p className="mt-4 font-mono text-[11px] leading-relaxed text-slate-500">
              <span className="text-teal-300">user-042</span> holding seat 3…{' '}
              <span className="text-amber-300">payment-worker-2</span> paying…
            </p>
          </div>
        </div>
      </section>

      {/* The race in one snippet */}
      <section className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-panel p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <BellRing className="h-5 w-5 text-accentbright" /> Why seats get sold twice
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">
            Two users can pass the availability check at the same time, before either one records the hold. Both
            walk away with the same seat — that gap between <em>check</em> and <em>act</em> is the race condition.
            Every safe mode in RailRush closes that gap differently: a monitor lock, a fair ReentrantLock, or a
            lock-free CAS loop.
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-ink p-6 font-mono text-[13px] leading-relaxed overflow-x-auto">
          <p className="text-slate-500">{'// the bug, in four lines'}</p>
          <p><span className="text-teal-300">if</span> <span className="text-slate-200">(seatsLeft &gt; 0)</span> <span className="text-slate-500">{'{   // thread A ✓   thread B ✓'}</span></p>
          <p className="pl-4 text-slate-200">seatsLeft--; <span className="text-slate-500">{'// both decrement the same seat'}</span></p>
          <p className="text-slate-200">{'}'}</p>
          <p className="mt-2 text-red-300">{'// → OVERBOOKED. Run UNSAFE mode to see it live.'}</p>
        </div>
      </section>

      {/* Tool cards */}
      <section className="mt-10">
        <h2 className="text-xl font-bold text-white">Three ways to play</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {TOOLS.map(({ to, icon: Icon, title, tag, desc, cta }) => (
            <Link
              key={to}
              to={to}
              className="group flex flex-col rounded-2xl border border-line bg-panel p-6 transition-all hover:border-accent/50 hover:bg-panel2"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/15 text-accentbright ring-1 ring-accent/30">
                <Icon className="h-6 w-6" />
              </span>
              <span className="mt-4 font-mono text-[11px] uppercase tracking-widest text-teal-400">{tag}</span>
              <span className="mt-1 text-lg font-bold text-white">{title}</span>
              <span className="mt-2 flex-1 text-sm leading-relaxed text-slate-400">{desc}</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-accentbright">
                {cta} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Concepts */}
      <section className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Concepts used</h2>
            <p className="mt-1 text-sm text-slate-400">Every tool in the Java <span className="font-mono text-teal-300">java.util.concurrent</span> toolbox, doing a real job.</p>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-500">
            <ListOrdered className="h-4 w-4" /> 10 concepts · 1 rush hour
          </span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {CONCEPTS.map(({ icon: Icon, name, desc }) => (
            <div key={name} className="rounded-xl border border-line bg-panel p-4 hover:border-accent/40 transition-colors">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent/10 text-accentbright ring-1 ring-accent/25">
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 font-mono text-sm font-bold text-white">{name}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{desc}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
          <ClipboardList className="h-4 w-4 text-accentbright shrink-0" />
          Tip for the demo: run UNSAFE first and watch the seat map turn red — then rerun the identical rush in ATOMIC mode and show a clean integrity check.
        </p>
      </section>
    </div>
  );
}
