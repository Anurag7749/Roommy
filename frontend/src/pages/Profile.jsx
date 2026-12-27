import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import ConfirmModal from '../components/ConfirmModal';
import CameraPhotoCapture from '../components/profile/CameraPhotoCapture';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import {
  AlertCircleIcon,
  Badge,
  Button,
  Card,
  CheckCircleIcon,
  EyeOffIcon,
  FormField,
  Input,
  LockIcon,
  SkeletonCard,
  Textarea,
  useToast,
} from '../components/ui';

const VISIBILITY_OPTIONS = [
  {
    value: 'PUBLIC',
    label: 'Members only (Recommended)',
    desc: 'Visible in discovery to signed-in ROOMMY members. Email, phone, and exact address stay hidden.',
  },
  {
    value: 'PRIVATE',
    label: 'Connections only',
    desc: 'Hidden from discovery feeds. Only existing accepted connections can see your summary.',
  },
  {
    value: 'HIDDEN',
    label: 'Hidden / Draft',
    desc: 'Completely hidden from discovery while you finish editing your profile.',
  },
];

const OCCUPATION_CHIPS = [
  'Student',
  'Intern',
  'Software Engineer',
  'Product Designer',
  'Consultant',
  'Data Analyst',
];

function getInitials(name, email) {
  const source = (name || email || 'R').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function toDateInput(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

export default function Profile() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [initial, setInitial] = useState(null);
  const [displayName, setDisplayName] = useState('');
  const [occupationType, setOccupationType] = useState('');
  const [bio, setBio] = useState('');
  const [currentCity, setCurrentCity] = useState('');
  const [preferredCity, setPreferredCity] = useState('');
  const [preferredArea, setPreferredArea] = useState('');
  const [moveWindowStart, setMoveWindowStart] = useState('');
  const [moveWindowEnd, setMoveWindowEnd] = useState('');
  const [moveFlexibilityDays, setMoveFlexibilityDays] = useState('');
  const [visibility, setVisibility] = useState('PUBLIC');
  const [accountStatus, setAccountStatus] = useState('ACTIVE');
  const [completionPct, setCompletionPct] = useState(0);
  const [avatarUrl, setAvatarUrl] = useState(null);
  const [showAvatar, setShowAvatar] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pausing, setPausing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const [savedAt, setSavedAt] = useState(null);

  useEffect(() => {
    loadProfile();
  }, []);

  async function loadProfile() {
    setLoading(true);
    setError('');
    try {
      const [profileRes, prefsRes] = await Promise.all([
        api.get('/profile/me'),
        api.get('/profile/preferences'),
      ]);
      const data = profileRes.data.profile || {};
      const prefs = prefsRes.data.preferences || {};

      const snapshot = {
        displayName: data.displayName || '',
        occupationType: data.occupationType || '',
        bio: data.bio || '',
        currentCity: data.currentCity || '',
        preferredCity: prefs.locationPreference?.cityId || data.preferredCity || '',
        preferredArea: prefs.locationPreference?.areaId || data.preferredArea || '',
        moveWindowStart: toDateInput(prefs.movePreference?.moveWindowStart || data.moveWindowStart),
        moveWindowEnd: toDateInput(prefs.movePreference?.moveWindowEnd || data.moveWindowEnd),
        moveFlexibilityDays:
          prefs.movePreference?.moveFlexibilityDays !== null &&
          prefs.movePreference?.moveFlexibilityDays !== undefined
            ? String(prefs.movePreference.moveFlexibilityDays)
            : '',
        visibility: data.visibility || 'PUBLIC',
      };

      setInitial(snapshot);
      applySnapshot(snapshot);
      setAccountStatus(data.accountStatus || 'ACTIVE');
      setAvatarUrl(data.avatarUrl || null);
      setShowAvatar(Boolean(data.showAvatar));
      setCompletionPct(typeof data.completionPercentage === 'number' ? data.completionPercentage : 0);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load your profile.');
    } finally {
      setLoading(false);
    }
  }

  function applySnapshot(s) {
    setDisplayName(s.displayName);
    setOccupationType(s.occupationType);
    setBio(s.bio);
    setCurrentCity(s.currentCity);
    setPreferredCity(s.preferredCity);
    setPreferredArea(s.preferredArea);
    setMoveWindowStart(s.moveWindowStart);
    setMoveWindowEnd(s.moveWindowEnd);
    setMoveFlexibilityDays(s.moveFlexibilityDays);
    setVisibility(s.visibility);
  }

  const currentSnapshot = useMemo(
    () => ({
      displayName,
      occupationType,
      bio,
      currentCity,
      preferredCity,
      preferredArea,
      moveWindowStart,
      moveWindowEnd,
      moveFlexibilityDays,
      visibility,
    }),
    [
      displayName,
      occupationType,
      bio,
      currentCity,
      preferredCity,
      preferredArea,
      moveWindowStart,
      moveWindowEnd,
      moveFlexibilityDays,
      visibility,
    ],
  );

  const isDirty = useMemo(() => {
    if (!initial) return false;
    return JSON.stringify(initial) !== JSON.stringify(currentSnapshot);
  }, [initial, currentSnapshot]);

  useEffect(() => {
    if (!isDirty) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  async function handleSubmit(event) {
    event?.preventDefault?.();
    setError('');

    if (displayName.trim().length < 2) {
      setError('Display name must be at least 2 characters.');
      return;
    }
    if (moveWindowStart && moveWindowEnd && moveWindowEnd < moveWindowStart) {
      setError('Move-in end date must be on or after the start date.');
      return;
    }

    setSaving(true);
    try {
      await Promise.all([
        api.put('/profile/me', {
          displayName: displayName.trim(),
          occupationType: occupationType.trim(),
          bio: bio.trim(),
          currentCity: currentCity.trim() || null,
          visibility,
        }),
        api.put('/profile/preferences', {
          locationPreference: {
            cityId: preferredCity.trim() || null,
            areaId: preferredArea.trim() || null,
          },
          movePreference: {
            moveWindowStart: moveWindowStart || null,
            moveWindowEnd: moveWindowEnd || null,
            moveFlexibilityDays: moveFlexibilityDays === '' ? null : Number(moveFlexibilityDays),
          },
        }),
      ]);

      const fresh = await api.get('/profile/me');
      setCompletionPct(
        typeof fresh.data.profile?.completionPercentage === 'number'
          ? fresh.data.profile.completionPercentage
          : completionPct,
      );
      setInitial({ ...currentSnapshot });
      setSavedAt(new Date());
      toast.success('Profile changes saved.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePause() {
    setError('');
    setPausing(true);
    const nextStatus = accountStatus === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
    try {
      const res = await api.put('/profile/me', { status: nextStatus });
      setAccountStatus(res.data.profile.accountStatus);
      toast.info(
        nextStatus === 'PAUSED'
          ? 'Discovery paused. Your profile is hidden from new matches.'
          : 'Discovery resumed. You are visible in matching again.',
      );
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update discovery status.');
    } finally {
      setPausing(false);
    }
  }

  async function handleDeleteAccount() {
    setError('');
    setDeleting(true);
    try {
      await api.delete('/profile/me');
      setUser(null);
      toast.info('Your account has been deleted and anonymized.');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to delete account.');
      setDeleting(false);
      setConfirmDelete(false);
    }
  }

  const initials = getInitials(displayName, user?.email);

  return (
    <Layout
      wide
      title="Your profile"
      subtitle="Manage how you appear to registered ROOMMY members. Email, phone, and exact addresses stay private."
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            to="/onboarding"
            className="inline-flex items-center rounded-control border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-navy-soft"
          >
            Setup wizard
          </Link>
          <Link
            to="/preferences"
            className="inline-flex items-center rounded-control bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
          >
            Edit preferences
          </Link>
        </div>
      }
    >
      {loading ? (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7"><SkeletonCard /></div>
          <div className="lg:col-span-5"><SkeletonCard /></div>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {isDirty ? (
            <div
              role="status"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-control border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              <span className="font-medium">You have unsaved changes on your profile.</span>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => applySnapshot(initial)}>
                  Discard
                </Button>
                <Button size="sm" loading={saving} onClick={handleSubmit}>
                  Save changes
                </Button>
              </div>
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
            <div className="flex items-center gap-2 rounded-control border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
              <CheckCircleIcon size={16} className="text-emerald-600" />
              <span>Saved at {savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</span>
            </div>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Main Form */}
            <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-6">
              {/* Avatar & Basic Info */}
              <div className="rounded-card border border-border bg-surface-subtle p-5 space-y-5">
                <CameraPhotoCapture
                  avatarUrl={avatarUrl}
                  showAvatar={showAvatar}
                  initials={initials}
                  onPhotoChange={(data) => {
                    setAvatarUrl(data?.avatarUrl || null);
                    if (typeof data?.showAvatar === 'boolean') setShowAvatar(data.showAvatar);
                  }}
                  onShowAvatarChange={async (checked) => {
                    setShowAvatar(checked);
                    try {
                      await api.put('/profile/me', { showAvatar: checked });
                      toast.info(checked ? 'Profile photo enabled for discovery.' : 'Profile photo hidden from discovery.');
                    } catch (err) {
                      setShowAvatar(!checked);
                      setError(err.response?.data?.error?.message || 'Unable to update photo visibility.');
                    }
                  }}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField id="pf-displayName" label="Display name" required>
                    <Input
                      id="pf-displayName"
                      type="text"
                      required
                      minLength={2}
                      maxLength={50}
                      placeholder="e.g. Aarav"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                    />
                  </FormField>

                  <FormField id="pf-occupation" label="Occupation">
                    <Input
                      id="pf-occupation"
                      type="text"
                      maxLength={100}
                      placeholder="Student, Software Engineer..."
                      value={occupationType}
                      onChange={(e) => setOccupationType(e.target.value)}
                    />
                  </FormField>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {OCCUPATION_CHIPS.map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setOccupationType(role)}
                      className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                        occupationType === role
                          ? 'border-navy bg-navy text-white'
                          : 'border-border bg-surface text-ink-secondary hover:bg-navy-soft'
                      }`}
                    >
                      {role}
                    </button>
                  ))}
                </div>

                <FormField
                  id="pf-bio"
                  label="Bio"
                  hint={`${bio.length}/500 characters. Keep contact details and exact addresses out of your bio.`}
                >
                  <Textarea
                    id="pf-bio"
                    rows={4}
                    maxLength={500}
                    placeholder="Share a quick intro about your daily routine, tidy habits, and ideal shared flat vibe."
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                  />
                </FormField>
              </div>

              {/* Cities & Moving Timeline */}
              <div className="rounded-card border border-border bg-surface-subtle p-5 space-y-4">
                <h2 className="text-base font-semibold text-navy">City &amp; moving timeline</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField id="pf-currentCity" label="Current city">
                    <Input
                      id="pf-currentCity"
                      type="text"
                      maxLength={100}
                      placeholder="e.g. Pune"
                      value={currentCity}
                      onChange={(e) => setCurrentCity(e.target.value)}
                    />
                  </FormField>
                  <FormField id="pf-preferredCity" label="Preferred city">
                    <Input
                      id="pf-preferredCity"
                      type="text"
                      maxLength={100}
                      placeholder="e.g. Bengaluru"
                      value={preferredCity}
                      onChange={(e) => setPreferredCity(e.target.value)}
                    />
                  </FormField>
                  <FormField id="pf-preferredArea" label="Broad area">
                    <Input
                      id="pf-preferredArea"
                      type="text"
                      maxLength={100}
                      placeholder="e.g. Indiranagar"
                      value={preferredArea}
                      onChange={(e) => setPreferredArea(e.target.value)}
                    />
                  </FormField>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField id="pf-moveStart" label="Move-in from">
                    <Input
                      id="pf-moveStart"
                      type="date"
                      value={moveWindowStart}
                      onChange={(e) => setMoveWindowStart(e.target.value)}
                    />
                  </FormField>
                  <FormField id="pf-moveEnd" label="Move-in to">
                    <Input
                      id="pf-moveEnd"
                      type="date"
                      value={moveWindowEnd}
                      onChange={(e) => setMoveWindowEnd(e.target.value)}
                    />
                  </FormField>
                  <FormField id="pf-flex" label="Flexibility (days)">
                    <Input
                      id="pf-flex"
                      type="number"
                      min="0"
                      max="180"
                      value={moveFlexibilityDays}
                      onChange={(e) => setMoveFlexibilityDays(e.target.value)}
                    />
                  </FormField>
                </div>
              </div>

              {/* Visibility Settings */}
              <div className="rounded-card border border-border bg-surface-subtle p-5 space-y-3">
                <div className="space-y-0.5">
                  <h2 className="text-base font-semibold text-navy">Visibility settings</h2>
                  <p className="text-xs text-ink-muted">
                    Choose who can discover your profile summary across ROOMMY.
                  </p>
                </div>
                <div className="space-y-2.5">
                  {VISIBILITY_OPTIONS.map((opt) => {
                    const selected = visibility === opt.value;
                    return (
                      <label
                        key={opt.value}
                        className={`flex items-start gap-3 rounded-control border p-3.5 cursor-pointer transition-colors ${
                          selected
                            ? 'border-accent bg-accent-soft/60'
                            : 'border-border bg-surface hover:bg-navy-soft/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name="visibility"
                          value={opt.value}
                          checked={selected}
                          onChange={() => setVisibility(opt.value)}
                          className="mt-0.5 text-accent focus:ring-accent"
                        />
                        <span className="text-sm">
                          <span className="font-semibold text-navy block">{opt.label}</span>
                          <span className="text-xs text-ink-secondary">{opt.desc}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3">
                {isDirty ? (
                  <Button variant="secondary" onClick={() => applySnapshot(initial)}>
                    Discard changes
                  </Button>
                ) : null}
                <Button type="submit" size="lg" loading={saving}>
                  {saving ? 'Saving...' : 'Save profile'}
                </Button>
              </div>
            </form>

            {/* Right: Completion, Discovery Status, Preview & Danger Zone */}
            <aside className="lg:col-span-5 space-y-5">
              {/* Completion Card */}
              <Card padding="md" className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-navy">Profile completion</h2>
                  <span className="text-sm font-bold text-accent tabular-nums">{completionPct}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-navy-soft overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-300"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
                <p className="text-xs text-ink-muted">
                  Complete your <Link to="/preferences" className="font-medium text-navy underline">preferences</Link> and{' '}
                  <Link to="/schedule" className="font-medium text-navy underline">schedule</Link> to raise match coverage to 100%.
                </p>
              </Card>

              {/* Discovery Status */}
              <Card padding="md" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-navy">Discovery status</h2>
                  <Badge variant={accountStatus === 'PAUSED' ? 'warning' : 'success'}>
                    {accountStatus === 'PAUSED' ? 'Paused' : 'Active'}
                  </Badge>
                </div>
                <p className="text-xs text-ink-secondary">
                  {accountStatus === 'PAUSED'
                    ? 'You are hidden from new discovery matches until you resume.'
                    : 'Your profile participates in matching based on your visibility setting.'}
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  loading={pausing}
                  onClick={handleTogglePause}
                >
                  {accountStatus === 'PAUSED' ? 'Resume discovery' : 'Pause discovery'}
                </Button>
              </Card>

              {/* Live Profile Preview */}
              <Card padding="md" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-navy">Live discovery preview</h2>
                  <Badge variant="neutral">
                    {visibility === 'PUBLIC' ? 'Visible to members' : 'Hidden'}
                  </Badge>
                </div>

                <div className="rounded-control border border-border bg-surface-subtle p-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
                      {initials}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy truncate">
                        {displayName || 'Your name'}
                      </p>
                      <p className="text-xs text-ink-muted truncate">
                        {[
                          occupationType || null,
                          [preferredArea, preferredCity].filter(Boolean).join(', ') || null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Broad details not set'}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    {bio || 'Your short bio will appear here once added.'}
                  </p>
                  {currentCity ? (
                    <p className="text-[11px] text-ink-muted">Currently in {currentCity}</p>
                  ) : null}
                  {moveWindowStart || moveWindowEnd ? (
                    <p className="text-[11px] text-ink-muted">
                      Target move: {moveWindowStart || 'Flexible'} – {moveWindowEnd || 'Flexible'}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5 text-[11px] text-ink-muted">
                  <p className="flex items-center gap-1.5">
                    <LockIcon size={12} /> Email and phone never appear in discovery.
                  </p>
                  <p className="flex items-center gap-1.5">
                    <EyeOffIcon size={12} /> Exact addresses are never stored or shared.
                  </p>
                </div>
              </Card>

              {/* Danger Zone */}
              <div className="rounded-card border border-red-200 bg-red-50/70 p-5 space-y-3">
                <h2 className="text-sm font-semibold text-red-900">Danger zone</h2>
                <p className="text-xs leading-relaxed text-red-800">
                  Deleting your account permanently anonymizes your profile, clears all preferences and schedules, revokes active connections and chats, removes group memberships, and signs out every session.
                </p>
                <Button variant="danger-outline" size="sm" onClick={() => setConfirmDelete(true)}>
                  Delete account
                </Button>
              </div>
            </aside>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmDelete}
        title="Permanently delete your account?"
        description="This action cannot be undone. Your profile will be anonymized, all preferences and schedules cleared, connections and chats revoked, and all sessions signed out."
        confirmLabel="Delete account"
        busy={deleting}
        onConfirm={handleDeleteAccount}
        onCancel={() => setConfirmDelete(false)}
      />
    </Layout>
  );
}
