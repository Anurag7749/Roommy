import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout';
import ConfirmModal from '../components/ConfirmModal';
import { CATEGORY_LABELS } from '../lib/constants';
import api from '../lib/api';

function formatBudget(budget) {
  if (!budget || (budget.minMonthly === null && budget.maxMonthly === null)) return null;
  const cur = budget.currency || 'INR';
  if (budget.minMonthly !== null && budget.maxMonthly !== null) {
    return `${cur} ${budget.minMonthly.toLocaleString()} – ${budget.maxMonthly.toLocaleString()}/mo`;
  }
  if (budget.minMonthly !== null) return `${cur} ${budget.minMonthly.toLocaleString()}+/mo`;
  return `Up to ${cur} ${budget.maxMonthly.toLocaleString()}/mo`;
}

function formatMoveWindow(moveWindow) {
  if (!moveWindow?.start && !moveWindow?.end) return null;
  const start = moveWindow.start ? new Date(moveWindow.start).toLocaleDateString() : 'Flexible';
  const end = moveWindow.end ? new Date(moveWindow.end).toLocaleDateString() : 'Flexible';
  return `${start} – ${end}`;
}

export default function MatchDetail() {
  const { id } = useParams();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [requestStatus, setRequestStatus] = useState('');
  const [sendingRequest, setSendingRequest] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blocking, setBlocking] = useState(false);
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
      const res = await api.post('/connections', { recipientId: match.candidate.userId });
      setMatch((prev) =>
        prev ? { ...prev, connection: { id: res.data.connection.id, status: res.data.connection.status, direction: 'OUTGOING' } } : prev,
      );
      setRequestStatus('Connection request sent. Messaging unlocks only after they accept.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to send connection request');
    } finally {
      setSendingRequest(false);
    }
  }

  async function handleBlockConfirm() {
    if (!match?.candidate?.userId) return;
    setBlocking(true);
    try {
      await api.post('/blocks', { blockedId: match.candidate.userId });
      navigate('/matches');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to block user');
      setBlocking(false);
      setConfirmBlock(false);
    }
  }

  const budgetLabel = match ? formatBudget(match.candidate.budget) : null;
  const moveLabel = match ? formatMoveWindow(match.candidate.moveWindow) : null;

  return (
    <Layout
      wide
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
          <div className="rounded-md bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-800">
                {match.candidate.occupationType || 'Occupation not shared'}
              </p>
              <p className="text-xs text-slate-600">
                {match.candidate.location
                  ? [match.candidate.location.areaId, match.candidate.location.cityId].filter(Boolean).join(', ')
                  : 'Broad area not provided'}
              </p>
              <div className="flex flex-wrap gap-3 text-xs text-slate-600 pt-1">
                {budgetLabel ? <span>Budget: <strong>{budgetLabel}</strong></span> : null}
                {moveLabel ? <span>Move window: <strong>{moveLabel}</strong></span> : null}
              </div>
            </div>
            <div className="sm:text-right">
              <p className="text-2xl font-bold text-slate-900">
                {match.score !== null ? `${Math.round(match.score)}` : '—'}
                <span className="text-xs font-normal text-slate-500"> / 100</span>
              </p>
              <p className="text-xs text-slate-500">
                Coverage: {match.coverage}% · Model {match.scoreVersion}
              </p>
              {match.isStale ? (
                <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                  Stale data (0.7× factor)
                </span>
              ) : null}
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

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {match.alignments?.length > 0 ? (
              <section className="rounded-md bg-emerald-50/60 border border-emerald-200/70 p-4">
                <h2 className="text-sm font-semibold text-emerald-900">Alignments</h2>
                <ul className="mt-1 list-disc list-inside text-sm text-slate-700 space-y-1">
                  {match.alignments.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {match.differences?.length > 0 ? (
              <section className="rounded-md bg-amber-50/60 border border-amber-200/70 p-4">
                <h2 className="text-sm font-semibold text-amber-900">Differences</h2>
                <ul className="mt-1 list-disc list-inside text-sm text-slate-700 space-y-1">
                  {match.differences.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {match.unknowns?.length > 0 ? (
              <section className="rounded-md bg-slate-50 border border-slate-200 p-4">
                <h2 className="text-sm font-semibold text-slate-800">Unknown or unverified</h2>
                <ul className="mt-1 list-disc list-inside text-sm text-slate-600 space-y-1">
                  {match.unknowns.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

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

          <div className="flex flex-wrap gap-3">
            {match.connection?.status === 'ACCEPTED' && match.connection.conversationId ? (
              <Link
                to={`/chat/${match.connection.conversationId}`}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
              >
                Open chat
              </Link>
            ) : match.connection?.status === 'PENDING' ? (
              <Link
                to="/connections"
                className="rounded-md bg-amber-100 border border-amber-300 px-4 py-2 text-sm font-semibold text-amber-900"
              >
                {match.connection.direction === 'INCOMING' ? 'Respond to request' : 'Request pending'}
              </Link>
            ) : (
              <button
                type="button"
                disabled={sendingRequest}
                onClick={handleConnect}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {sendingRequest ? 'Sending...' : 'Send connection request'}
              </button>
            )}
            <Link
              to="/connections"
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              View connections
            </Link>
            <button
              type="button"
              onClick={() => setConfirmBlock(true)}
              className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-700"
            >
              Block
            </button>
            <Link
              to={`/safety?targetType=USER&targetId=${encodeURIComponent(match.candidate.userId)}&label=${encodeURIComponent(match.candidate.displayName || 'User')}`}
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

      <ConfirmModal
        open={confirmBlock}
        title={`Block ${match?.candidate?.displayName || 'this user'}?`}
        description="Blocking immediately revokes any active connection, closes shared chat, revokes contact-sharing consent, and hides you from each other in discovery."
        confirmLabel="Block user"
        busy={blocking}
        onConfirm={handleBlockConfirm}
        onCancel={() => setConfirmBlock(false)}
      />
    </Layout>
  );
}
