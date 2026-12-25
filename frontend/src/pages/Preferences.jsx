import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';
import {
  AlertCircleIcon,
  Badge,
  Button,
  CheckCircleIcon,
  Checkbox,
  FormField,
  Input,
  LockIcon,
  Select,
  SkeletonCard,
  useToast,
} from '../components/ui';

const PREFERENCE_GROUPS = [
  {
    category: 'Food habits',
    title: 'Food habits',
    description: 'Kitchen and dietary alignment for shared living.',
    options: [
      { value: 'vegetarian', label: 'Vegetarian' },
      { value: 'eggetarian', label: 'Eggetarian' },
      { value: 'non_vegetarian', label: 'Non-vegetarian' },
      { value: 'vegan', label: 'Vegan' },
      { value: 'flexible', label: 'Flexible' },
    ],
  },
  {
    category: 'Cleanliness',
    title: 'Cleanliness',
    description: 'Expectations for kitchen, bath, and common spaces.',
    options: [
      { value: 'very_tidy', label: 'Very tidy' },
      { value: 'high', label: 'High' },
      { value: 'medium', label: 'Medium' },
      { value: 'relaxed', label: 'Relaxed' },
    ],
  },
  {
    category: 'Sleep habits',
    title: 'Sleep habits',
    description: 'Typical daily energy and bedtime rhythm.',
    options: [
      { value: 'early_riser', label: 'Early riser' },
      { value: 'balanced', label: 'Balanced' },
      { value: 'night_owl', label: 'Night owl' },
      { value: 'variable', label: 'Variable' },
    ],
  },
  {
    category: 'Smoking',
    title: 'Smoking preferences',
    description: 'Match compatibility while optionally keeping your stance private in explanations.',
    hasPrivacyControl: true,
    options: [
      { value: 'no', label: 'Non-smoker' },
      { value: 'outdoors', label: 'Outdoors only' },
      { value: 'occasional', label: 'Occasional' },
      { value: 'yes', label: 'Smoker' },
    ],
  },
  {
    category: 'Guests',
    title: 'Guest preferences',
    description: 'How comfortable you are with friends visiting or staying over.',
    options: [
      { value: 'no_overnight', label: 'No overnight' },
      { value: 'rare', label: 'Rare' },
      { value: 'occasional', label: 'Occasional' },
      { value: 'frequent', label: 'Frequent' },
    ],
  },
  {
    category: 'Noise tolerance',
    title: 'Noise tolerance',
    description: 'Comfort level with music, calls, and social energy at home.',
    options: [
      { value: 'quiet', label: 'Quiet' },
      { value: 'moderate', label: 'Moderate' },
      { value: 'lively', label: 'Lively' },
    ],
  },
  {
    category: 'Pets',
    title: 'Pets',
    description: 'Whether you have pets or prefer a pet-free flat.',
    options: [
      { value: 'no', label: 'No pets' },
      { value: 'have_pets', label: 'Have pets' },
      { value: 'pet_friendly', label: 'Pet-friendly' },
      { value: 'allergic', label: 'Allergic' },
    ],
  },
  {
    category: 'Work from home',
    title: 'Work-from-home',
    description: 'How often you spend daytime hours working or studying at home.',
    options: [
      { value: 'full_wfh', label: 'Full-time WFH' },
      { value: 'hybrid', label: 'Hybrid' },
      { value: 'office', label: 'Mostly office' },
      { value: 'student_campus', label: 'Campus / Student' },
    ],
  },
  {
    category: 'Shared responsibilities',
    title: 'Shared responsibilities',
    description: 'How chores, groceries, and upkeep should be handled.',
    options: [
      { value: 'chore_chart', label: 'Clear chore chart' },
      { value: 'flexible_split', label: 'Flexible split' },
      { value: 'shared_cooking', label: 'Shared cooking & chores' },
      { value: 'independent', label: 'Independent' },
    ],
  },
  {
    category: 'Personal space',
    title: 'Personal space',
    description: 'Preferred balance between solo downtime and hanging out.',
    options: [
      { value: 'mostly_private', label: 'Mostly private' },
      { value: 'balanced', label: 'Balanced' },
      { value: 'social', label: 'Social & hangouts' },
    ],
  },
];

