import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  AdminIcon,
  Badge,
  Card,
  ClockIcon,
  CloseIcon,
  CompassIcon,
  GroupIcon,
  HandshakeIcon,
  Logo,
  LogOutIcon,
  MenuIcon,
  MessageIcon,
  ShieldIcon,
  SlidersIcon,
  UserIcon,
} from './ui';

const PRIMARY_LINKS = [
  { to: '/matches', label: 'Discover', Icon: CompassIcon },
  { to: '/connections', label: 'Connections', Icon: HandshakeIcon },
  { to: '/chat', label: 'Chat', Icon: MessageIcon },
  { to: '/groups', label: 'Groups', Icon: GroupIcon },
];

const ACCOUNT_LINKS = [
  { to: '/profile', label: 'Profile', Icon: UserIcon },
  { to: '/preferences', label: 'Preferences', Icon: SlidersIcon },
  { to: '/schedule', label: 'Schedule', Icon: ClockIcon },
  { to: '/safety', label: 'Safety', Icon: ShieldIcon },
];

function navClass({ isActive }) {
  return `rm-nav-link ${isActive ? 'rm-nav-link-active' : ''}`.trim();
}

export default function Layout({ title, subtitle, wide = false, actions = null, children }) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  const isStaff = user && (user.role === 'MODERATOR' || user.role === 'ADMIN');
  const allAccountLinks = isStaff
    ? [...ACCOUNT_LINKS, { to: '/admin', label: 'Admin', Icon: AdminIcon }]
    : ACCOUNT_LINKS;

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    navigate('/login');
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-navy focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="rm-container flex h-16 items-center justify-between gap-4">
          <Link to="/matches" className="shrink-0 rounded-lg focus-visible:ring-2 focus-visible:ring-accent">
            <Logo size={34} />
          </Link>

          <nav aria-label="Primary navigation" className="hidden xl:flex items-center gap-1">
            {PRIMARY_LINKS.map(({ to, label, Icon }) => (
              <NavLink key={to} to={to} className={navClass}>
                <Icon size={16} />
                <span>{label}</span>
              </NavLink>
            ))}

            <span className="mx-2 h-5 w-px bg-border" aria-hidden="true" />

            {allAccountLinks.map(({ to, label, Icon }) => (
              <NavLink key={to} to={to} className={navClass}>
                <Icon size={16} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLogout}
              className="hidden xl:inline-flex items-center gap-1.5 rounded-control border border-border px-3 py-1.5 text-sm font-medium text-ink-secondary transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <LogOutIcon size={15} />
              <span>Sign out</span>
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="xl:hidden inline-flex items-center justify-center rounded-control border border-border-strong bg-surface p-2 text-ink transition-colors hover:bg-navy-soft"
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {menuOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            id="mobile-nav"
            aria-label="Mobile navigation"
            className="xl:hidden border-t border-border bg-surface px-4 py-4 space-y-4 shadow-popover rm-animate-fade"
          >
            <div className="space-y-1.5">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Explore
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {PRIMARY_LINKS.map(({ to, label, Icon }) => (
                  <NavLink key={to} to={to} onClick={() => setMenuOpen(false)} className={navClass}>
                    <Icon size={16} />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-border">
              <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                Account
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {allAccountLinks.map(({ to, label, Icon }) => (
                  <NavLink key={to} to={to} onClick={() => setMenuOpen(false)} className={navClass}>
                    <Icon size={16} />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-ink">{user?.email || ''}</p>
                {user?.role && user.role !== 'USER' ? (
                  <Badge variant="accent" className="mt-1">{user.role}</Badge>
                ) : null}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-control border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700"
              >
                <LogOutIcon size={14} />
                <span>Sign out</span>
              </button>
            </div>
          </nav>
        ) : null}
      </header>

      <main
        id="main-content"
        className={`flex-1 py-8 sm:py-10 ${wide ? 'rm-container-wide' : 'rm-container-narrow'}`}
      >
        <Card padding="lg">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="rm-heading-xl">{title}</h1>
                {user?.role && user.role !== 'USER' ? (
                  <Badge variant="accent">{user.role}</Badge>
                ) : null}
              </div>
              {subtitle ? <p className="rm-body-muted">{subtitle}</p> : null}
            </div>
            {actions ? <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div> : null}
          </div>
          {children}
        </Card>
      </main>

      <footer className="border-t border-border bg-surface py-6">
        <div className="rm-container flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <span className="font-bold text-navy tracking-tight">ROOMMY</span>
            <span aria-hidden="true">·</span>
            <span>Find your compatible roommate.</span>
          </div>
          <p className="text-center sm:text-right">
            Compatibility scores reflect declared preferences, not tenancy or safety guarantees.
          </p>
        </div>
      </footer>
    </div>
  );
}
