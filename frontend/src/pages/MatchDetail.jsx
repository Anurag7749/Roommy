import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

const CATEGORY_LABELS = [
  ['lifestyle', 'Lifestyle', '35%'],
  ['schedule', 'Schedule', '25%'],
  ['location', 'Location', '15%'],
  ['budget', 'Budget', '15%'],
  ['moveTimeline', 'Move timeline', '10%'],
];

export default function MatchDetail() {
  const { id } = useParams();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [requestStatus, setRequestStatus] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    loadDetail();
  }, [id]);

  async function loadDetail() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/matches/${id}`);
      setMatch(res.data.match);
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load match details');
    } finally {
      setLoading(false);
    }
  }

  async function handleConnect() {
    if (!match?.candidate?.userId) return;
    setSendingRequest(true);
    setError('');
    setRequestStatus('');
    try {
      await api.post('/connections', { recipientId: match.candidate.userId });
      setRequestStatus('Connection request sent. Messaging unlocks only after they accept.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to send connection request');
    } finally {
      setSendingRequest(false);
    }
  }

  return (
    <Layout
      title={match ? match.candidate.displayName || 'Match details' : 'Match details'}
      subtitle="Transparent preference alignment breakdown. Contact details remain hidden."
    >
      <p className="mt-3 text-sm">
        <Link to="/matches" className="text-slate-600 hover:text-slate-900">
          ← Back to matches
        </Link>
      </p>

      {loading ? <p className="mt-6 text-sm text-slate-600">Loading...</p> : null}
      {error ? <p className="mt-6 text-sm text-red-600">{error}</p> : null}

      {match ? (
        <div className="mt-6 space-y-6">
          <div className="rounded-md bg-slate-50 border border-slate-200 p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-slate-700">
                {match.candidate.occupationType || 'Occupation not shared'}
              </p>
              <p className="text-xs text-slate-500">
                {match.candidate.location
                  ? [match.candidate.location.areaId, match.candidate.location.cityId].filter(Boolean).join(', ')
                  : 'Broad area not provided'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-slate-900">
                {match.score !== null ? `${Math.round(match.score)}` : '—'}
                <span className="text-xs font-normal text-slate-500"> / 100</span>
              </p>
              <p className="text-xs text-slate-500">
                Coverage: {match.coverage}% · Model {match.scoreVersion}
              </p>
            </div>
          </div>

          {match.candidate.bio ? (
            <section>
              <h2 className="text-sm font-semibold text-slate-900">About</h2>
              <p className="mt-1 text-sm text-slate-700">{match.candidate.bio}</p>
            </section>
          ) : null}

          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">Category breakdown</h2>
            <div className="space-y-2">
              {CATEGORY_LABELS.map(([key, label, weight]) => {
                const value = match.categoryScores?.[key];
                const isKnown = value !== null && value !== undefined;
                return (
                  <div key={key} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-700">
                        {label} <span className="text-xs text-slate-400">({weight})</span>
                      </span>
                      <span className={isKnown ? 'font-medium text-slate-900' : 'italic text-slate-400'}>
                        {isKnown ? `${Math.round(value)}/100` : 'Unknown'}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      {isKnown ? (
                        <div
                          className="h-full rounded-full bg-slate-900"
                          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
                        />
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {match.mustHaveConflicts?.length > 0 ? (
            <section className="rounded-md bg-red-50 border border-red-200 p-4">
              <h2 className="text-sm font-semibold text-red-900">Must-have conflicts</h2>
              <ul className="mt-1 list-disc list-inside text-sm text-red-800 space-y-1">
                {match.mustHaveConflicts.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {match.alignments?.length > 0 ? (
            <section>
              <h2 className="text-sm font-semibold text-emerald-800">Alignments</h2>
              <ul className="mt-1 list-disc list-inside text-sm text-slate-700 space-y-1">
                {match.alignments.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {match.differences?.length > 0 ? (
            <section>
              <h2 className="text-sm font-semibold text-amber-800">Differences</h2>
              <ul className="mt-1 list-disc list-inside text-sm text-slate-700 space-y-1">
                {match.differences.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {match.unknowns?.length > 0 ? (
            <section>
              <h2 className="text-sm font-semibold text-slate-700">Unknown or unverified fields</h2>
              <ul className="mt-1 list-disc list-inside text-sm text-slate-600 space-y-1">
                {match.unknowns.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {match.candidate.scheduleSummary?.length > 0 ? (
            <section>
              <h2 className="text-sm font-semibold text-slate-900">Approximate routine summary</h2>
              <ul className="mt-1 text-sm text-slate-700 space-y-1">
                {match.candidate.scheduleSummary.map((item, idx) => (
                  <li key={idx}>
                    {item.category}
                    {item.dayPattern ? ` · ${item.dayPattern}` : ''}
                    {item.approximate ? ' (approximate)' : ''}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {requestStatus ? (
            <p className="rounded-md bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
              {requestStatus}
            </p>
          ) : null}

          <div className="flex gap-3">
            <button
              type="button"
              disabled={sendingRequest}
              onClick={handleConnect}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {sendingRequest ? 'Sending...' : 'Send connection request'}
            </button>
            <Link
              to="/connections"
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              View connections
            </Link>
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.post('/blocks', { blockedId: match.candidate.userId });
                  navigate('/matches');
                } catch (err) {
                  setError(err.response?.data?.error?.message || 'Unable to block user');
                }
              }}
              className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700"
            >
              Block
            </button>
            <Link
              to="/safety"
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600"
            >
              Report
            </Link>
          </div>

          <p className="rounded-md bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600">
            Exact schedules, addresses, phone numbers, and email addresses are never shared during discovery.
            Calculated at {new Date(match.calculatedAt).toLocaleString()}.
          </p>
        </div>
      ) : null}
    </Layout>
  );
}

