import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';
import { COMMON_TIMEZONES } from '../lib/constants';
import { buildIsoPair, formatClockInTz } from '../lib/scheduleTime';
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  Badge,
  Button,
  Card,
  CheckCircleIcon,
  Checkbox,
  ClockIcon,
  FormField,
  Input,
  LockIcon,
  SkeletonCard,
  useToast,
} from '../components/ui';

const ACTIVITIES = [
  { label: 'Work', color: 'bg-indigo-600 text-white', chip: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  { label: 'College', color: 'bg-blue-600 text-white', chip: 'bg-blue-50 text-blue-800 border-blue-200' },
  { label: 'Study', color: 'bg-sky-600 text-white', chip: 'bg-sky-50 text-sky-800 border-sky-200' },
  { label: 'Sleep', color: 'bg-navy text-white', chip: 'bg-navy-soft text-navy border-border-strong' },
  { label: 'Exercise', color: 'bg-emerald-600 text-white', chip: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { label: 'Personal time', color: 'bg-violet-600 text-white', chip: 'bg-violet-50 text-violet-800 border-violet-200' },
  { label: 'Work from home', color: 'bg-cyan-600 text-white', chip: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  { label: 'Quiet hours', color: 'bg-slate-600 text-white', chip: 'bg-slate-100 text-slate-800 border-slate-300' },
  { label: 'Other', color: 'bg-amber-600 text-white', chip: 'bg-amber-50 text-amber-800 border-amber-200' },
];

const WEEKDAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const DAY_LABELS = { MON: 'Mon', TUE: 'Tue', WED: 'Wed', THU: 'Thu', FRI: 'Fri', SAT: 'Sat', SUN: 'Sun' };

const VISIBILITY_OPTIONS = [
  { value: 'SUMMARY', label: 'Summary only', desc: 'Matches see overlap % and broad labels—never exact times.' },
  { value: 'CONNECTIONS', label: 'Connections only', desc: 'Only accepted connections can compare schedules.' },
  { value: 'HIDDEN', label: 'Hidden', desc: 'Exclude schedule blocks from comparisons.' },
];

function getActivityMeta(category) {
  const c = String(category || '').toLowerCase();
  const exact = ACTIVITIES.find((a) => a.label.toLowerCase() === c);
  if (exact) return exact;
  if (c.includes('sleep')) return ACTIVITIES[3];
  if (c.includes('wfh') || c.includes('home')) return ACTIVITIES[6];
  if (c.includes('work')) return ACTIVITIES[0];
  if (c.includes('college')) return ACTIVITIES[1];
  if (c.includes('study')) return ACTIVITIES[2];
  if (c.includes('exercise') || c.includes('gym')) return ACTIVITIES[4];
  if (c.includes('personal')) return ACTIVITIES[5];
  if (c.includes('quiet')) return ACTIVITIES[7];
  return ACTIVITIES[8];
}

function parseDaysList(dayPattern) {
  const p = String(dayPattern || '').trim().toUpperCase();
  if (!p || p === 'DAILY') return [...WEEKDAYS];
  if (p === 'WEEKDAYS') return ['MON', 'TUE', 'WED', 'THU', 'FRI'];
  if (p === 'WEEKENDS') return ['SAT', 'SUN'];
  const tokens = p
    .split(/[,\s]+/)
    .map((t) => t.slice(0, 3))
    .filter((t) => WEEKDAYS.includes(t));
  return tokens.length > 0 ? [...new Set(tokens)] : [...WEEKDAYS];
}

function encodeDayPattern(days) {
  const sorted = WEEKDAYS.filter((d) => days.includes(d));
  if (sorted.length === 7) return 'DAILY';
  if (sorted.join(',') === 'MON,TUE,WED,THU,FRI') return 'WEEKDAYS';
  if (sorted.join(',') === 'SAT,SUN') return 'WEEKENDS';
  return sorted.join(',');
}

function clockToMinutes(clock) {
  const [h, m] = String(clock || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function nextDayKey(dayKey) {
  const idx = WEEKDAYS.indexOf(dayKey);
  return WEEKDAYS[(idx + 1) % 7];
}

const COMPARE_CELL_COLORS = {
  shared_free: 'bg-emerald-200',
  aligned_busy: 'bg-accent/70',
  mixed: 'bg-slate-200',
  potential_conflict: 'bg-red-400',
};

export default function Schedule() {
  const toast = useToast();

  const [schedules, setSchedules] = useState([]);
  const [scheduleVisibility, setScheduleVisibility] = useState('SUMMARY');
  const [savingVisibility, setSavingVisibility] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [activityChoice, setActivityChoice] = useState('Sleep');
  const [customCategory, setCustomCategory] = useState('');
  const [selectedDays, setSelectedDays] = useState(['MON', 'TUE', 'WED', 'THU', 'FRI']);
  const [startClock, setStartClock] = useState('23:00');
  const [endClock, setEndClock] = useState('07:00');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [approximate, setApproximate] = useState(true);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Compatibility comparison state
  const [peers, setPeers] = useState([]);
  const [selectedPeerId, setSelectedPeerId] = useState('');
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState('');
  const [compareResult, setCompareResult] = useState(null);

  useEffect(() => {
    loadInitial();
  }, []);

  async function loadInitial() {
    setLoading(true);
    setError('');
    try {
      const [schedRes, profileRes, matchesRes, connsRes] = await Promise.all([
        api.get('/schedules'),
        api.get('/profile/me'),
        api.get('/matches', { params: { limit: 20, includeConflicts: 'true' } }).catch(() => ({ data: { items: [] } })),
        api.get('/connections').catch(() => ({ data: { connections: [] } })),
      ]);

      setSchedules(schedRes.data.schedules || []);
      setScheduleVisibility(profileRes.data.profile?.scheduleVisibility || 'SUMMARY');

      const peerMap = new Map();
      for (const m of matchesRes.data?.items || []) {
        if (m.candidate?.userId) {
          peerMap.set(m.candidate.userId, {
            userId: m.candidate.userId,
            label: `${m.candidate.displayName || 'Member'} (Match)`,
          });
        }
      }
      for (const c of connsRes.data?.connections || []) {
        if (c.status === 'ACCEPTED' && c.peer?.userId) {
          peerMap.set(c.peer.userId, {
            userId: c.peer.userId,
            label: `${c.peer.displayName || 'Member'} (Connected)`,
          });
        }
      }
      const list = [...peerMap.values()];
      setPeers(list);
      if (list.length > 0) setSelectedPeerId(list[0].userId);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load schedules.');
    } finally {
      setLoading(false);
    }
  }

  function resetForm() {
    setEditingId(null);
    setActivityChoice('Sleep');
    setCustomCategory('');
    setSelectedDays(['MON', 'TUE', 'WED', 'THU', 'FRI']);
    setStartClock('23:00');
    setEndClock('07:00');
    setTimezone('Asia/Kolkata');
    setApproximate(true);
  }

  function startEdit(block) {
    setEditingId(block.id);
    const known = ACTIVITIES.find((a) => a.label.toLowerCase() === String(block.category).toLowerCase() && a.label !== 'Other');
    if (known) {
      setActivityChoice(known.label);
      setCustomCategory('');
    } else {
      setActivityChoice('Other');
      setCustomCategory(block.category || '');
    }
    setSelectedDays(parseDaysList(block.dayPattern));
    setStartClock(formatClockInTz(block.startTime, block.timezone));
    setEndClock(formatClockInTz(block.endTime, block.timezone));
    setTimezone(block.timezone || 'Asia/Kolkata');
    setApproximate(Boolean(block.approximate));
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toggleDay(day) {
    setSelectedDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const category = activityChoice === 'Other' ? customCategory.trim() : activityChoice;
    if (!category) {
      setError('Please enter an activity label.');
      return;
    }
    if (selectedDays.length === 0) {
      setError('Please select at least one weekday.');
      return;
    }
    if (!startClock || !endClock || startClock === endClock) {
      setError('Start and end times must be different.');
      return;
    }

    setSaving(true);
    try {
      const tz = timezone.trim() || 'Asia/Kolkata';
      const { startTime, endTime } = buildIsoPair(startClock, endClock, tz);
      const payload = {
        category,
        startTime,
        endTime,
        dayPattern: encodeDayPattern(selectedDays),
        timezone: tz,
        approximate,
      };

      if (editingId) {
        const res = await api.put(`/schedules/${editingId}`, payload);
        setSchedules((prev) => prev.map((item) => (item.id === editingId ? res.data.schedule : item)));
        toast.success('Schedule entry updated.');
      } else {
        const res = await api.post('/schedules', payload);
        setSchedules((prev) => [...prev, res.data.schedule]);
        toast.success('Schedule entry added.');
      }
      resetForm();
      setCompareResult(null);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to save schedule entry.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id) {
    setError('');
    try {
      await api.delete(`/schedules/${id}`);
      setSchedules((prev) => prev.filter((item) => item.id !== id));
      if (editingId === id) resetForm();
      setCompareResult(null);
      toast.info('Schedule entry deleted.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to delete schedule entry.');
    }
  }

  async function handleVisibilityChange(nextVis) {
    setScheduleVisibility(nextVis);
    setSavingVisibility(true);
    try {
      await api.put('/profile/me', { scheduleVisibility: nextVis });
      toast.success('Schedule visibility updated.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update schedule visibility.');
    } finally {
      setSavingVisibility(false);
    }
  }

  async function handleCompare() {
    if (!selectedPeerId) return;
    setComparing(true);
    setCompareError('');
    setCompareResult(null);
    try {
      const res = await api.get(`/schedules/compare/${selectedPeerId}`);
      setCompareResult(res.data);
    } catch (err) {
      setCompareError(err.response?.data?.error?.message || 'Unable to compare schedules.');
    } finally {
      setComparing(false);
    }
  }

  // Build visual weekly calendar segments (splitting cross-midnight blocks across days)
  const calendarByDay = useMemo(() => {
    const map = {};
    for (const d of WEEKDAYS) map[d] = [];
    for (const block of schedules) {
      const sClock = formatClockInTz(block.startTime, block.timezone);
      const eClock = formatClockInTz(block.endTime, block.timezone);
      const sMin = clockToMinutes(sClock);
      const eMin = clockToMinutes(eClock);
      const days = parseDaysList(block.dayPattern);
      const meta = getActivityMeta(block.category);

      for (const day of days) {
        if (eMin > sMin) {
          map[day].push({
            id: `${block.id}-${day}`,
            block,
            startMin: sMin,
            endMin: eMin,
            color: meta.color,
            label: `${block.category} (${sClock}–${eClock})`,
          });
        } else {
          map[day].push({
            id: `${block.id}-${day}-a`,
            block,
            startMin: sMin,
            endMin: 1440,
            color: meta.color,
            label: `${block.category} (${sClock}→)`,
          });
          const nd = nextDayKey(day);
          if (eMin > 0) {
            map[nd].push({
              id: `${block.id}-${day}-b`,
              block,
              startMin: 0,
              endMin: eMin,
              color: meta.color,
              label: `${block.category} (→${eClock})`,
            });
          }
        }
      }
    }
    return map;
  }, [schedules]);

  const isOvernight = startClock && endClock && endClock < startClock;

  return (
    <Layout
      wide
      title="Weekly schedule & compatibility"
      subtitle="Add approximate recurring activities and compare real routine overlap with your matches—without exposing exact movements."
      actions={
        <Link
          to="/matches"
          className="inline-flex items-center rounded-control border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-navy-soft"
        >
          Back to discovery
        </Link>
      }
    >
      {loading ? (
        <div className="mt-6 space-y-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="mt-6 space-y-8">
          {error ? (
            <div role="alert" className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              <AlertCircleIcon size={17} className="mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          ) : null}

          {/* Schedule Form + Visibility Sidebar */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSubmit}
              className="lg:col-span-8 rounded-card border border-border bg-surface-subtle p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-navy">
                  {editingId ? 'Edit recurring activity' : 'Add recurring activity'}
                </h2>
                {isOvernight ? (
                  <Badge variant="accent">Crosses midnight (+1 day)</Badge>
                ) : null}
              </div>

              <div className="space-y-2">
                <span className="rm-label">Activity</span>
                <div className="flex flex-wrap gap-2">
                  {ACTIVITIES.map((act) => {
                    const active = activityChoice === act.label;
                    return (
                      <button
                        key={act.label}
                        type="button"
                        onClick={() => setActivityChoice(act.label)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                          active
                            ? 'border-navy bg-navy text-white shadow-sm'
                            : 'border-border bg-surface text-ink-secondary hover:bg-navy-soft'
                        }`}
                      >
                        {act.label}
                      </button>
                    );
                  })}
                </div>
                {activityChoice === 'Other' ? (
                  <Input
                    type="text"
                    placeholder="Custom activity label (e.g. Evening cooking)"
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value)}
                    className="mt-2"
                  />
                ) : null}
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rm-label">Days of week</span>
                  <div className="flex gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSelectedDays(['MON', 'TUE', 'WED', 'THU', 'FRI'])}
                      className="rounded border border-border bg-surface px-2 py-0.5 hover:bg-navy-soft"
                    >
                      Weekdays
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDays(['SAT', 'SUN'])}
                      className="rounded border border-border bg-surface px-2 py-0.5 hover:bg-navy-soft"
                    >
                      Weekends
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDays([...WEEKDAYS])}
                      className="rounded border border-border bg-surface px-2 py-0.5 hover:bg-navy-soft"
                    >
                      Daily
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const active = selectedDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleDay(day)}
                        className={`rounded-control border py-2.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-accent bg-accent text-white'
                            : 'border-border bg-surface text-ink-secondary hover:bg-navy-soft'
                        }`}
                      >
                        {DAY_LABELS[day]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <FormField id="sch-start" label="Start time" required>
                  <Input id="sch-start" type="time" value={startClock} onChange={(e) => setStartClock(e.target.value)} />
                </FormField>
                <FormField id="sch-end" label="End time" required>
                  <Input id="sch-end" type="time" value={endClock} onChange={(e) => setEndClock(e.target.value)} />
                </FormField>
                <FormField id="sch-tz" label="Timezone (IANA)">
                  <Input
                    id="sch-tz"
                    type="text"
                    list="sch-tz-list"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                  />
                  <datalist id="sch-tz-list">
                    {COMMON_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz} />
                    ))}
                  </datalist>
                </FormField>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <Checkbox
                  id="sch-approx"
                  label="Mark as approximate"
                  description="Recommended so routines stay broad and flexible."
                  checked={approximate}
                  onChange={(e) => setApproximate(e.target.checked)}
                />
                <div className="flex gap-2">
                  {editingId ? (
                    <Button variant="secondary" onClick={resetForm}>
                      Cancel
                    </Button>
                  ) : null}
                  <Button type="submit" loading={saving}>
                    {editingId ? 'Update activity' : 'Add to schedule'}
                  </Button>
                </div>
              </div>
            </form>

            {/* Privacy Control Sidebar */}
            <Card padding="md" className="lg:col-span-4 space-y-3">
              <div className="flex items-center gap-2">
                <LockIcon size={16} className="text-accent" />
                <h2 className="text-sm font-semibold text-navy">Schedule visibility</h2>
              </div>
              <p className="text-xs text-ink-secondary">
                Control how your schedule is used during roommate matching. Exact timestamps are never shown publicly.
              </p>
              <div className="space-y-2">
                {VISIBILITY_OPTIONS.map((opt) => {
                  const selected = scheduleVisibility === opt.value;
                  return (
                    <label
                      key={opt.value}
                      className={`flex items-start gap-2.5 rounded-control border p-3 cursor-pointer text-xs transition-colors ${
                        selected ? 'border-accent bg-accent-soft/60' : 'border-border bg-surface-subtle hover:bg-navy-soft/60'
                      }`}
                    >
                      <input
                        type="radio"
                        name="scheduleVisibility"
                        disabled={savingVisibility}
                        checked={selected}
                        onChange={() => handleVisibilityChange(opt.value)}
                        className="mt-0.5 text-accent"
                      />
                      <span>
                        <span className="block font-semibold text-navy">{opt.label}</span>
                        <span className="text-ink-muted">{opt.desc}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </Card>
          </div>

          {/* Interactive Weekly Calendar Grid */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-navy">Your weekly calendar</h2>
              <span className="text-xs text-ink-muted">Click any block to edit · 00:00 – 24:00</span>
            </div>

            <div className="overflow-x-auto rounded-card border border-border bg-surface shadow-card">
              <div className="min-w-[700px] grid grid-cols-8">
                {/* Hour axis */}
                <div className="border-r border-border bg-surface-subtle">
                  <div className="h-9 border-b border-border" />
                  <div className="relative h-[480px]">
                    {[0, 4, 8, 12, 16, 20].map((hr) => (
                      <div
                        key={hr}
                        className="absolute left-0 right-0 border-t border-border/60 px-2 text-[10px] font-medium text-ink-muted"
                        style={{ top: `${(hr / 24) * 100}%` }}
                      >
                        {String(hr).padStart(2, '0')}:00
                      </div>
                    ))}
                  </div>
                </div>

                {/* Day columns */}
                {WEEKDAYS.map((day) => (
                  <div key={day} className="border-r last:border-r-0 border-border">
                    <div className="h-9 flex items-center justify-center border-b border-border bg-surface-subtle text-xs font-semibold text-navy">
                      {DAY_LABELS[day]}
                    </div>
                    <div className="relative h-[480px]">
                      {[0, 4, 8, 12, 16, 20].map((hr) => (
                        <div
                          key={hr}
                          className="absolute left-0 right-0 border-t border-border/40"
                          style={{ top: `${(hr / 24) * 100}%` }}
                        />
                      ))}
                      {(calendarByDay[day] || []).map((seg) => {
                        const top = (seg.startMin / 1440) * 100;
                        const height = Math.max(3, ((seg.endMin - seg.startMin) / 1440) * 100);
                        return (
                          <button
                            key={seg.id}
                            type="button"
                            title={seg.label}
                            onClick={() => startEdit(seg.block)}
                            style={{ top: `${top}%`, height: `${height}%` }}
                            className={`absolute left-1 right-1 rounded-md px-1.5 py-0.5 text-left text-[10px] font-medium leading-tight overflow-hidden opacity-90 hover:opacity-100 shadow-sm transition-opacity ${seg.color}`}
                          >
                            <span className="truncate block">{seg.block.category}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Saved Entries List */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold text-navy">Saved schedule entries ({schedules.length})</h2>
            {schedules.length === 0 ? (
              <p className="rounded-card border border-dashed border-border-strong p-6 text-center text-sm text-ink-muted">
                No schedule blocks yet. Add Sleep, Work, or Study above to unlock schedule compatibility comparisons.
              </p>
            ) : (
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {schedules.map((block) => {
                  const meta = getActivityMeta(block.category);
                  return (
                    <li
                      key={block.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border bg-surface p-4 shadow-card"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.chip}`}>
                            {block.category}
                          </span>
                          <span className="text-xs font-medium text-ink-muted">
                            {block.dayPattern || 'DAILY'}
                            {block.approximate ? ' · approx.' : ''}
                          </span>
                        </div>
                        <p className="text-xs text-ink-secondary tabular-nums">
                          {formatClockInTz(block.startTime, block.timezone)} → {formatClockInTz(block.endTime, block.timezone)} ({block.timezone})
                        </p>
                      </div>
                      <div className="flex gap-2">
                        <Button variant="secondary" size="sm" onClick={() => startEdit(block)}>
                          Edit
                        </Button>
                        <Button variant="danger-outline" size="sm" onClick={() => handleDelete(block.id)}>
                          Delete
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Live Schedule Compatibility Comparison */}
          <section className="rounded-card border border-border bg-surface-subtle p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <ClockIcon size={17} className="text-accent" />
                  <h2 className="text-base font-semibold text-navy">Compare schedule compatibility</h2>
                </div>
                <p className="text-xs text-ink-muted">
                  Real server-side comparison against an eligible match or accepted connection. Exact peer timings remain private.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Select member to compare schedules with"
                  value={selectedPeerId}
                  onChange={(e) => setSelectedPeerId(e.target.value)}
                  className="rounded-control border border-border-strong bg-surface px-3 py-2 text-sm text-ink min-w-[200px]"
                >
                  {peers.length === 0 ? <option value="">No matches available yet</option> : null}
                  {peers.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <Button
                  variant="accent"
                  disabled={!selectedPeerId}
                  loading={comparing}
                  onClick={handleCompare}
                >
                  Compare
                </Button>
              </div>
            </div>

            {compareError ? (
              <div role="alert" className="flex items-start gap-2 rounded-control border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <AlertTriangleIcon size={16} className="mt-0.5 text-amber-600" />
                <span>{compareError}</span>
              </div>
            ) : null}

            {compareResult ? (
              <div className="space-y-5 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-navy">
                      Comparison with {compareResult.peer.displayName}
                    </p>
                    <p className="text-xs text-ink-muted">
                      Privacy mode: {compareResult.peer.scheduleVisibility} · View timezone: {compareResult.comparison.displayTimezone}
                    </p>
                  </div>
                  <Badge variant={compareResult.comparison.overallScore >= 70 ? 'success' : compareResult.comparison.overallScore >= 45 ? 'warning' : 'danger'}>
                    Overall: {compareResult.comparison.overallScore !== null ? `${Math.round(compareResult.comparison.overallScore)}/100` : 'Insufficient data'}
                  </Badge>
                </div>

                {/* 4 Metric Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <Card padding="sm" className="space-y-1">
                    <p className="text-[11px] font-medium text-ink-muted">Shared free time</p>
                    <p className="text-xl font-bold text-navy tabular-nums">
                      {compareResult.comparison.sharedFreeHours} <span className="text-xs font-normal text-ink-muted">hrs/wk</span>
                    </p>
                  </Card>
                  <Card padding="sm" className="space-y-1">
                    <p className="text-[11px] font-medium text-ink-muted">Sleep timing match</p>
                    <p className="text-xl font-bold text-navy tabular-nums">
                      {compareResult.comparison.sleepScore !== null ? `${Math.round(compareResult.comparison.sleepScore)}%` : '—'}
                    </p>
                  </Card>
                  <Card padding="sm" className="space-y-1">
                    <p className="text-[11px] font-medium text-ink-muted">Work / study overlap</p>
                    <p className="text-xl font-bold text-navy tabular-nums">
                      {compareResult.comparison.workScore !== null ? `${Math.round(compareResult.comparison.workScore)}%` : '—'}
                    </p>
                  </Card>
                  <Card padding="sm" className="space-y-1">
                    <p className="text-[11px] font-medium text-ink-muted">Quiet-hour compat.</p>
                    <p className="text-xl font-bold text-navy tabular-nums">
                      {compareResult.comparison.quietScore !== null ? `${Math.round(compareResult.comparison.quietScore)}%` : '—'}
                    </p>
                  </Card>
                </div>

                {/* Visual Weekly Heatmap */}
                {compareResult.comparison.weeklyGrid ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="font-semibold text-navy">Hourly compatibility map (Mon–Sun)</span>
                      <div className="flex flex-wrap gap-3">
                        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-200" /> Shared free</span>
                        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-accent/70" /> Aligned busy</span>
                        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-slate-200" /> One free</span>
                        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-red-400" /> Quiet/active conflict</span>
                      </div>
                    </div>
                    <div className="overflow-x-auto rounded-control border border-border bg-surface p-3 space-y-1.5">
                      {WEEKDAYS.map((day) => (
                        <div key={day} className="flex items-center gap-2 min-w-[540px]">
                          <span className="w-9 text-[11px] font-semibold text-ink-muted">{DAY_LABELS[day]}</span>
                          <div className="flex-1 grid gap-0.5" style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}>
                            {(compareResult.comparison.weeklyGrid[day] || []).map((status, hr) => (
                              <span
                                key={hr}
                                title={`${DAY_LABELS[day]} ${String(hr).padStart(2, '0')}:00 — ${status.replace('_', ' ')}`}
                                className={`h-4 rounded-[2px] ${COMPARE_CELL_COLORS[status] || 'bg-slate-100'}`}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Explanations / Differences / Conflicts */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  {compareResult.comparison.explanations.length > 0 ? (
                    <div className="rounded-control border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-1.5">
                      <p className="font-semibold text-emerald-900 flex items-center gap-1.5">
                        <CheckCircleIcon size={14} className="text-emerald-600" /> Alignments
                      </p>
                      <ul className="space-y-1 text-emerald-900">
                        {compareResult.comparison.explanations.map((line, i) => <li key={i}>• {line}</li>)}
                      </ul>
                    </div>
                  ) : null}
                  {compareResult.comparison.differences.length > 0 ? (
                    <div className="rounded-control border border-amber-200 bg-amber-50/70 p-3.5 space-y-1.5">
                      <p className="font-semibold text-amber-900">Routine differences</p>
                      <ul className="space-y-1 text-amber-900">
                        {compareResult.comparison.differences.map((line, i) => <li key={i}>• {line}</li>)}
                      </ul>
                    </div>
                  ) : null}
                  {compareResult.comparison.conflicts.length > 0 ? (
                    <div className="rounded-control border border-red-200 bg-red-50/70 p-3.5 space-y-1.5">
                      <p className="font-semibold text-red-900 flex items-center gap-1.5">
                        <AlertTriangleIcon size={14} className="text-red-600" /> Potential conflicts
                      </p>
                      <ul className="space-y-1 text-red-900">
                        {compareResult.comparison.conflicts.map((line, i) => <li key={i}>• {line}</li>)}
                      </ul>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}
    </Layout>
  );
}
