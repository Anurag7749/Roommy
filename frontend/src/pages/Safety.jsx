import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout';
import ConfirmModal from '../components/ConfirmModal';
import GoogleAuthButton from '../components/auth/GoogleAuthButton';
import PasswordInput, { PasswordStrengthMeter } from '../components/auth/PasswordInput';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import {
  AlertCircleIcon,
  Badge,
  BanIcon,
  Button,
  Card,
  CheckCircleIcon,
  FlagIcon,
  FormField,
  Input,
  LockIcon,
  Select,
  ShieldIcon,
  SkeletonCard,
  Textarea,
  useToast,
} from '../components/ui';

const REPORT_CATEGORIES = ['Harassment', 'Spam', 'Scam or money request', 'Fake profile', 'Inappropriate content', 'Other'];

const SAFETY_GUIDELINES = [
  {
    title: 'Never send money or deposits early',
    body: 'ROOMMY never processes rent, brokerage, or deposits. Meet in person or on video first and verify housing independently before any financial commitment.',
  },
  {
    title: 'Meet in public places first',
    body: 'Arrange first introductions at a café, campus hub, or other busy public location during daylight hours, and let a friend know where you are going.',
  },
  {
    title: 'Keep contact info private until ready',
    body: 'Use ROOMMY’s private chat after mutual acceptance. Share email or phone only when comfortable, and remember revoking consent cannot retract details already seen.',
  },
  {
    title: 'Verify identity & tenancy independently',
    body: 'Compatibility scores reflect declared preferences—not background checks or tenancy guarantees. Ask clear questions and review lease terms carefully.',
  },
  {
    title: 'Block & report red flags immediately',
    body: 'Blocking instantly revokes connections, closes chat, and hides both profiles. Submit a report whenever someone pressures you, misrepresents themselves, or behaves abusively.',
  },
];

