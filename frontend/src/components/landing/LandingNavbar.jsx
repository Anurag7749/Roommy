import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { CloseIcon, Logo, MenuIcon } from '../ui';

const NAV_LINKS = [
  { href: '#how-it-works', label: 'How it works' },
  { href: '#compatibility', label: 'Compatibility' },
  { href: '#groups', label: 'Groups' },
  { href: '#safety', label: 'Safety' },
  { href: '#faq', label: 'FAQ' },
];

export default function LandingNavbar() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-surface/90 backdrop-blur-md">
      <div className="rm-container flex h-16 items-center justify-between gap-4">
        <a href="#top" className="shrink-0 rounded-lg focus-visible:ring-2 focus-visible:ring-accent">
          <Logo size={34} />
        </a>

        <nav aria-label="Landing navigation" className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-control px-3 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-navy-soft hover:text-ink"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-2.5">
          {user ? (
            <Link
              to="/matches"
              className="inline-flex items-center justify-center rounded-control bg-navy px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-navy-hover"
            >
              Go to Discovery
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-control px-3.5 py-2 text-sm font-medium text-ink-secondary transition-colors hover:bg-navy-soft hover:text-ink"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center justify-center rounded-control bg-navy px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-navy-hover"
              >
                Find My Roommate
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="md:hidden inline-flex items-center justify-center rounded-control border border-border-strong bg-surface p-2 text-ink"
        >
          {open ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
        </button>
      </div>

      {open ? (
        <div className="md:hidden border-t border-border bg-surface px-4 py-4 space-y-3 shadow-popover rm-animate-fade">
          <nav className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-control px-3 py-2 text-sm font-medium text-ink-secondary hover:bg-navy-soft hover:text-ink"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="pt-3 border-t border-border flex flex-col gap-2">
            {user ? (
              <Link
                to="/matches"
                onClick={() => setOpen(false)}
                className="inline-flex items-center justify-center rounded-control bg-navy px-4 py-2.5 text-sm font-semibold text-white"
              >
                Go to Discovery
              </Link>
            ) : (
              <>
                <Link
                  to="/register"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center justify-center rounded-control bg-navy px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Find My Roommate
                </Link>
                <Link
                  to="/login"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center justify-center rounded-control border border-border-strong px-4 py-2.5 text-sm font-medium text-ink"
                >
                  Sign in
                </Link>
              </>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}
