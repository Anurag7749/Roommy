import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  ArrowRightIcon,
  Badge,
  Button,
  CheckCircleIcon,
  Checkbox,
  FormField,
  Input,
  SkeletonCard,
} from '../components/ui';

const CATEGORY_ORDER = [
  ['lifestyle', 'Lifestyle'],
  ['schedule', 'Schedule'],
  ['location', 'Location'],
  ['budget', 'Budget'],
  ['moveTimeline', 'Move timeline'],
];

function getInitials(name) {
  const parts = String(name || 'RM').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'RM').slice(0, 2).toUpperCase();
}

function formatBudgetShort(budget) {
  if (!budget || (budget.minMonthly === null && budget.maxMonthly === null)) return 'Not shared';
  const cur = budget.currency || 'INR';
  if (budget.minMonthly !== null && budget.maxMonthly !== null) {
    return `${cur} ${budget.minMonthly.toLocaleString()}–${budget.maxMonthly.toLocaleString()}/mo`;
  }
  if (budget.minMonthly !== null) return `${cur} ${budget.minMonthly.toLocaleString()}+/mo`;
  return `Up to ${cur} ${budget.maxMonthly.toLocaleString()}/mo`;
}

function scoreTone(score) {
  if (score === null || score === undefined) return 'text-ink-muted';
  if (score >= 75) return 'text-emerald-700';
  if (score >= 50) return 'text-navy';
  return 'text-amber-700';
}

function ScoreMetric({ label, weightPct, value }) {
  const known = value !== null && value !== undefined;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[11px]">
        <span className="font-medium text-ink-secondary">
          {label} <span className="text-ink-muted font-normal">({weightPct}%)</span>
        </span>
        <span className={known ? 'font-semibold text-navy tabular-nums' : 'italic text-ink-muted'}>
          {known ? `${Math.round(value)}%` : 'Unknown'}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-navy-soft overflow-hidden">
        {known ? (
          <div
            className={`h-full rounded-full ${value >= 75 ? 'bg-accent' : value >= 45 ? 'bg-navy' : 'bg-amber-500'}`}
            style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
          />
        ) : null}
      </div>
    </div>
  );
}

