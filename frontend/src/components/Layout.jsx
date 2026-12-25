import { NavLink, useNavigate } from 'react-router-dom';
import api from '../lib/api';

const navLinkClass = ({ isActive }) =>
  `text-sm font-medium px-3 py-1.5 rounded-md transition-colors ${
    isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
  }`;

export default function Layout({ title, subtitle, children }) {
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await api.post('/auth/logout');
    } finally {
      navigate('/login');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-4 flex-wrap">
          <span className="text-sm font-semibold text-slate-900">Roommate Matchmaking</span>
          <nav className="flex items-center gap-2">
            <NavLink to="/profile" className={navLinkClass}>
              Profile
            </NavLink>
            <NavLink to="/preferences" className={navLinkClass}>
              Preferences
            </NavLink>
            <NavLink to="/schedule" className={navLinkClass}>
              Schedule
            </NavLink>
            <NavLink to="/matches" className={navLinkClass}>
              Matches
            </NavLink>
            <NavLink to="/connections" className={navLinkClass}>
              Connections
            </NavLink>
            <NavLink to="/chat" className={navLinkClass}>
              Chat
            </NavLink>
            <NavLink to="/groups" className={navLinkClass}>
              Groups
            </NavLink>
            <NavLink to="/safety" className={navLinkClass}>
              Safety
            </NavLink>
            <button
              type="button"
              onClick={handleLogout}
              className="ml-2 text-sm font-medium text-slate-600 hover:text-red-600 px-3 py-1.5 rounded-md"
            >
              Sign out
            </button>
          </nav>
        </div>
      </header>
      <main className="max-w-2xl mx-auto px-4 py-10">
        <div className="bg-white shadow-sm rounded-lg p-8">
          <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
          {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
          {children}
        </div>
      </main>
    </div>
  );
}

