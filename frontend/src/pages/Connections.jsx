import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import ConfirmModal from '../components/ConfirmModal';
import api from '../lib/api';
import {
  AlertCircleIcon,
  Badge,
  Button,
  Card,
  LockIcon,
  MessageIcon,
  SkeletonCard,
  useToast,
} from '../components/ui';

function getInitials(name) {
  const parts = String(name || 'RM').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'RM').slice(0, 2).toUpperCase();
}

export default function Connections() {
  const toast = useToast();
  const [connections, setConnections] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [tab, setTab] = useState('accepted');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(null);
  const [confirmBlock, setConfirmBlock] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadAll();
  }, []);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [connRes, blockRes] = await Promise.all([api.get('/connections'), api.get('/blocks')]);
      setConnections(connRes.data.connections || []);
      setBlocks(blockRes.data.blocks || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load connections.');
    } finally {
      setLoading(false);
    }
  }

  async function performAction(path, successMessage) {
    setError('');
    try {
      await api.post(path);
      toast.success(successMessage);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Action failed.');
    }
  }

  async function handleConfirmDisconnect() {
    if (!confirmDisconnect) return;
    setBusy(true);
    try {
      await performAction(
        `/connections/${confirmDisconnect.id}/revoke`,
        'Disconnected. Chat closed and contact sharing revoked.',
      );
      setConfirmDisconnect(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmBlock() {
    if (!confirmBlock) return;
    setBusy(true);
    try {
      await api.post('/blocks', { blockedId: confirmBlock.userId });
      toast.info(`${confirmBlock.displayName || 'User'} blocked. Connections and chat revoked.`);
      setConfirmBlock(null);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to block user.');
      setConfirmBlock(null);
    } finally {
      setBusy(false);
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

  async function toggleConsent(connectionId, fieldType, currentStatus) {
    setError('');
    const nextStatus = currentStatus === 'GRANTED' ? 'REVOKED' : 'GRANTED';
    try {
      const res = await api.put(`/connections/${connectionId}/contact-consent`, {
        fieldType,
        consentStatus: nextStatus,
      });
      toast.info(
        nextStatus === 'GRANTED'
          ? `${fieldType === 'EMAIL' ? 'Email' : 'Phone'} sharing enabled.`
          : `${fieldType === 'EMAIL' ? 'Email' : 'Phone'} revoked. ${res.data.revocationNotice}`,
      );
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update consent.');
    }
  }

  const incoming = connections.filter((c) => c.status === 'PENDING' && c.direction === 'INCOMING');
  const outgoing = connections.filter((c) => c.status === 'PENDING' && c.direction === 'OUTGOING');
  const accepted = connections.filter((c) => c.status === 'ACCEPTED');
  const rejected = connections.filter((c) => ['DECLINED', 'EXPIRED', 'REVOKED'].includes(c.status));

  const tabs = [
    { key: 'accepted', label: 'Accepted', count: accepted.length },
    { key: 'incoming', label: 'Received', count: incoming.length },
    { key: 'outgoing', label: 'Sent', count: outgoing.length },
    { key: 'rejected', label: 'Past / Rejected', count: rejected.length },
    { key: 'blocked', label: 'Blocked', count: blocks.length },
  ];

  return (
    <Layout
      wide
      title="Connections"
      subtitle="Private chat unlocks only after mutual acceptance. Phone and email stay hidden unless you separately grant consent."
      actions={
        <Link
          to="/matches"
          className="inline-flex items-center rounded-control bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-hover"
        >
          Discover roommates
        </Link>
      }
    >
      {/* State Tabs */}
      <div className="mt-5 flex flex-wrap gap-2 border-b border-border pb-3">
        {tabs.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 rounded-control px-3 py-1.5 text-xs font-semibold transition-colors ${
                active ? 'bg-navy text-white' : 'bg-surface-subtle text-ink-secondary hover:bg-navy-soft hover:text-ink'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-navy-soft text-navy'
                }`}
              >
                {t.count}
              </span>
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
        <div className="mt-6 space-y-4">
          {/* Accepted */}
          {tab === 'accepted' ? (
            accepted.length === 0 ? (
              <Card className="text-center py-10 space-y-2 border-dashed">
                <p className="text-sm font-semibold text-navy">No accepted connections yet</p>
                <p className="text-xs text-ink-muted">
                  Explore <Link to="/matches" className="font-semibold text-accent underline">Discover</Link> to send a connection request.
                </p>
              </Card>
            ) : (
              accepted.map((conn) => (
                <Card key={conn.id} padding="md" className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
                        {getInitials(conn.peer.displayName)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-navy">{conn.peer.displayName || 'Unnamed user'}</p>
                          <Badge variant="success">Accepted</Badge>
                        </div>
                        <p className="text-xs text-ink-muted">
                          {[conn.peer.occupationType, conn.peer.location?.areaId, conn.peer.location?.cityId]
                            .filter(Boolean)
                            .join(' · ') || 'Broad details'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {conn.conversationId ? (
                        <Link
                          to={`/chat/${conn.conversationId}`}
                          className="inline-flex items-center gap-1.5 rounded-control bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-hover"
                        >
                          <MessageIcon size={14} /> Open chat
                        </Link>
                      ) : null}
                      <Link
                        to={`/safety?targetType=USER&targetId=${encodeURIComponent(conn.peer.userId)}&label=${encodeURIComponent(conn.peer.displayName || 'User')}`}
                        className="rounded-control border border-border-strong px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-navy-soft"
                      >
                        Report
                      </Link>
                      <Button variant="danger-outline" size="sm" onClick={() => setConfirmDisconnect(conn)}>
                        Disconnect
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-700 hover:bg-red-50"
                        onClick={() => setConfirmBlock({ userId: conn.peer.userId, displayName: conn.peer.displayName })}
                      >
                        Block
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-control border border-border bg-surface-subtle p-3.5 text-xs space-y-2.5">
                    <div className="flex items-center gap-1.5 font-semibold text-navy">
                      <LockIcon size={13} className="text-accent" />
                      <span>Contact details shared with you</span>
                    </div>
                    <p className="text-ink-secondary">
                      Email: <strong>{conn.peer.sharedContact.email || 'Hidden'}</strong> · Phone:{' '}
                      <strong>{conn.peer.sharedContact.phone || 'Hidden'}</strong>
                    </p>
                    <div className="pt-2 border-t border-border flex flex-wrap gap-2 items-center">
                      <span className="font-medium text-ink">Your consent:</span>
                      <Button
                        variant={conn.myContactConsent.EMAIL === 'GRANTED' ? 'accent' : 'secondary'}
                        size="sm"
                        onClick={() => toggleConsent(conn.id, 'EMAIL', conn.myContactConsent.EMAIL)}
                      >
                        {conn.myContactConsent.EMAIL === 'GRANTED' ? 'Revoke email' : 'Share email'}
                      </Button>
                      <Button
                        variant={conn.myContactConsent.PHONE === 'GRANTED' ? 'accent' : 'secondary'}
                        size="sm"
                        onClick={() => toggleConsent(conn.id, 'PHONE', conn.myContactConsent.PHONE)}
                      >
                        {conn.myContactConsent.PHONE === 'GRANTED' ? 'Revoke phone' : 'Share phone'}
                      </Button>
                    </div>
                    <p className="text-[11px] text-ink-muted">{conn.revocationNotice}</p>
                  </div>
                </Card>
              ))
            )
          ) : null}

          {/* Incoming */}
          {tab === 'incoming' ? (
            incoming.length === 0 ? (
              <p className="text-sm text-ink-muted py-6 text-center">No pending incoming connection requests.</p>
            ) : (
              incoming.map((conn) => (
                <Card key={conn.id} padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent">
                      {getInitials(conn.peer.displayName)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-navy">{conn.peer.displayName || 'Unnamed user'}</p>
                        <Badge variant="accent">Request received</Badge>
                      </div>
                      <p className="text-xs text-ink-muted">
                        {[conn.peer.occupationType, conn.peer.location?.areaId, conn.peer.location?.cityId]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() => performAction(`/connections/${conn.id}/accept`, 'Connection accepted! Private chat is now open.')}
                    >
                      Accept
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => performAction(`/connections/${conn.id}/decline`, 'Connection request rejected.')}
                    >
                      Reject
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-red-700 hover:bg-red-50"
                      onClick={() => setConfirmBlock({ userId: conn.peer.userId, displayName: conn.peer.displayName })}
                    >
                      Block
                    </Button>
                  </div>
                </Card>
              ))
            )
          ) : null}

          {/* Outgoing */}
          {tab === 'outgoing' ? (
            outgoing.length === 0 ? (
              <p className="text-sm text-ink-muted py-6 text-center">No pending sent requests.</p>
            ) : (
              outgoing.map((conn) => (
                <Card key={conn.id} padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-navy">{conn.peer.displayName || 'Unnamed user'}</p>
                      <Badge variant="warning">Request sent</Badge>
                    </div>
                    <p className="text-xs text-ink-muted">
                      Expires {new Date(conn.expiresAt).toLocaleDateString()}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => performAction(`/connections/${conn.id}/revoke`, 'Request cancelled.')}
                  >
                    Cancel request
                  </Button>
                </Card>
              ))
            )
          ) : null}

          {/* Rejected / Past */}
          {tab === 'rejected' ? (
            rejected.length === 0 ? (
              <p className="text-sm text-ink-muted py-6 text-center">No past or rejected connections.</p>
            ) : (
              rejected.map((conn) => (
                <div
                  key={conn.id}
                  className="rounded-control border border-border bg-surface-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span className="font-medium text-ink">{conn.peer.displayName || 'Unnamed user'}</span>
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral">
                      {conn.status === 'DECLINED' ? 'Rejected' : conn.status}
                    </Badge>
                    {conn.decidedAt ? (
                      <span className="text-xs text-ink-muted">{new Date(conn.decidedAt).toLocaleDateString()}</span>
                    ) : null}
                  </div>
                </div>
              ))
            )
          ) : null}

          {/* Blocked */}
          {tab === 'blocked' ? (
            blocks.length === 0 ? (
              <p className="text-sm text-ink-muted py-6 text-center">You have not blocked any users.</p>
            ) : (
              blocks.map((b) => (
                <div
                  key={b.id}
                  className="rounded-control border border-border bg-surface px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-navy">{b.displayName}</span>
                    <Badge variant="danger">Blocked</Badge>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => handleUnblock(b.blockedId)}>
                    Unblock
                  </Button>
                </div>
              ))
            )
          ) : null}
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDisconnect)}
        title={`Disconnect from ${confirmDisconnect?.peer?.displayName || 'this user'}?`}
        description="This closes your private chat and revokes any shared email/phone contact consent."
        confirmLabel="Disconnect"
        busy={busy}
        onConfirm={handleConfirmDisconnect}
        onCancel={() => setConfirmDisconnect(null)}
      />

      <ConfirmModal
        open={Boolean(confirmBlock)}
        title={`Block ${confirmBlock?.displayName || 'this user'}?`}
        description="Blocking immediately revokes any active connection, closes chat rooms, withdraws contact consent, and hides you from each other."
        confirmLabel="Block user"
        busy={busy}
        onConfirm={handleConfirmBlock}
        onCancel={() => setConfirmBlock(null)}
      />
    </Layout>
  );
}