export default function Safety() {
  const [searchParams] = useSearchParams();
  const { setUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const initialTab = searchParams.get('tab') || (searchParams.get('targetId') ? 'safety' : 'safety');
  const [tab, setTab] = useState(initialTab);

  // Safety / Blocks / Reports
  const [blocks, setBlocks] = useState([]);
  const [reports, setReports] = useState([]);
  const [connections, setConnections] = useState([]);
  const [targetType, setTargetType] = useState(searchParams.get('targetType') || 'USER');
  const [targetId, setTargetId] = useState(searchParams.get('targetId') || '');
  const [targetLabel, setTargetLabel] = useState(searchParams.get('label') || '');
  const [category, setCategory] = useState('');
  const [details, setDetails] = useState('');
  const [blockInput, setBlockInput] = useState('');
  const [pendingBlockId, setPendingBlockId] = useState(null);
  const [blocking, setBlocking] = useState(false);

  // Security / Sessions / Password / Verification / OAuth
  const [sessions, setSessions] = useState([]);
  const [verification, setVerification] = useState(null);
  const [oauthAccounts, setOauthAccounts] = useState([]);
  const [hasPassword, setHasPassword] = useState(true);
  const [unlinkingGoogle, setUnlinkingGoogle] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [confirmRevokeAll, setConfirmRevokeAll] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [blocksRes, reportsRes, connsRes, sessRes, verRes, oauthRes] = await Promise.all([
        api.get('/blocks'),
        api.get('/reports/mine'),
        api.get('/connections'),
        api.get('/auth/sessions'),
        api.get('/auth/verification'),
        api.get('/auth/oauth'),
      ]);
      setBlocks(blocksRes.data.blocks || []);
      setReports(reportsRes.data.reports || []);
      setConnections(
        (connsRes.data.connections || []).filter((c) => c.status === 'ACCEPTED' || c.status === 'PENDING'),
      );
      setSessions(sessRes.data.sessions || []);
      setVerification(verRes.data.verification || null);
      setOauthAccounts(oauthRes.data.accounts || []);
      setHasPassword(oauthRes.data.hasPassword !== false);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load Safety & Trust Centre.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmBlock() {
    if (!pendingBlockId) return;
    setBlocking(true);
    setError('');
    try {
      await api.post('/blocks', { blockedId: pendingBlockId });
      setBlockInput('');
      setPendingBlockId(null);
      toast.info('User blocked. Active connections, chats, and contact sharing were revoked.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to block user.');
      setPendingBlockId(null);
    } finally {
      setBlocking(false);
    }
  }

  async function handleUnblock(blockedId) {
    setError('');
    try {
      await api.delete(`/blocks/${blockedId}`);
      toast.success('User unblocked.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to unblock user.');
    }
  }

  async function handleReport(event) {
    event.preventDefault();
    setError('');
    try {
      await api.post('/reports', {
        targetType,
        targetId: targetId.trim(),
        category: category.trim(),
        details: details.trim() || null,
      });
      setTargetId('');
      setTargetLabel('');
      setCategory('');
      setDetails('');
      toast.success('Report submitted to the audited moderation queue.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to submit report.');
    }
  }

  async function handleRevokeSession(session) {
    setError('');
    try {
      await api.delete(`/auth/sessions/${session.id}`);
      if (session.isCurrent) {
        setUser(null);
        navigate('/login', { replace: true });
        return;
      }
      toast.success('Session signed out.');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to revoke session.');
    }
  }

  async function handleRevokeOthers() {
    setError('');
    try {
      const res = await api.post('/auth/sessions/revoke-others');
      setConfirmRevokeAll(false);
      toast.success(`Signed out ${res.data.revokedCount} other active session(s).`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to revoke other sessions.');
      setConfirmRevokeAll(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New passwords do not match.');
      return;
    }
    setChangingPass(true);
    try {
      const res = await api.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      toast.success(
        `Password updated. ${res.data.revokedOtherSessions} other session(s) signed out.`,
      );
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to change password.');
    } finally {
      setChangingPass(false);
    }
  }

  const tabs = [
    { key: 'safety', label: 'Block & Report', Icon: FlagIcon },
    { key: 'security', label: 'Account Security & Sessions', Icon: LockIcon },
    { key: 'verification', label: 'Verification', Icon: CheckCircleIcon },
    { key: 'guidelines', label: 'Safety Guidelines', Icon: ShieldIcon },
  ];

  return (
    <Layout
      wide
      title="Safety & Trust Centre"
      subtitle="Manage blocks, reports, active sessions, account security, and privacy controls—all enforced directly on the backend."
    >
      {/* Tabs */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-border pb-3">
        {tabs.map(({ key, label, Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-control px-3 py-2 text-xs font-semibold transition-colors ${
                active ? 'bg-navy text-white' : 'bg-surface-subtle text-ink-secondary hover:bg-navy-soft hover:text-ink'
              }`}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {error ? (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircleIcon size={17} className="mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 space-y-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          {/* Tab 1: Block & Report */}
          {tab === 'safety' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Blocks */}
              <Card padding="md" className="lg:col-span-5 space-y-4">
                <div className="flex items-center gap-2">
                  <BanIcon size={17} className="text-red-600" />
                  <h2 className="text-base font-semibold text-navy">Blocked users ({blocks.length})</h2>
                </div>
                <p className="text-xs text-ink-secondary">
                  Blocking immediately revokes connections, closes shared chat, withdraws contact consent, and hides both profiles.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (blockInput.trim()) setPendingBlockId(blockInput.trim());
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  {connections.length > 0 ? (
                    <select
                      value={blockInput}
                      onChange={(e) => setBlockInput(e.target.value)}
                      className="rm-control flex-1"
                    >
                      <option value="">Select connected/pending user...</option>
                      {connections.map((c) => (
                        <option key={c.peer.userId} value={c.peer.userId}>
                          {c.peer.displayName || 'Unnamed user'}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      type="text"
                      placeholder="User UUID to block"
                      value={blockInput}
                      onChange={(e) => setBlockInput(e.target.value)}
                      className="flex-1"
                    />
                  )}
                  <Button type="submit" variant="danger" size="sm" disabled={!blockInput.trim()}>
                    Block
                  </Button>
                </form>

                {blocks.length === 0 ? (
                  <p className="text-xs text-ink-muted py-2">You have not blocked anyone.</p>
                ) : (
                  <ul className="space-y-2">
                    {blocks.map((b) => (
                      <li
                        key={b.id}
                        className="flex items-center justify-between gap-2 rounded-control border border-border bg-surface-subtle px-3.5 py-2.5 text-sm"
                      >
                        <span className="font-medium text-navy truncate">{b.displayName}</span>
                        <Button variant="secondary" size="sm" onClick={() => handleUnblock(b.blockedId)}>
                          Unblock
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {/* Report Submission & History */}
              <div className="lg:col-span-7 space-y-5">
                <Card padding="md" className="space-y-4">
                  <div className="flex items-center gap-2">
                    <FlagIcon size={17} className="text-accent" />
                    <h2 className="text-base font-semibold text-navy">Submit a report</h2>
                  </div>
                  {targetLabel ? (
                    <div className="rounded-control border border-accent-border bg-accent-soft px-3 py-2 text-xs text-navy">
                      Reporting: <strong>{targetLabel}</strong> ({targetType})
                    </div>
                  ) : null}

                  <form onSubmit={handleReport} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FormField id="rep-type" label="Target type">
                        <Select id="rep-type" value={targetType} onChange={(e) => setTargetType(e.target.value)}>
                          <option value="USER">Profile / User</option>
                          <option value="MESSAGE">Message</option>
                          <option value="GROUP">Group</option>
                        </Select>
                      </FormField>
                      <FormField id="rep-id" label="Target UUID" required>
                        <Input
                          id="rep-id"
                          type="text"
                          required
                          placeholder="Prefilled from Match / Chat / Connections"
                          value={targetId}
                          onChange={(e) => setTargetId(e.target.value)}
                        />
                      </FormField>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="rep-cat" className="rm-label">Reason category *</label>
                      <div className="flex flex-wrap gap-1.5 mb-1.5">
                        {REPORT_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setCategory(cat)}
                            className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                              category === cat
                                ? 'border-navy bg-navy text-white'
                                : 'border-border bg-surface-subtle text-ink-secondary hover:bg-navy-soft'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      <Input
                        id="rep-cat"
                        type="text"
                        required
                        placeholder="Category"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                      />
                    </div>

                    <FormField id="rep-details" label="Details (optional)">
                      <Textarea
                        id="rep-details"
                        rows={3}
                        maxLength={1000}
                        placeholder="Describe what happened so moderators can review."
                        value={details}
                        onChange={(e) => setDetails(e.target.value)}
                      />
                    </FormField>

                    <Button type="submit">Submit report</Button>
                  </form>
                </Card>

                <Card padding="md" className="space-y-3">
                  <h3 className="text-sm font-semibold text-navy">Your submitted reports ({reports.length})</h3>
                  {reports.length === 0 ? (
                    <p className="text-xs text-ink-muted">No reports submitted.</p>
                  ) : (
                    <ul className="space-y-2">
                      {reports.map((r) => (
                        <li
                          key={r.id}
                          className="rounded-control border border-border bg-surface-subtle px-3.5 py-2.5 text-sm flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-medium text-navy">{r.targetType} · {r.category}</p>
                            <p className="text-[11px] text-ink-muted">
                              Submitted {new Date(r.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <Badge variant={r.status === 'RESOLVED' ? 'success' : r.status === 'OPEN' ? 'warning' : 'neutral'}>
                            {r.status}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </div>
          ) : null}

          {/* Tab 2: Account Security & Sessions */}
          {tab === 'security' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Active Sessions */}
              <Card padding="md" className="lg:col-span-7 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-navy">Active sessions ({sessions.length})</h2>
                    <p className="text-xs text-ink-muted">
                      Opaque server-side sessions stored as SHA-256 hashes in PostgreSQL. Tokens are never exposed.
                    </p>
                  </div>
                  {sessions.length > 1 ? (
                    <Button variant="danger-outline" size="sm" onClick={() => setConfirmRevokeAll(true)}>
                      Sign out other devices
                    </Button>
                  ) : null}
                </div>

                <ul className="space-y-2.5">
                  {sessions.map((s) => (
                    <li
                      key={s.id}
                      className="rounded-control border border-border bg-surface-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-navy">Session {s.id.slice(0, 8)}…</span>
                          {s.isCurrent ? <Badge variant="success">Current device</Badge> : null}
                        </div>
                        <p className="text-xs text-ink-muted">
                          Started {new Date(s.createdAt).toLocaleString()} · Expires {new Date(s.expiresAt).toLocaleDateString()}
                        </p>
                      </div>
                      <Button variant="secondary" size="sm" onClick={() => handleRevokeSession(s)}>
                        {s.isCurrent ? 'Sign out' : 'Revoke'}
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>

              {/* Change Password */}
              <div className="lg:col-span-5 space-y-4">
              <Card padding="md" className="space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-navy">Change password</h2>
                  <p className="text-xs text-ink-muted">
                    {hasPassword
                      ? 'Updating your password revokes all other active sessions immediately.'
                      : 'This account currently uses Google Sign-In only.'}
                  </p>
                </div>

                {hasPassword ? (
                  <form onSubmit={handleChangePassword} className="space-y-3.5">
                    <FormField id="sec-cur" label="Current password" required>
                      <PasswordInput
                        id="sec-cur"
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                      />
                    </FormField>
                    <FormField id="sec-new" label="New password" required>
                      <PasswordInput
                        id="sec-new"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                      />
                      <PasswordStrengthMeter password={newPassword} />
                    </FormField>
                    <FormField id="sec-confirm" label="Confirm new password" required>
                      <PasswordInput
                        id="sec-confirm"
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                      />
                    </FormField>
                    <Button type="submit" fullWidth loading={changingPass}>
                      Update password
                    </Button>
                  </form>
                ) : (
                  <div className="space-y-3 rounded-control border border-border bg-surface-subtle p-3.5 text-xs text-ink-secondary">
                    <p>You can add a password anytime using password recovery if you also want email/password login.</p>
                    <Link
                      to="/forgot-password"
                      className="inline-block font-semibold text-accent underline hover:text-accent-hover"
                    >
                      Set a password via recovery
                    </Link>
                  </div>
                )}
              </Card>

              <Card padding="md" className="space-y-3">
                <div>
                  <h2 className="text-base font-semibold text-navy">Connected Google account</h2>
                  <p className="text-xs text-ink-muted">
                    Google accounts are never linked automatically by email. Link explicitly here to enable Google login.
                  </p>
                </div>
                {(() => {
                  const googleLinked = oauthAccounts.find((a) => a.provider === 'GOOGLE');
                  if (googleLinked) {
                    return (
                      <div className="space-y-3">
                        <div className="rounded-control border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
                          <p className="font-semibold text-emerald-900">Google linked</p>
                          <p className="text-emerald-800">{googleLinked.email || 'Connected Google account'}</p>
                        </div>
                        <Button
                          type="button"
                          variant="danger-outline"
                          size="sm"
                          fullWidth
                          disabled={!hasPassword || unlinkingGoogle}
                          loading={unlinkingGoogle}
                          onClick={async () => {
                            setUnlinkingGoogle(true);
                            setError('');
                            try {
                              await api.delete('/auth/google/link');
                              toast.success('Google account disconnected.');
                              await loadAll();
                            } catch (err) {
                              setError(err.response?.data?.error?.message || 'Unable to disconnect Google account.');
                            } finally {
                              setUnlinkingGoogle(false);
                            }
                          }}
                        >
                          Disconnect Google
                        </Button>
                        {!hasPassword ? (
                          <p className="text-[11px] text-ink-muted">
                            Set a password first so you do not lock yourself out of your account.
                          </p>
                        ) : null}
                      </div>
                    );
                  }
                  return (
                    <GoogleAuthButton
                      mode="link"
                      label="Link Google account"
                      onCredential={async (idToken) => {
                        setError('');
                        try {
                          await api.post('/auth/google/link', { idToken });
                          toast.success('Google account linked! You can now use Log in with Google.');
                          await loadAll();
                        } catch (err) {
                          setError(err.response?.data?.error?.message || 'Unable to link Google account.');
                        }
                      }}
                      onError={(msg) => setError(msg)}
                    />
                  );
                })()}
              </Card>
              </div>
            </div>
          ) : null}

          {/* Tab 3: Verification Status */}
          {tab === 'verification' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card padding="md" className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-navy">Email verification</h2>
                    <Badge variant={verification?.emailVerified ? 'success' : 'warning'}>
                      {verification?.emailVerified ? 'Verified' : 'Pending'}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {verification?.emailVerified
                      ? `Verified on ${new Date(verification.emailVerifiedAt).toLocaleDateString()}.`
                      : 'Live email OTP/link delivery is awaiting production email provider configuration.'}
                  </p>
                </Card>

                <Card padding="md" className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-navy">Phone verification</h2>
                    <Badge variant={verification?.phoneVerified ? 'success' : 'warning'}>
                      {verification?.phoneVerified ? 'Verified' : 'Pending'}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {verification?.phoneVerified
                      ? `Verified on ${new Date(verification.phoneVerifiedAt).toLocaleDateString()}.`
                      : 'Live SMS OTP verification is awaiting production SMS provider configuration.'}
                  </p>
                </Card>
              </div>

              <div className="rounded-control border border-border bg-surface-subtle p-4 text-xs text-ink-secondary space-y-1">
                <p className="font-semibold text-navy">Experimental blink &amp; nod camera check (internal only)</p>
                <p>
                  Available optionally inside your Profile photo card. Processed locally in your browser—no raw video or facial biometric templates are saved.
                  This experimental check is never shown as a public genuine/verified badge and does not replace production-grade identity verification.
                </p>
              </div>

              <div className="rounded-control border border-border bg-surface-subtle p-4 text-xs text-ink-secondary space-y-2">
                <p className="font-semibold text-navy">Revoking camera permission in your browser</p>
                <ul className="list-disc pl-4 space-y-1">
                  <li><strong>Chrome / Edge:</strong> Click the site info icon beside the address bar → Site settings → Camera → Block or Reset.</li>
                  <li><strong>Safari (iOS/macOS):</strong> Settings → Safari → Camera (or Websites → Camera on macOS) → Deny.</li>
                  <li><strong>Firefox:</strong> Click the lock icon beside the address bar → Permissions → Camera → Block.</li>
                </ul>
                <p className="text-[11px] text-ink-muted">
                  You can replace or delete your profile photo, change profile visibility, or delete your account anytime from{' '}
                  <Link to="/profile" className="font-semibold text-accent underline">Your profile</Link>.
                </p>
              </div>

              <div className="rounded-control border border-border bg-surface-subtle p-4 text-xs text-ink-secondary space-y-1">
                <p className="font-semibold text-navy">Privacy-first verification design &amp; retention</p>
                <p>
                  ROOMMY stores only verification metadata (user ID, method, status, creation/completion/expiry timestamps)—never raw identity documents, raw camera video, or facial templates.
                  Expired camera challenges are pruned after 30 days by maintenance jobs, and all verification metadata and stored photos are deleted immediately when you delete your account.
                </p>
              </div>
            </div>
          ) : null}

          {/* Tab 4: Safety Guidelines */}
          {tab === 'guidelines' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {SAFETY_GUIDELINES.map((tip) => (
                  <Card key={tip.title} padding="md" className="space-y-1.5">
                    <h2 className="text-sm font-semibold text-navy">{tip.title}</h2>
                    <p className="text-xs leading-relaxed text-ink-secondary">{tip.body}</p>
                  </Card>
                ))}
              </div>

              <Card padding="md" className="bg-surface-subtle flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-navy">Privacy &amp; visibility controls</p>
                  <p className="text-xs text-ink-secondary">
                    Pause discovery, adjust schedule visibility, or permanently delete your account anytime.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link to="/profile" className="rounded-control bg-navy px-3 py-1.5 text-xs font-semibold text-white">
                    Profile &amp; visibility
                  </Link>
                  <Link to="/schedule" className="rounded-control border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink">
                    Schedule privacy
                  </Link>
                  <Link to="/connections" className="rounded-control border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink">
                    Contact consent
                  </Link>
                </div>
              </Card>
            </div>
          ) : null}
        </div>
      )}

      <ConfirmModal
        open={Boolean(pendingBlockId)}
        title="Block this user?"
        description="Blocking immediately revokes any active connection, closes shared chat, withdraws contact sharing, and prevents future requests."
        confirmLabel="Block user"
        busy={blocking}
        onConfirm={handleConfirmBlock}
        onCancel={() => setPendingBlockId(null)}
      />

      <ConfirmModal
        open={confirmRevokeAll}
        title="Sign out all other devices?"
        description="This immediately revokes every other active session and disconnects their live chat sockets."
        confirmLabel="Sign out others"
        busy={false}
        onConfirm={handleRevokeOthers}
        onCancel={() => setConfirmRevokeAll(false)}
      />
    </Layout>
  );
}
