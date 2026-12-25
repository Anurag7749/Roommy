import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

const CATEGORY_LABELS = [
  ['lifestyle', 'Lifestyle', '35%'],
  ['schedule', 'Schedule', '25%'],
  ['location', 'Location', '15%'],
  ['budget', 'Budget', '15%'],
  ['moveTimeline', 'Move timeline', '10%'],
];

function ScoreBar({ label, weight, value }) {
  const isKnown = value !== null && value !== undefined;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-slate-600">
        <span>
          {label} ({weight})
        </span>
        <span className={isKnown ? 'font-medium text-slate-900' : 'italic text-slate-400'}>
          {isKnown ? `${Math.round(value)}/100` : 'Unknown'}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        {isKnown ? (
          <div
            className="h-full rounded-full bg-slate-800"
            style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
          />
        ) : null}
      </div>
    </div>
  );
}

export default function Matches() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [minScore, setMinScore] = useState('');
  const [includeConflicts, setIncludeConflicts] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    loadMatches(1);
  }, []);

  async function loadMatches(page = 1) {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 10 };
      if (city.trim()) params.city = city.trim();
      if (area.trim()) params.area = area.trim();
      if (minScore !== '') params.minScore = minScore;
      if (includeConflicts) params.includeConflicts = 'true';

      const res = await api.get('/matches', { params });
      setItems(res.data.items || []);
      setPagination(res.data.pagination || { page, limit: 10, total: 0, totalPages: 1 });
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load matches');
    } finally {
      setLoading(false);
    }
  }

  function handleFilterSubmit(event) {
    event.preventDefault();
    loadMatches(1);
  }

  return (
    <Layout
      title="Roommate discovery"
      subtitle="Alignment scores reflect declared preference fit, not a safety or tenancy guarantee."
    >
      <form onSubmit={handleFilterSubmit} className="mt-6 space-y-3 rounded-md bg-slate-50 border border-slate-200 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="filterCity">City</label>
            <input
              id="filterCity"
              type="text"
              placeholder="Bengaluru"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="filterArea">Broad area</label>
            <input
              id="filterArea"
              type="text"
              placeholder="Indiranagar"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700" htmlFor="filterMinScore">Min score</label>
            <input
              id="filterMinScore"
              type="number"
              min="0"
              max="100"
              placeholder="0"
              value={minScore}
              onChange={(e) => setMinScore(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
          </div>
        </div>
        <div className="flex items-center justify-between flex-wrap gap-2">
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={includeConflicts}
              onChange={(e) => setIncludeConflicts(e.target.checked)}
            />
            Include must-have conflicts
          </label>
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white"
          >
            Apply filters
          </button>
        </div>
      </form>

      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {loading ? <p className="mt-6 text-sm text-slate-600">Calculating matches...</p> : null}

      {!loading && items.length === 0 ? (
        <div className="mt-6 rounded-md border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
          No eligible matches found yet. Make sure your{' '}
          <Link to="/profile" className="font-medium text-slate-900 underline">profile</Link>,{' '}
          <Link to="/preferences" className="font-medium text-slate-900 underline">preferences</Link>, and{' '}
          <Link to="/schedule" className="font-medium text-slate-900 underline">schedule</Link> are filled out.
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {items.map((match) => (
            <article key={match.id} className="rounded-lg border border-slate-200 p-5 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    {match.candidate.displayName || 'Unnamed user'}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {[
                      match.candidate.occupationType,
                      match.candidate.location
                        ? [match.candidate.location.areaId, match.candidate.location.cityId].filter(Boolean).join(', ')
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Broad details not provided'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xl font-bold text-slate-900">
                    {match.score !== null ? `${Math.round(match.score)}` : '—'}
                    <span className="text-xs font-normal text-slate-500"> / 100</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Coverage: {match.coverage}%{match.isStale ? ' · Stale' : ''}
                  </p>
                </div>
              </div>

              {match.candidate.bio ? (
                <p className="text-sm text-slate-700">{match.candidate.bio}</p>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
                {CATEGORY_LABELS.map(([key, label, weight]) => (
                  <ScoreBar key={key} label={label} weight={weight} value={match.categoryScores?.[key]} />
                ))}
              </div>

              {match.mustHaveConflicts?.length > 0 ? (
                <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded px-3 py-1.5">
                  Conflict: {match.mustHaveConflicts.join(' ')}
                </p>
              ) : null}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="text-xs text-slate-400">Model {match.scoreVersion}</span>
                <Link
                  to={`/matches/${match.id}`}
                  className="text-sm font-medium text-slate-900 hover:underline"
                >
                  View breakdown →
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {!loading && pagination.totalPages > 1 ? (
        <div className="mt-6 flex items-center justify-between text-sm">
          <button
            type="button"
            disabled={pagination.page <= 1}
            onClick={() => loadMatches(pagination.page - 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-slate-600">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <button
            type="button"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => loadMatches(pagination.page + 1)}
            className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-50"
          >
            Next
          </button>
        </div>
      ) : null}
    </Layout>
  );
}