export default function Matches() {
  const [items, setItems] = useState([]);
  const [viewerState, setViewerState] = useState(null);
  const [activeWeights, setActiveWeights] = useState(null);
  const [scoreVersion, setScoreVersion] = useState('');
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [minScore, setMinScore] = useState('');
  const [includeConflicts, setIncludeConflicts] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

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
      setViewerState(res.data.viewerState || null);
      setActiveWeights(res.data.weights || null);
      setScoreVersion(res.data.scoreVersion || '');
      setPagination(res.data.pagination || { page, limit: 10, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load matches.');
    } finally {
      setLoading(false);
    }
  }

  function handleFilterSubmit(event) {
    event.preventDefault();
    loadMatches(1);
  }

  function clearFilters() {
    setCity('');
    setArea('');
    setMinScore('');
    setIncludeConflicts(false);
    setTimeout(() => loadMatches(1), 0);
  }

  const weightEntries = activeWeights
    ? CATEGORY_ORDER.map(([key, label]) => ({
        key,
        label,
        pct: Math.round((activeWeights[key] || 0) * 100),
      }))
    : null;

  return (
    <Layout
      wide
      title="Roommate discovery"
      subtitle="Transparent compatibility matches computed from declared lifestyle, schedule, location, budget, and move timelines."
      actions={
        <Link
          to="/schedule"
          className="inline-flex items-center rounded-control border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-navy-soft"
        >
          Edit schedule
        </Link>
      }
    >
      {viewerState?.status === 'PAUSED' ? (
        <div className="mt-4 rounded-control bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
          Your discovery status is currently <strong>paused</strong>.{' '}
          <Link to="/profile" className="font-semibold underline">Resume discovery</Link> to appear in others&apos; matches and send requests.
        </div>
      ) : null}
      {viewerState && viewerState.status === 'ACTIVE' && !viewerState.isComplete ? (
        <div className="mt-4 rounded-control bg-accent-soft border border-accent-border px-4 py-3 text-sm text-navy">
          Finish your{' '}
          <Link to="/profile" className="font-semibold text-accent underline">profile</Link>,{' '}
          <Link to="/preferences" className="font-semibold text-accent underline">preferences</Link>, and{' '}
          <Link to="/schedule" className="font-semibold text-accent underline">schedule</Link> to improve match coverage.
        </div>
      ) : null}

      {/* Active configurable model weights strip */}
      {weightEntries ? (
        <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
          <span className="font-semibold text-navy">Model {scoreVersion} weights:</span>
          {weightEntries.map((w) => (
            <span key={w.key} className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 tabular-nums">
              {w.label} {w.pct}%
            </span>
          ))}
        </div>
      ) : null}

      {/* Filter Bar */}
      <form
        onSubmit={handleFilterSubmit}
        className="mt-4 space-y-3 rounded-card bg-surface-subtle border border-border p-4 sm:p-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <FormField id="filterCity" label="Preferred city">
            <Input
              id="filterCity"
              type="text"
              placeholder="e.g. Bengaluru"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          </FormField>
          <FormField id="filterArea" label="Broad locality">
            <Input
              id="filterArea"
              type="text"
              placeholder="e.g. Indiranagar"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
          </FormField>
          <FormField id="filterMinScore" label="Minimum score">
            <Input
              id="filterMinScore"
              type="number"
              min="0"
              max="100"
              placeholder="0"
              value={minScore}
              onChange={(e) => setMinScore(e.target.value)}
            />
          </FormField>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Checkbox
            id="includeConflicts"
            label="Include must-have conflicts"
            checked={includeConflicts}
            onChange={(e) => setIncludeConflicts(e.target.checked)}
          />
          <div className="flex gap-2">
            {(city || area || minScore !== '' || includeConflicts) ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Reset
              </Button>
            ) : null}
            <Button type="submit" size="sm">
              Apply filters
            </Button>
          </div>
        </div>
      </form>

      {error ? (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircleIcon size={17} className="mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-5">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-card border border-dashed border-border-strong p-8 text-center text-sm text-ink-secondary space-y-2">
          <p className="font-medium text-navy">No eligible matches found for your current filters.</p>
          <p>
            Try adjusting filters or updating your{' '}
            <Link to="/preferences" className="font-semibold text-accent underline">preferences</Link> and{' '}
            <Link to="/schedule" className="font-semibold text-accent underline">schedule</Link>.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {items.map((match) => {
            const whyList = match.whyYouMatch || match.alignments || [];
            const discussList = match.thingsToDiscuss || match.differences || [];
            const sharedPrefs = match.sharedPreferences || [];
            const locationLabel = match.candidate.location
              ? [match.candidate.location.areaId, match.candidate.location.cityId].filter(Boolean).join(', ')
              : 'Broad area not provided';

            return (
              <article
                key={match.id}
                className="rounded-card border border-border bg-surface p-5 sm:p-6 shadow-card transition-all duration-150 hover:border-border-strong hover:shadow-card-hover flex flex-col gap-4"
              >
                {/* Header: Avatar, Name, Score */}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white ring-2 ring-accent/20"
                      aria-hidden="true"
                    >
                      {getInitials(match.candidate.displayName)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base font-bold text-navy truncate">
                          {match.candidate.displayName || 'ROOMMY Member'}
                        </h2>
                        {match.connection?.status === 'ACCEPTED' ? (
                          <Badge variant="success">Connected</Badge>
                        ) : match.connection?.status === 'PENDING' ? (
                          <Badge variant="warning">Pending</Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-ink-secondary truncate">
                        {match.candidate.occupationType || 'Occupation not shared'}
                      </p>
                      <p className="text-xs text-ink-muted truncate">{locationLabel}</p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className={`text-2xl font-extrabold tracking-tight tabular-nums ${scoreTone(match.score)}`}>
                      {match.score !== null ? `${Math.round(match.score)}%` : '—'}
                    </p>
                    <p className="text-[11px] font-medium text-ink-muted tabular-nums">
                      {match.coverage}% coverage
                    </p>
                    {match.isStale ? (
                      <Badge variant="warning" className="mt-1">Stale</Badge>
                    ) : null}
                  </div>
                </div>

                {/* Key Highlight Pills: Lifestyle, Schedule, Budget */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-control border border-border bg-surface-subtle px-2 py-2">
                    <p className="text-[10px] font-medium text-ink-muted">Lifestyle</p>
                    <p className="text-sm font-bold text-navy tabular-nums">
                      {match.categoryScores?.lifestyle !== null && match.categoryScores?.lifestyle !== undefined
                        ? `${Math.round(match.categoryScores.lifestyle)}%`
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded-control border border-border bg-surface-subtle px-2 py-2">
                    <p className="text-[10px] font-medium text-ink-muted">Schedule</p>
                    <p className="text-sm font-bold text-navy tabular-nums">
                      {match.categoryScores?.schedule !== null && match.categoryScores?.schedule !== undefined
                        ? `${Math.round(match.categoryScores.schedule)}%`
                        : '—'}
                    </p>
                  </div>
                  <div className="rounded-control border border-border bg-surface-subtle px-2 py-2">
                    <p className="text-[10px] font-medium text-ink-muted">Budget fit</p>
                    <p className="text-sm font-bold text-navy tabular-nums">
                      {match.categoryScores?.budget !== null && match.categoryScores?.budget !== undefined
                        ? `${Math.round(match.categoryScores.budget)}%`
                        : '—'}
                    </p>
                  </div>
                </div>

                {/* Full Category Bars */}
                <div className="space-y-1.5">
                  {CATEGORY_ORDER.map(([key, label]) => (
                    <ScoreMetric
                      key={key}
                      label={label}
                      weightPct={Math.round(((match.weights?.[key] ?? activeWeights?.[key]) || 0) * 100)}
                      value={match.categoryScores?.[key]}
                    />
                  ))}
                  <p className="text-[11px] text-ink-muted pt-1">
                    Budget range: <strong className="text-ink-secondary">{formatBudgetShort(match.candidate.budget)}</strong>
                  </p>
                </div>

                {/* Shared Preferences Chips */}
                {sharedPrefs.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {sharedPrefs.slice(0, 5).map((pref) => (
                      <span
                        key={pref}
                        className="rounded-full border border-accent-border bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent capitalize"
                      >
                        {pref}
                      </span>
                    ))}
                  </div>
                ) : null}

                {/* Explainable Matching: Why You Match & Things To Discuss */}
                <div className="space-y-2.5 text-xs">
                  {whyList.length > 0 ? (
                    <div className="rounded-control border border-emerald-200/80 bg-emerald-50/70 p-3 space-y-1">
                      <p className="font-semibold text-emerald-900 flex items-center gap-1.5">
                        <CheckCircleIcon size={14} className="text-emerald-600" /> Why you match
                      </p>
                      <ul className="space-y-0.5 text-emerald-900">
                        {whyList.slice(0, 3).map((item, idx) => (
                          <li key={idx}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {discussList.length > 0 ? (
                    <div className="rounded-control border border-amber-200/80 bg-amber-50/70 p-3 space-y-1">
                      <p className="font-semibold text-amber-900 flex items-center gap-1.5">
                        <AlertTriangleIcon size={14} className="text-amber-600" /> Things to discuss
                      </p>
                      <ul className="space-y-0.5 text-amber-900">
                        {discussList.slice(0, 3).map((item, idx) => (
                          <li key={idx}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {match.mustHaveConflicts?.length > 0 ? (
                    <div className="rounded-control border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-700">
                      Dealbreaker conflict: {match.mustHaveConflicts.join(' ')}
                    </div>
                  ) : null}
                </div>

                {/* Card Footer */}
                <div className="mt-auto flex items-center justify-between pt-3 border-t border-border">
                  <span className="text-[11px] text-ink-muted">Model {match.scoreVersion}</span>
                  <Link
                    to={`/matches/${match.id}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy hover:text-accent transition-colors"
                  >
                    <span>View full breakdown</span>
                    <ArrowRightIcon size={14} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {!loading && pagination.totalPages > 1 ? (
        <div className="mt-6 flex items-center justify-between text-sm gap-2 flex-wrap">
          <Button
            variant="secondary"
            size="sm"
            disabled={pagination.page <= 1}
            onClick={() => loadMatches(pagination.page - 1)}
          >
            Previous
          </Button>
          <span className="text-xs text-ink-muted tabular-nums">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} matches)
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => loadMatches(pagination.page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </Layout>
  );
}