const KNOWN_CATEGORY_KEYS = new Set(PREFERENCE_GROUPS.map((g) => g.category.toLowerCase()));

function parseStoredValue(rawValue) {
  if (rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue) && 'choice' in rawValue) {
    return { choice: String(rawValue.choice || ''), isPrivate: Boolean(rawValue.private) };
  }
  if (rawValue === null || rawValue === undefined) return { choice: '', isPrivate: false };
  return { choice: String(rawValue), isPrivate: false };
}

function splitLocalities(areaId) {
  if (!areaId) return [];
  return String(areaId)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function Preferences() {
  const toast = useToast();

  const [cityId, setCityId] = useState('');
  const [localities, setLocalities] = useState([]);
  const [localityDraft, setLocalityDraft] = useState('');
  const [locationLevel, setLocationLevel] = useState('PREFERRED');

  const [minMonthly, setMinMonthly] = useState(10000);
  const [maxMonthly, setMaxMonthly] = useState(20000);
  const [currency, setCurrency] = useState('INR');
  const [expenseAssumptions, setExpenseAssumptions] = useState('');

  // Map keyed by group.category -> { choice, level, isPrivate }
  const [groupState, setGroupState] = useState(() => {
    const init = {};
    for (const g of PREFERENCE_GROUPS) {
      init[g.category] = { choice: '', level: 'PREFERRED', isPrivate: false };
    }
    return init;
  });

  const [customRows, setCustomRows] = useState([]);
  const [initialJson, setInitialJson] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedAt, setSavedAt] = useState(null);

  useEffect(() => {
    loadPreferences();
  }, []);

  async function loadPreferences() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/profile/preferences');
      const prefs = res.data.preferences || {};

      const nextCity = prefs.locationPreference?.cityId || '';
      const nextLocalities = splitLocalities(prefs.locationPreference?.areaId);
      const nextLocLevel = prefs.locationPreference?.level || 'PREFERRED';

      const nextMin =
        prefs.budgetPreference?.minMonthly !== null && prefs.budgetPreference?.minMonthly !== undefined
          ? Number(prefs.budgetPreference.minMonthly)
          : 10000;
      const nextMax =
        prefs.budgetPreference?.maxMonthly !== null && prefs.budgetPreference?.maxMonthly !== undefined
          ? Number(prefs.budgetPreference.maxMonthly)
          : 20000;
      const nextCurrency = prefs.budgetPreference?.currency || 'INR';
      const nextExpenses = prefs.budgetPreference?.expenseAssumptions || '';

      const nextGroups = {};
      for (const g of PREFERENCE_GROUPS) {
        nextGroups[g.category] = { choice: '', level: 'PREFERRED', isPrivate: false };
      }
      const nextCustom = [];

      for (const item of prefs.lifestylePreferences || []) {
        const key = String(item.category || '').trim().toLowerCase();
        const { choice, isPrivate } = parseStoredValue(item.value);
        if (KNOWN_CATEGORY_KEYS.has(key)) {
          const matched = PREFERENCE_GROUPS.find((g) => g.category.toLowerCase() === key);
          if (matched) {
            nextGroups[matched.category] = {
              choice,
              level: item.level || 'PREFERRED',
              isPrivate,
            };
          }
        } else if (item.category) {
          nextCustom.push({
            category: item.category,
            value: choice,
            level: item.level || 'FLEXIBLE',
          });
        }
      }

      setCityId(nextCity);
      setLocalities(nextLocalities);
      setLocationLevel(nextLocLevel);
      setMinMonthly(nextMin);
      setMaxMonthly(Math.max(nextMin, nextMax));
      setCurrency(nextCurrency);
      setExpenseAssumptions(nextExpenses);
      setGroupState(nextGroups);
      setCustomRows(nextCustom);

      setInitialJson(
        JSON.stringify({
          nextCity,
          nextLocalities,
          nextLocLevel,
          nextMin,
          nextMax: Math.max(nextMin, nextMax),
          nextCurrency,
          nextExpenses,
          nextGroups,
          nextCustom,
        }),
      );
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load preferences.');
    } finally {
      setLoading(false);
    }
  }

  const currentJson = useMemo(
    () =>
      JSON.stringify({
        nextCity: cityId,
        nextLocalities: localities,
        nextLocLevel: locationLevel,
        nextMin: Number(minMonthly),
        nextMax: Number(maxMonthly),
        nextCurrency: currency,
        nextExpenses: expenseAssumptions,
        nextGroups: groupState,
        nextCustom: customRows,
      }),
    [cityId, localities, locationLevel, minMonthly, maxMonthly, currency, expenseAssumptions, groupState, customRows],
  );

  const isDirty = initialJson !== null && initialJson !== currentJson;

  useEffect(() => {
    if (!isDirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  function addLocality() {
    const trimmed = localityDraft.trim();
    if (!trimmed) return;
    if (localities.some((l) => l.toLowerCase() === trimmed.toLowerCase())) {
      setLocalityDraft('');
      return;
    }
    const next = [...localities, trimmed];
    if (next.join(', ').length > 100) {
      setError('Combined localities list must fit within 100 characters.');
      return;
    }
    setLocalities(next);
    setLocalityDraft('');
  }

  function updateGroup(category, patch) {
    setGroupState((prev) => ({
      ...prev,
      [category]: { ...prev[category], ...patch },
    }));
  }

  async function handleSubmit(event) {
    event?.preventDefault?.();
    setError('');

    const minVal = Number(minMonthly);
    const maxVal = Number(maxMonthly);
    if (!Number.isFinite(minVal) || !Number.isFinite(maxVal) || minVal < 0 || maxVal < 0) {
      setError('Budget values must be valid non-negative numbers.');
      return;
    }
    if (minVal > maxVal) {
      setError('Minimum budget must be less than or equal to maximum budget.');
      return;
    }

    const lifestylePayload = [];
    for (const g of PREFERENCE_GROUPS) {
      const entry = groupState[g.category];
      if (!entry?.choice) continue;
      lifestylePayload.push({
        category: g.category,
        level: entry.level || 'PREFERRED',
        value:
          g.hasPrivacyControl && entry.isPrivate
            ? { choice: entry.choice, private: true }
            : entry.choice,
      });
    }
    for (const row of customRows) {
      if (!row.category.trim()) continue;
      lifestylePayload.push({
        category: row.category.trim(),
        level: row.level || 'FLEXIBLE',
        value: row.value.trim() ? row.value.trim() : null,
      });
    }

    setSaving(true);
    try {
      await api.put('/profile/preferences', {
        locationPreference: {
          cityId: cityId.trim() || null,
          areaId: localities.length > 0 ? localities.join(', ') : null,
          level: locationLevel,
        },
        budgetPreference: {
          minMonthly: minVal,
          maxMonthly: maxVal,
          currency: currency.trim().toUpperCase() || 'INR',
          period: 'MONTHLY',
          expenseAssumptions: expenseAssumptions.trim() || null,
        },
        lifestylePreferences: lifestylePayload,
      });

      setInitialJson(currentJson);
      setSavedAt(new Date());
      toast.success('Preferences saved. Your match scores will reflect these updates.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to save preferences.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Layout
      wide
      title="Living preferences"
      subtitle="Fine-tune your budget, broad localities, and lifestyle habits. Missing items stay marked unknown—never guessed."
      actions={
        <Link
          to="/schedule"
          className="inline-flex items-center rounded-control border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-navy-soft"
        >
          Manage schedule →
        </Link>
      }
    >
      {loading ? (
        <div className="mt-6 space-y-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-6">
          {isDirty ? (
            <div
              role="status"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-control border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              <span className="font-medium">You have unsaved preference changes.</span>
              <Button type="submit" size="sm" loading={saving}>
                Save preferences
              </Button>
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <AlertCircleIcon size={17} className="mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          ) : null}

          {savedAt && !isDirty ? (
            <div className="flex items-center justify-between flex-wrap gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
              <span className="inline-flex items-center gap-2">
                <CheckCircleIcon size={16} className="text-emerald-600" />
                Saved at {savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.
              </span>
              <Link to="/matches" className="text-xs font-semibold underline">
                View updated matches →
              </Link>
            </div>
          ) : null}

          {/* Budget Section with Sliders */}
          <section className="rounded-card border border-border bg-surface-subtle p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-navy">Monthly budget range</h2>
                <p className="text-xs text-ink-muted">Drag sliders or enter exact monthly figures.</p>
              </div>
              <Badge variant="accent" className="tabular-nums">
                {currency.toUpperCase()} {Number(minMonthly).toLocaleString()} – {Number(maxMonthly).toLocaleString()}/mo
              </Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-medium text-ink">
                  <label htmlFor="pref-minSlider">Minimum</label>
                  <span className="tabular-nums">{currency.toUpperCase()} {Number(minMonthly).toLocaleString()}</span>
                </div>
                <input
                  id="pref-minSlider"
                  type="range"
                  min={0}
                  max={100000}
                  step={500}
                  value={Math.min(100000, Number(minMonthly) || 0)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setMinMonthly(val);
                    if (val > Number(maxMonthly)) setMaxMonthly(val);
                  }}
                  className="w-full accent-indigo-600"
                />
                <Input
                  aria-label="Minimum monthly budget"
                  type="number"
                  min="0"
                  max="10000000"
                  value={minMonthly}
                  onChange={(e) => setMinMonthly(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-xs font-medium text-ink">
                  <label htmlFor="pref-maxSlider">Maximum</label>
                  <span className="tabular-nums">{currency.toUpperCase()} {Number(maxMonthly).toLocaleString()}</span>
                </div>
                <input
                  id="pref-maxSlider"
                  type="range"
                  min={0}
                  max={100000}
                  step={500}
                  value={Math.min(100000, Number(maxMonthly) || 0)}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setMaxMonthly(val);
                    if (val < Number(minMonthly)) setMinMonthly(val);
                  }}
                  className="w-full accent-indigo-600"
                />
                <Input
                  aria-label="Maximum monthly budget"
                  type="number"
                  min="0"
                  max="10000000"
                  value={maxMonthly}
                  onChange={(e) => setMaxMonthly(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField id="pref-currency" label="Currency">
                <Input
                  id="pref-currency"
                  type="text"
                  maxLength={3}
                  className="uppercase"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                />
              </FormField>
              <FormField
                id="pref-expenses"
                label="Included expenses (optional)"
                className="sm:col-span-2"
              >
                <Input
                  id="pref-expenses"
                  type="text"
                  maxLength={300}
                  placeholder="e.g. Utilities and Wi-Fi split equally"
                  value={expenseAssumptions}
                  onChange={(e) => setExpenseAssumptions(e.target.value)}
                />
              </FormField>
            </div>
          </section>

          {/* Preferred City & Broad Localities */}
          <section className="rounded-card border border-border bg-surface-subtle p-5 sm:p-6 space-y-4">
            <div className="space-y-0.5">
              <h2 className="text-base font-semibold text-navy">Preferred city &amp; broad localities</h2>
              <p className="text-xs text-ink-muted">
                Enter general neighborhoods only—never exact street addresses or building names.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField id="pref-city" label="Preferred city" className="sm:col-span-2">
                <Input
                  id="pref-city"
                  type="text"
                  maxLength={100}
                  placeholder="e.g. Bengaluru"
                  value={cityId}
                  onChange={(e) => setCityId(e.target.value)}
                />
              </FormField>
              <FormField id="pref-locLevel" label="Priority">
                <Select
                  id="pref-locLevel"
                  value={locationLevel}
                  onChange={(e) => setLocationLevel(e.target.value)}
                >
                  <option value="MUST">Must-have</option>
                  <option value="PREFERRED">Preferred</option>
                  <option value="FLEXIBLE">Flexible</option>
                </Select>
              </FormField>
            </div>

            <div className="space-y-2">
              <label htmlFor="pref-locality" className="rm-label">Broad localities</label>
              <div className="flex gap-2">
                <Input
                  id="pref-locality"
                  type="text"
                  placeholder="Add area (e.g. Indiranagar) and press Add"
                  value={localityDraft}
                  onChange={(e) => setLocalityDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addLocality();
                    }
                  }}
                />
                <Button variant="secondary" onClick={addLocality}>
                  Add
                </Button>
              </div>
              {localities.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {localities.map((loc) => (
                    <span
                      key={loc}
                      className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-soft px-3 py-1 text-xs font-medium text-accent"
                    >
                      {loc}
                      <button
                        type="button"
                        aria-label={`Remove ${loc}`}
                        onClick={() => setLocalities((prev) => prev.filter((item) => item !== loc))}
                        className="hover:text-red-600"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </section>

          {/* 10 Lifestyle Selection Cards */}
          <section className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-navy">Lifestyle &amp; living habits</h2>
              <p className="text-xs text-ink-muted">
                Pick the option that fits you best and mark each item as Must-have, Preferred, or Flexible.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {PREFERENCE_GROUPS.map((group) => {
                const state = groupState[group.category] || { choice: '', level: 'PREFERRED', isPrivate: false };
                return (
                  <div
                    key={group.category}
                    className="rounded-card border border-border bg-surface p-5 shadow-card space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-navy">{group.title}</h3>
                        <p className="text-xs text-ink-muted">{group.description}</p>
                      </div>
                      <select
                        aria-label={`${group.title} priority`}
                        value={state.level}
                        onChange={(e) => updateGroup(group.category, { level: e.target.value })}
                        className="rounded-lg border border-border-strong bg-surface-subtle px-2 py-1 text-[11px] font-medium text-ink"
                      >
                        <option value="MUST">Must-have</option>
                        <option value="PREFERRED">Preferred</option>
                        <option value="FLEXIBLE">Flexible</option>
                      </select>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {group.options.map((opt) => {
                        const selected = state.choice.toLowerCase() === opt.value.toLowerCase();
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            aria-pressed={selected}
                            onClick={() =>
                              updateGroup(group.category, {
                                choice: selected ? '' : opt.value,
                              })
                            }
                            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                              selected
                                ? 'border-navy bg-navy text-white shadow-sm'
                                : 'border-border bg-surface-subtle text-ink-secondary hover:border-border-strong hover:bg-navy-soft'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {group.hasPrivacyControl ? (
                      <div className="pt-2 border-t border-border flex items-start gap-2">
                        <LockIcon size={13} className="mt-1 text-ink-muted" />
                        <Checkbox
                          id="pref-smoking-private"
                          label="Keep smoking preference private"
                          description="Still used silently in compatibility checks, without naming it in match summaries."
                          checked={state.isPrivate}
                          onChange={(e) => updateGroup(group.category, { isPrivate: e.target.checked })}
                        />
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Custom Preference Rows */}
          <section className="rounded-card border border-border bg-surface-subtle p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h2 className="text-sm font-semibold text-navy">Custom preferences (optional)</h2>
                <p className="text-xs text-ink-muted">Add any extra household expectations not listed above.</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setCustomRows((prev) => [...prev, { category: '', value: '', level: 'FLEXIBLE' }])
                }
              >
                + Add custom
              </Button>
            </div>

            {customRows.length > 0 ? (
              <div className="space-y-2">
                {customRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <Input
                      type="text"
                      placeholder="Category"
                      value={row.category}
                      onChange={(e) =>
                        setCustomRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, category: e.target.value } : r)),
                        )
                      }
                      className="sm:col-span-4"
                    />
                    <Input
                      type="text"
                      placeholder="Value"
                      value={row.value}
                      onChange={(e) =>
                        setCustomRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)),
                        )
                      }
                      className="sm:col-span-4"
                    />
                    <Select
                      value={row.level}
                      onChange={(e) =>
                        setCustomRows((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, level: e.target.value } : r)),
                        )
                      }
                      className="sm:col-span-3"
                    >
                      <option value="MUST">Must-have</option>
                      <option value="PREFERRED">Preferred</option>
                      <option value="FLEXIBLE">Flexible</option>
                    </Select>
                    <button
                      type="button"
                      onClick={() => setCustomRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 text-xs text-ink-muted hover:text-red-600 text-left sm:text-center"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <Button type="submit" size="lg" loading={saving}>
              {saving ? 'Saving...' : 'Save preferences'}
            </Button>
          </div>
        </form>
      )}
    </Layout>
  );
}
