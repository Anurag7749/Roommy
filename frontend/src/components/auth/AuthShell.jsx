import { Link } from 'react-router-dom';
import { CheckCircleIcon, Logo, LogoMark, ShieldIcon } from '../ui';

const BRAND_POINTS = [
  'Compatibility-first matching across lifestyle, routine, budget & timeline',
  'Exact addresses, schedules, email & phone stay hidden by default',
  'Private chat unlocks only after mutual connection acceptance',
];

export default function AuthShell({ title, subtitle, footer = null, children }) {
  return (
    <div className="min-h-screen bg-canvas grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand Panel (desktop) */}
      <aside className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-navy text-white p-12 flex-col justify-between">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-accent/30 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-sky-400/20 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <LogoMark size={38} />
            <div className="leading-none">
              <span className="block text-lg font-extrabold tracking-tight text-white">ROOMMY</span>
              <span className="mt-1 block text-xs text-slate-300">Find your compatible roommate.</span>
            </div>
          </Link>
        </div>

        <div className="relative space-y-6 max-w-md">
          <h2 className="text-3xl font-bold leading-tight tracking-tight text-white">
            Your next home starts with the right people.
          </h2>
          <ul className="space-y-3 text-sm text-slate-200">
            {BRAND_POINTS.map((point) => (
              <li key={point} className="flex items-start gap-2.5">
                <CheckCircleIcon size={17} className="mt-0.5 text-indigo-300" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center gap-2 text-xs text-slate-300">
          <ShieldIcon size={15} className="text-indigo-300" />
          <span>18+ only · Secure HttpOnly session cookies · Zero property listings</span>
        </div>
      </aside>

      {/* Right Form Panel */}
      <div className="lg:col-span-7 flex flex-col justify-center items-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex justify-center">
            <Link to="/">
              <Logo showTagline size={34} />
            </Link>
          </div>

          <div className="rounded-card border border-border bg-surface p-6 sm:p-8 shadow-card rm-animate-scale">
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-navy">{title}</h1>
              {subtitle ? <p className="text-sm text-ink-secondary">{subtitle}</p> : null}
            </div>

            <div className="mt-6">{children}</div>
          </div>

          {footer ? <div className="text-center text-sm text-ink-secondary">{footer}</div> : null}

          <p className="text-center text-[11px] text-ink-muted">
            <Link to="/" className="hover:text-navy underline underline-offset-2">
              Back to ROOMMY home
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
