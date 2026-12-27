import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { COMMON_TIMEZONES, LIFESTYLE_SUGGESTIONS } from '../lib/constants';
import { buildIsoPair, formatClockInTz } from '../lib/scheduleTime';
import CameraPhotoCapture from '../components/profile/CameraPhotoCapture';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  Badge,
  Button,
  Card,
  CheckCircleIcon,
  CheckIcon,
  Checkbox,
  FormField,
  Input,
  Logo,
  Select,
  SkeletonCard,
  Textarea,
  useToast,
} from '../components/ui';

const STEPS = [
  { id: 1, title: 'Basic profile', short: 'Profile' },
  { id: 2, title: 'Occupation & relocation', short: 'Relocation' },
  { id: 3, title: 'City, area & budget', short: 'Location' },
  { id: 4, title: 'Lifestyle preferences', short: 'Lifestyle' },
  { id: 5, title: 'Daily schedule', short: 'Schedule' },
  { id: 6, title: 'Review & publish', short: 'Publish' },
];

const OCCUPATION_CHIPS = [
  'Student',
  'Intern',
  'Software Engineer',
  'Product Designer',
  'Consultant',
  'Data Analyst',
];

const EMPTY_LIFESTYLE = { category: '', value: '', level: 'PREFERRED' };

function toDateInput(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

function formatLifestyleVal(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function storageKey(userId) {
  return `roommy_onboarding_step_${userId}`;
}

export default function Onboarding() {
  const { user, logout, refreshUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const googlePrefilled = location.state?.googlePrefilled || null;

  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Basic profile
  const [displayName, setDisplayName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(googlePrefilled?.avatarUrl || '');
  const [showAvatar, setShowAvatar] = useState(false);
  const [bio, setBio] = useState('');

  // Step 2: Occupation & relocation
  const [occupationType, setOccupationType] = useState('');
  const [moveWindowStart, setMoveWindowStart] = useState('');
  const [moveWindowEnd, setMoveWindowEnd] = useState('');
  const [moveFlexibilityDays, setMoveFlexibilityDays] = useState('7');

  // Step 3: City, area & budget
  const [cityId, setCityId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [locationLevel, setLocationLevel] = useState('PREFERRED');
  const [minMonthly, setMinMonthly] = useState('');
  const [maxMonthly, setMaxMonthly] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [expenseAssumptions, setExpenseAssumptions] = useState('');

  // Step 4: Lifestyle preferences (pre-seeded with all required compatibility traits)
  const [lifestyleRows, setLifestyleRows] = useState([
    { category: 'Cleanliness', value: '', level: 'PREFERRED' },
    { category: 'Food habits', value: '', level: 'PREFERRED' },
    { category: 'Smoking', value: '', level: 'MUST' },
    { category: 'Drinking', value: '', level: 'PREFERRED' },
  ]);

  // Step 5: Daily schedule
  const [schedules, setSchedules] = useState([]);
  const [schedCategory, setSchedCategory] = useState('Sleep');
  const [startClock, setStartClock] = useState('23:00');
  const [endClock, setEndClock] = useState('07:00');
  const [dayPattern, setDayPattern] = useState('WEEKDAYS');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [approximate, setApproximate] = useState(true);
  const [addingBlock, setAddingBlock] = useState(false);

  // Step 6: Visibility (defaults to HIDDEN / private until user opts in)
  const [visibility, setVisibility] = useState('HIDDEN');
  const [onboardingChecklist, setOnboardingChecklist] = useState(null);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [profileRes, prefsRes, schedRes] = await Promise.all([
        api.get('/profile/me'),
        api.get('/profile/preferences'),
        api.get('/schedules'),
      ]);

      const prof = profileRes.data.profile || {};
      const prefs = prefsRes.data.preferences || {};
      const scheds = schedRes.data.schedules || [];

      setDisplayName(prof.displayName || '');
      setAvatarUrl(prof.avatarUrl || googlePrefilled?.avatarUrl || '');
      setShowAvatar(Boolean(prof.showAvatar));
      setBio(prof.bio || '');
      setOccupationType(prof.occupationType || '');
      setVisibility(prof.visibility || 'HIDDEN');
      setOnboardingChecklist(prof.onboarding || null);

      if (prefs.movePreference) {
        setMoveWindowStart(toDateInput(prefs.movePreference.moveWindowStart));
        setMoveWindowEnd(toDateInput(prefs.movePreference.moveWindowEnd));
        setMoveFlexibilityDays(
          prefs.movePreference.moveFlexibilityDays !== null && prefs.movePreference.moveFlexibilityDays !== undefined
            ? String(prefs.movePreference.moveFlexibilityDays)
            : '7',
        );
      }

      if (prefs.locationPreference) {
        setCityId(prefs.locationPreference.cityId || '');
        setAreaId(prefs.locationPreference.areaId || '');
        setLocationLevel(prefs.locationPreference.level || 'PREFERRED');
      }

      if (prefs.budgetPreference) {
        setMinMonthly(prefs.budgetPreference.minMonthly ?? '');
        setMaxMonthly(prefs.budgetPreference.maxMonthly ?? '');
        setCurrency(prefs.budgetPreference.currency || 'INR');
        setExpenseAssumptions(prefs.budgetPreference.expenseAssumptions || '');
      }

      if (prefs.lifestylePreferences && prefs.lifestylePreferences.length > 0) {
        setLifestyleRows(
          prefs.lifestylePreferences.map((item) => ({
            category: item.category || '',
            value: formatLifestyleVal(item.value),
            level: item.level || 'FLEXIBLE',
          })),
        );
      }

      setSchedules(scheds);

      // Resume saved step if present
      if (user?.id) {
        const saved = Number(localStorage.getItem(storageKey(user.id)));
        if (saved >= 1 && saved <= 6) {
          setStep(saved);
        }
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load your onboarding progress.');
    } finally {
      setLoading(false);
    }
  }

  function rememberStep(nextStep) {
    setStep(nextStep);
    if (user?.id) {
      localStorage.setItem(storageKey(user.id), String(nextStep));
    }
  }

  function updateLifestyleRow(index, field, val) {
    setLifestyleRows((rows) => rows.map((row, i) => (i === index ? { ...row, [field]: val } : row)));
  }

  function addLifestyleRow(category = '') {
    setLifestyleRows((rows) => {
      if (category && rows.some((r) => r.category.trim().toLowerCase() === category.toLowerCase())) {
        return rows;
      }
      const emptyIdx = rows.findIndex((r) => !r.category.trim() && !r.value.trim());
      if (category && emptyIdx !== -1) {
        return rows.map((r, i) => (i === emptyIdx ? { category, value: '', level: 'PREFERRED' } : r));
      }
      return [...rows, { category, value: '', level: category ? 'PREFERRED' : 'FLEXIBLE' }];
    });
  }

  function removeLifestyleRow(index) {
    setLifestyleRows((rows) => (rows.length > 1 ? rows.filter((_, i) => i !== index) : [{ ...EMPTY_LIFESTYLE }]));
  }

  async function saveStep(targetStep) {
    setError('');
    if (targetStep === 1) {
      if (displayName.trim().length < 2) {
        setError('Please enter a display name (at least 2 characters).');
        return false;
      }
      await api.put('/profile/me', {
        displayName: displayName.trim(),
        bio: bio.trim(),
        showAvatar,
      });
      return true;
    }

    if (targetStep === 2) {
      if (moveWindowStart && moveWindowEnd && moveWindowEnd < moveWindowStart) {
        setError('Move-in end date must be on or after the start date.');
        return false;
      }
      await Promise.all([
        api.put('/profile/me', { occupationType: occupationType.trim() }),
        api.put('/profile/preferences', {
          movePreference: {
            moveWindowStart: moveWindowStart || null,
            moveWindowEnd: moveWindowEnd || null,
            moveFlexibilityDays: moveFlexibilityDays === '' ? null : Number(moveFlexibilityDays),
          },
        }),
      ]);
      return true;
    }

    if (targetStep === 3) {
      const min = minMonthly === '' ? null : Number(minMonthly);
      const max = maxMonthly === '' ? null : Number(maxMonthly);
      if (min !== null && max !== null && min > max) {
        setError('Minimum budget must be less than or equal to maximum budget.');
        return false;
      }
      await api.put('/profile/preferences', {
        locationPreference: {
          cityId: cityId.trim() || null,
          areaId: areaId.trim() || null,
          level: locationLevel,
        },
        budgetPreference: {
          minMonthly: min,
          maxMonthly: max,
          currency: currency.trim().toUpperCase() || 'INR',
          period: 'MONTHLY',
          expenseAssumptions: expenseAssumptions.trim() || null,
        },
      });
      return true;
    }

    if (targetStep === 4) {
      const cleaned = lifestyleRows
        .filter((row) => row.category.trim().length > 0)
        .map((row) => ({
          category: row.category.trim(),
          level: row.level,
          value: row.value.trim() ? row.value.trim() : null,
        }));
      await api.put('/profile/preferences', { lifestylePreferences: cleaned });
      return true;
    }

    if (targetStep === 5) {
      // Schedule blocks persist immediately on add/delete
      return true;
    }

    return true;
  }

  async function handleNext() {
    setSaving(true);
    try {
      const ok = await saveStep(step);
      if (!ok) return;
      if (step < 6) {
        rememberStep(step + 1);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to save this step.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAndExit() {
    setSaving(true);
    try {
      const ok = await saveStep(step);
      if (!ok) return;
      if (user?.id) localStorage.setItem(storageKey(user.id), String(step));
      if (user?.onboardingCompleted) {
        toast.info('Progress saved.');
        navigate('/profile');
      } else {
        toast.info('Progress saved — sign back in anytime to finish onboarding.');
        await logout();
        navigate('/login');
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to save progress.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAddSchedule(event) {
    event.preventDefault();
    if (!schedCategory.trim()) {
      setError('Please enter a schedule category.');
      return;
    }
    setError('');
    setAddingBlock(true);
    try {
      const tz = timezone.trim() || 'Asia/Kolkata';
      const { startTime, endTime } = buildIsoPair(startClock, endClock, tz);
      const res = await api.post('/schedules', {
        category: schedCategory.trim(),
        startTime,
        endTime,
        dayPattern,
        timezone: tz,
        approximate,
      });
      setSchedules((prev) => [...prev, res.data.schedule]);
      setSchedCategory('');
      toast.success('Schedule block added.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to add schedule block.');
    } finally {
      setAddingBlock(false);
    }
  }

  async function handleDeleteSchedule(id) {
    try {
      await api.delete(`/schedules/${id}`);
      setSchedules((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to delete schedule block.');
    }
  }

  async function handlePublish() {
    setError('');
    if (displayName.trim().length < 2) {
      setError('Please add a display name before publishing.');
      rememberStep(1);
      return;
    }
    setSaving(true);
    try {
      await api.post('/profile/onboarding/complete', {
        visibility,
        showAvatar,
      });
      await refreshUser();
      if (user?.id) localStorage.removeItem(storageKey(user.id));
      toast.success(
        visibility === 'PUBLIC'
          ? 'Onboarding complete! Explore your compatible matches.'
          : 'Onboarding complete! Your profile is saved privately.',
      );
      navigate(visibility === 'PUBLIC' ? '/matches' : '/profile', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Please complete all required onboarding fields first.');
      try {
        const refreshed = await api.get('/profile/me');
        setOnboardingChecklist(refreshed.data?.profile?.onboarding || null);
      } catch {
        // ignore refresh error
      }
    } finally {
      setSaving(false);
    }
  }

  const progressPct = Math.round(((step - 1) / (STEPS.length - 1)) * 100);
  const completedLifestyle = lifestyleRows.filter((r) => r.category.trim() && r.value.trim());

  const stepComplete = {
    1: displayName.trim().length >= 2,
    2: Boolean(occupationType.trim() || (moveWindowStart && moveWindowEnd)),
    3: Boolean(cityId.trim() || minMonthly !== '' || maxMonthly !== ''),
    4: completedLifestyle.length > 0,
    5: schedules.length > 0,
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-md">
        <div className="rm-container-wide flex h-16 items-center justify-between gap-4">
          <Link to="/" className="shrink-0">
            <Logo size={32} />
          </Link>
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={handleSaveAndExit} disabled={loading || saving}>
              Save &amp; continue later
            </Button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
              className="text-xs font-medium text-ink-muted hover:text-ink"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 rm-container-wide max-w-3xl py-8 sm:py-10 space-y-6">
        {/* Progress Stepper */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
            <span>Step {step} of {STEPS.length} — {STEPS[step - 1].title}</span>
            <span className="tabular-nums font-semibold text-navy">{progressPct}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-navy-soft overflow-hidden">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300 ease-smooth"
              style={{ width: `${Math.max(8, progressPct)}%` }}
            />
          </div>
          <nav aria-label="Onboarding steps" className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1">
            {STEPS.map((item) => {
              const active = item.id === step;
              const done = item.id < step || Boolean(stepComplete[item.id]);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => rememberStep(item.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-control border px-2 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'border-navy bg-navy text-white'
                      : done
                      ? 'border-accent-border bg-accent-soft text-accent'
                      : 'border-border bg-surface text-ink-secondary hover:bg-navy-soft'
                  }`}
                >
                  {done && !active ? <CheckIcon size={13} /> : <span className="tabular-nums">{item.id}</span>}
                  <span className="truncate">{item.short}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {loading ? (
          <SkeletonCard />
        ) : (
          <Card padding="lg" className="space-y-6">
            <div className="space-y-1">
              <Badge variant="accent">Step {step} of 6</Badge>
              <h1 className="text-2xl font-bold tracking-tight text-navy pt-1">
                {STEPS[step - 1].title}
              </h1>
              <p className="text-sm text-ink-secondary">
                {step === 1 && 'Start with how you want to appear in roommate discovery. Your email and phone remain private.'}
                {step === 2 && 'Share your broad occupation and target move-in timeline so matches line up with your schedule.'}
                {step === 3 && 'Only broad city and area names are used—never exact street addresses.'}
                {step === 4 && 'Declare habits and mark Must-have dealbreakers so ROOMMY flags conflicts transparently.'}
                {step === 5 && 'Add approximate recurring routine blocks in your timezone. Exact timetables are never shown publicly.'}
                {step === 6 && 'Review your details before publishing. You can pause discovery or edit anything later.'}
              </p>
            </div>

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
              >
                <AlertCircleIcon size={15} className="mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
            ) : null}

            {/* Step 1: Basic Profile */}
            {step === 1 ? (
              <div className="space-y-4">
                <CameraPhotoCapture
                  avatarUrl={avatarUrl || null}
                  showAvatar={showAvatar}
                  initials={(displayName || user?.email || 'RM').slice(0, 2).toUpperCase()}
                  onPhotoChange={(data) => {
                    setAvatarUrl(data?.avatarUrl || '');
                    if (typeof data?.showAvatar === 'boolean') setShowAvatar(data.showAvatar);
                  }}
                  onShowAvatarChange={(checked) => setShowAvatar(checked)}
                />

                {googlePrefilled?.needsDisplayName && displayName.trim().length < 2 ? (
                  <div className="rounded-control border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                    Your Google account did not share a name. Please enter your full name below to continue.
                  </div>
                ) : null}

                <FormField
                  id="ob-displayName"
                  label="Display name"
                  hint="First name or preferred nickname shown in matches."
                  required
                >
                  <Input
                    id="ob-displayName"
                    type="text"
                    maxLength={50}
                    placeholder="e.g. Aarav"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </FormField>

                <FormField
                  id="ob-bio"
                  label="Short bio (optional)"
                  hint={`${bio.length}/500 characters. Avoid pasting phone numbers, email addresses, or exact home addresses.`}
                >
                  <Textarea
                    id="ob-bio"
                    rows={4}
                    maxLength={500}
                    placeholder="Share a quick intro about your daily vibe, tidy habits, or what makes a great shared flat..."
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                  />
                </FormField>
              </div>
            ) : null}

            {/* Step 2: Occupation & Relocation */}
            {step === 2 ? (
              <div className="space-y-5">
                <FormField id="ob-occupation" label="Occupation type">
                  <Input
                    id="ob-occupation"
                    type="text"
                    maxLength={100}
                    placeholder="e.g. Software Engineer, Student, Intern"
                    value={occupationType}
                    onChange={(e) => setOccupationType(e.target.value)}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {OCCUPATION_CHIPS.map((role) => (
                      <button
                        key={role}
                        type="button"
                        onClick={() => setOccupationType(role)}
                        className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                          occupationType === role
                            ? 'border-navy bg-navy text-white'
                            : 'border-border bg-surface-subtle text-ink-secondary hover:bg-navy-soft'
                        }`}
                      >
                        {role}
                      </button>
                    ))}
                  </div>
                </FormField>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField id="ob-moveStart" label="Move-in from">
                    <Input
                      id="ob-moveStart"
                      type="date"
                      value={moveWindowStart}
                      onChange={(e) => setMoveWindowStart(e.target.value)}
                    />
                  </FormField>
                  <FormField id="ob-moveEnd" label="Move-in to">
                    <Input
                      id="ob-moveEnd"
                      type="date"
                      value={moveWindowEnd}
                      onChange={(e) => setMoveWindowEnd(e.target.value)}
                    />
                  </FormField>
                  <FormField id="ob-flex" label="Flexibility (days)">
                    <Input
                      id="ob-flex"
                      type="number"
                      min="0"
                      max="180"
                      value={moveFlexibilityDays}
                      onChange={(e) => setMoveFlexibilityDays(e.target.value)}
                    />
                  </FormField>
                </div>
              </div>
            ) : null}

            {/* Step 3: City, Area & Budget */}
            {step === 3 ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField id="ob-city" label="Preferred city">
                    <Input
                      id="ob-city"
                      type="text"
                      placeholder="e.g. Bengaluru"
                      value={cityId}
                      onChange={(e) => setCityId(e.target.value)}
                    />
                  </FormField>
                  <FormField id="ob-area" label="Broad area">
                    <Input
                      id="ob-area"
                      type="text"
                      placeholder="e.g. Indiranagar"
                      value={areaId}
                      onChange={(e) => setAreaId(e.target.value)}
                    />
                  </FormField>
                  <FormField id="ob-locLevel" label="Location priority">
                    <Select
                      id="ob-locLevel"
                      value={locationLevel}
                      onChange={(e) => setLocationLevel(e.target.value)}
                    >
                      <option value="MUST">Must-have</option>
                      <option value="PREFERRED">Preferred</option>
                      <option value="FLEXIBLE">Flexible</option>
                    </Select>
                  </FormField>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField id="ob-minBudget" label="Min monthly budget">
                    <Input
                      id="ob-minBudget"
                      type="number"
                      min="0"
                      placeholder="10000"
                      value={minMonthly}
                      onChange={(e) => setMinMonthly(e.target.value)}
                    />
                  </FormField>
                  <FormField id="ob-maxBudget" label="Max monthly budget">
                    <Input
                      id="ob-maxBudget"
                      type="number"
                      min="0"
                      placeholder="18000"
                      value={maxMonthly}
                      onChange={(e) => setMaxMonthly(e.target.value)}
                    />
                  </FormField>
                  <FormField id="ob-currency" label="Currency">
                    <Input
                      id="ob-currency"
                      type="text"
                      maxLength={3}
                      className="uppercase"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                    />
                  </FormField>
                </div>

                <FormField
                  id="ob-expenses"
                  label="Expense assumptions (optional)"
                  hint="Helps clarify whether your budget includes utilities, Wi-Fi, or maintenance."
                >
                  <Input
                    id="ob-expenses"
                    type="text"
                    maxLength={300}
                    placeholder="e.g. Utilities and Wi-Fi split equally"
                    value={expenseAssumptions}
                    onChange={(e) => setExpenseAssumptions(e.target.value)}
                  />
                </FormField>
              </div>
            ) : null}

            {/* Step 4: Lifestyle Preferences */}
            {step === 4 ? (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {LIFESTYLE_SUGGESTIONS.map((item) => (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => addLifestyleRow(item.category)}
                      className="rounded-full border border-border bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-secondary hover:bg-navy-soft hover:text-ink"
                    >
                      + {item.category}
                    </button>
                  ))}
                </div>

                <div className="space-y-2.5">
                  {lifestyleRows.map((row, idx) => {
                    const suggestion = LIFESTYLE_SUGGESTIONS.find(
                      (s) => s.category.toLowerCase() === row.category.trim().toLowerCase(),
                    );
                    return (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <Input
                          type="text"
                          placeholder="Category"
                          value={row.category}
                          onChange={(e) => updateLifestyleRow(idx, 'category', e.target.value)}
                          className="sm:col-span-4"
                        />
                        <Input
                          type="text"
                          placeholder={suggestion?.placeholder || 'Value (e.g. no, high)'}
                          value={row.value}
                          onChange={(e) => updateLifestyleRow(idx, 'value', e.target.value)}
                          className="sm:col-span-4"
                        />
                        <Select
                          value={row.level}
                          onChange={(e) => updateLifestyleRow(idx, 'level', e.target.value)}
                          className="sm:col-span-3"
                        >
                          <option value="MUST">Must-have</option>
                          <option value="PREFERRED">Preferred</option>
                          <option value="FLEXIBLE">Flexible</option>
                        </Select>
                        <button
                          type="button"
                          onClick={() => removeLifestyleRow(idx)}
                          className="sm:col-span-1 text-xs font-medium text-ink-muted hover:text-red-600 text-left sm:text-center"
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                </div>

                <Button variant="secondary" size="sm" onClick={() => addLifestyleRow('')}>
                  + Add custom preference
                </Button>
              </div>
            ) : null}

            {/* Step 5: Daily Schedule */}
            {step === 5 ? (
              <div className="space-y-5">
                <form onSubmit={handleAddSchedule} className="rounded-card border border-border bg-surface-subtle p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <FormField id="ob-schedCat" label="Routine label" required>
                      <Input
                        id="ob-schedCat"
                        type="text"
                        placeholder="Sleep, Work, Quiet hours"
                        value={schedCategory}
                        onChange={(e) => setSchedCategory(e.target.value)}
                      />
                    </FormField>
                    <FormField id="ob-startClock" label="Start time" required>
                      <Input
                        id="ob-startClock"
                        type="time"
                        value={startClock}
                        onChange={(e) => setStartClock(e.target.value)}
                      />
                    </FormField>
                    <FormField id="ob-endClock" label="End time" required>
                      <Input
                        id="ob-endClock"
                        type="time"
                        value={endClock}
                        onChange={(e) => setEndClock(e.target.value)}
                      />
                    </FormField>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <FormField id="ob-dayPattern" label="Days">
                      <Select id="ob-dayPattern" value={dayPattern} onChange={(e) => setDayPattern(e.target.value)}>
                        <option value="WEEKDAYS">Weekdays</option>
                        <option value="WEEKENDS">Weekends</option>
                        <option value="DAILY">Daily</option>
                      </Select>
                    </FormField>
                    <FormField id="ob-tz" label="Timezone (IANA)">
                      <Input
                        id="ob-tz"
                        type="text"
                        list="ob-timezones"
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                      />
                      <datalist id="ob-timezones">
                        {COMMON_TIMEZONES.map((tz) => (
                          <option key={tz} value={tz} />
                        ))}
                      </datalist>
                    </FormField>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <Checkbox
                      id="ob-approx"
                      label="Mark as approximate"
                      checked={approximate}
                      onChange={(e) => setApproximate(e.target.checked)}
                    />
                    <Button type="submit" size="sm" variant="accent" loading={addingBlock}>
                      Add routine block
                    </Button>
                  </div>
                </form>

                {schedules.length === 0 ? (
                  <p className="text-xs text-ink-muted text-center py-2">
                    No blocks added yet. You can add Sleep/Work now or continue and update later.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {schedules.map((block) => (
                      <li
                        key={block.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-surface px-4 py-3 text-sm"
                      >
                        <div>
                          <p className="font-semibold text-navy">
                            {block.category} · {block.dayPattern || 'DAILY'}
                            {block.approximate ? ' (approx.)' : ''}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {formatClockInTz(block.startTime, block.timezone)} → {formatClockInTz(block.endTime, block.timezone)} ({block.timezone})
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSchedule(block.id)}
                          className="text-xs font-medium text-red-600 hover:underline"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            {/* Step 6: Review & Publish */}
            {step === 6 ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-control border border-border bg-surface-subtle p-4 space-y-1">
                    <div className="flex justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Profile</span>
                      <button type="button" onClick={() => rememberStep(1)} className="text-xs font-medium text-accent hover:underline">Edit</button>
                    </div>
                    <p className="font-semibold text-navy">{displayName || 'Not set'}</p>
                    <p className="text-xs text-ink-secondary line-clamp-2">{bio || 'No bio added'}</p>
                  </div>

                  <div className="rounded-control border border-border bg-surface-subtle p-4 space-y-1">
                    <div className="flex justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Relocation</span>
                      <button type="button" onClick={() => rememberStep(2)} className="text-xs font-medium text-accent hover:underline">Edit</button>
                    </div>
                    <p className="font-semibold text-navy">{occupationType || 'Not set'}</p>
                    <p className="text-xs text-ink-secondary">
                      {moveWindowStart || moveWindowEnd
                        ? `${moveWindowStart || 'Flexible'} → ${moveWindowEnd || 'Flexible'} (±${moveFlexibilityDays || 0}d)`
                        : 'Move-in window not set'}
                    </p>
                  </div>

                  <div className="rounded-control border border-border bg-surface-subtle p-4 space-y-1">
                    <div className="flex justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Location &amp; Budget</span>
                      <button type="button" onClick={() => rememberStep(3)} className="text-xs font-medium text-accent hover:underline">Edit</button>
                    </div>
                    <p className="font-semibold text-navy">
                      {[areaId, cityId].filter(Boolean).join(', ') || 'Location not set'}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {minMonthly !== '' || maxMonthly !== ''
                        ? `${currency} ${minMonthly || 0} – ${maxMonthly || 'open'}/mo`
                        : 'Budget not set'}
                    </p>
                  </div>

                  <div className="rounded-control border border-border bg-surface-subtle p-4 space-y-1">
                    <div className="flex justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Lifestyle &amp; Schedule</span>
                      <button type="button" onClick={() => rememberStep(4)} className="text-xs font-medium text-accent hover:underline">Edit</button>
                    </div>
                    <p className="font-semibold text-navy">
                      {completedLifestyle.length} lifestyle trait{completedLifestyle.length === 1 ? '' : 's'}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {schedules.length} routine block{schedules.length === 1 ? '' : 's'} added
                    </p>
                  </div>
                </div>

                <FormField
                  id="ob-visibility"
                  label="Discovery visibility"
                  hint="Profiles stay private by default until you explicitly choose to become discoverable."
                >
                  <Select id="ob-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
                    <option value="HIDDEN">Hidden — stay private (default)</option>
                    <option value="PRIVATE">Private — hidden from discovery</option>
                    <option value="PUBLIC">Public — visible in roommate discovery</option>
                  </Select>
                </FormField>

                {onboardingChecklist?.missingFields?.length > 0 ? (
                  <div className="rounded-control border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
                    <p className="font-semibold">Still needed before publishing:</p>
                    <p>{onboardingChecklist.missingFields.join(' · ')}</p>
                  </div>
                ) : null}

                <div className="flex items-start gap-2.5 rounded-control border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                  <CheckCircleIcon size={16} className="mt-0.5 text-emerald-600" />
                  <span>
                    Privacy promise: exact schedules, addresses, email addresses, and phone numbers are never shown during discovery.
                  </span>
                </div>
              </div>
            ) : null}

            {/* Footer Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
              <Button
                variant="secondary"
                disabled={step === 1 || saving}
                onClick={() => {
                  setError('');
                  rememberStep(Math.max(1, step - 1));
                }}
              >
                Back
              </Button>

              {step < 6 ? (
                <Button
                  loading={saving}
                  rightIcon={<ArrowRightIcon size={16} />}
                  onClick={handleNext}
                >
                  {saving ? 'Saving...' : 'Save & continue'}
                </Button>
              ) : (
                <Button
                  variant="accent"
                  size="lg"
                  loading={saving}
                  rightIcon={<ArrowRightIcon size={16} />}
                  onClick={handlePublish}
                >
                  {saving ? 'Publishing...' : 'Publish & explore matches'}
                </Button>
              )}
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
