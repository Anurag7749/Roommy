import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import ConfirmModal from '../components/ConfirmModal';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import {
  AlertCircleIcon,
  AlertTriangleIcon,
  Badge,
  Button,
  Card,
  FormField,
  Input,
  Modal,
  SkeletonCard,
  useToast,
} from '../components/ui';

function toDateInput(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

export default function Groups() {
  const { user } = useAuth();
  const toast = useToast();

  const [groups, setGroups] = useState([]);
  const [connections, setConnections] = useState([]);
  const [selectedDetail, setSelectedDetail] = useState(null);

  const [name, setName] = useState('');
  const [cityId, setCityId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [moveWindowStart, setMoveWindowStart] = useState('');
  const [moveWindowEnd, setMoveWindowEnd] = useState('');
  const [maxMembers, setMaxMembers] = useState(4);
  const [inviteUserId, setInviteUserId] = useState('');

  // Edit group preferences modal
  const [editingGroup, setEditingGroup] = useState(null);
  const [editSaving, setEditSaving] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmLeave, setConfirmLeave] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [groupsRes, connsRes] = await Promise.all([api.get('/groups'), api.get('/connections')]);
      setGroups(groupsRes.data.groups || []);
      setConnections((connsRes.data.connections || []).filter((c) => c.status === 'ACCEPTED'));
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load groups.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateGroup(event) {
    event.preventDefault();
    setError('');
    try {
      await api.post('/groups', {
        name: name.trim(),
        cityId: cityId.trim() || null,
        areaId: areaId.trim() || null,
        budgetMin: budgetMin === '' ? null : Number(budgetMin),
        budgetMax: budgetMax === '' ? null : Number(budgetMax),
        moveWindowStart: moveWindowStart || null,
        moveWindowEnd: moveWindowEnd || null,
        maxMembers: Number(maxMembers) || 4,
      });
      setName('');
      setCityId('');
      setAreaId('');
      setBudgetMin('');
      setBudgetMax('');
      setMoveWindowStart('');
      setMoveWindowEnd('');
      toast.success('Roommate group created.');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to create group.');
    }
  }

  async function openGroup(groupId) {
    setError('');
    try {
      const res = await api.get(`/groups/${groupId}`);
      setSelectedDetail(res.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load group details.');
    }
  }

  function startEditGroup(g) {
    setEditingGroup({
      id: g.id,
      name: g.name || '',
      cityId: g.cityId || '',
      areaId: g.areaId || '',
      budgetMin: g.budgetMin ?? '',
      budgetMax: g.budgetMax ?? '',
      moveWindowStart: toDateInput(g.moveWindowStart),
      moveWindowEnd: toDateInput(g.moveWindowEnd),
      maxMembers: g.maxMembers || 4,
    });
  }

  async function handleSaveGroupPrefs(event) {
    event.preventDefault();
    if (!editingGroup) return;
    setEditSaving(true);
    setError('');
    try {
      await api.put(`/groups/${editingGroup.id}`, {
        name: editingGroup.name.trim(),
        cityId: editingGroup.cityId.trim() || null,
        areaId: editingGroup.areaId.trim() || null,
        budgetMin: editingGroup.budgetMin === '' ? null : Number(editingGroup.budgetMin),
        budgetMax: editingGroup.budgetMax === '' ? null : Number(editingGroup.budgetMax),
        moveWindowStart: editingGroup.moveWindowStart || null,
        moveWindowEnd: editingGroup.moveWindowEnd || null,
        maxMembers: Number(editingGroup.maxMembers) || 4,
      });
      toast.success('Group preferences updated.');
      const id = editingGroup.id;
      setEditingGroup(null);
      await loadData();
      if (selectedDetail?.group?.id === id) {
        await openGroup(id);
      }
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update group preferences.');
    } finally {
      setEditSaving(false);
    }
  }

  async function handleJoin(groupId) {
    setError('');
    try {
      await api.post(`/groups/${groupId}/join`);
      toast.success('Joined group.');
      await loadData();
      await openGroup(groupId);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to join group.');
    }
  }

  async function handleDecline(groupId) {
    setError('');
    try {
      await api.post(`/groups/${groupId}/decline`);
      toast.info('Invitation rejected.');
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to decline invitation.');
    }
  }

  async function handleLeaveConfirm() {
    if (!confirmLeave) return;
    setBusy(true);
    try {
      await api.post(`/groups/${confirmLeave.id}/leave`);
      toast.info('You left the group.');
      if (selectedDetail?.group?.id === confirmLeave.id) setSelectedDetail(null);
      setConfirmLeave(null);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to leave group.');
      setConfirmLeave(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveConfirm() {
    if (!confirmRemove || !selectedDetail?.group?.id) return;
    setBusy(true);
    try {
      await api.delete(`/groups/${selectedDetail.group.id}/members/${confirmRemove.userId}`);
      toast.info(`${confirmRemove.displayName} removed from group.`);
      setConfirmRemove(null);
      await loadData();
      await openGroup(selectedDetail.group.id);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to remove member.');
      setConfirmRemove(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleInvite(event) {
    event.preventDefault();
    if (!selectedDetail?.group?.id || !inviteUserId.trim()) return;
    setError('');
    try {
      await api.post(`/groups/${selectedDetail.group.id}/invites`, { userId: inviteUserId.trim() });
      setInviteUserId('');
      toast.success('Invitation sent to your connection.');
      await openGroup(selectedDetail.group.id);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to invite connection.');
    }
  }

  const existingMemberIds = new Set((selectedDetail?.members || []).map((m) => m.userId));
  const invitableConnections = connections.filter((c) => !existingMemberIds.has(c.peer.userId));

  return (
    <Layout
      wide
      title="Roommate groups"
      subtitle="Form small groups with accepted connections. Group scores penalize conflicts so dealbreakers are never hidden behind averages."
    >
      {error ? (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircleIcon size={17} className="mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      ) : null}

      {/* Create Group Form */}
      <form onSubmit={handleCreateGroup} className="mt-6 rounded-card bg-surface-subtle border border-border p-5 space-y-3">
        <h2 className="text-sm font-semibold text-navy">Create a roommate group</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Input
            type="text"
            required
            minLength={2}
            placeholder="Group name (e.g. Indiranagar 3BHK)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="lg:col-span-2"
          />
          <Input
            type="text"
            placeholder="City (broad)"
            value={cityId}
            onChange={(e) => setCityId(e.target.value)}
          />
          <Input
            type="text"
            placeholder="Area (broad)"
            value={areaId}
            onChange={(e) => setAreaId(e.target.value)}
          />
          <Input
            type="number"
            min="0"
            placeholder="Min budget (INR)"
            value={budgetMin}
            onChange={(e) => setBudgetMin(e.target.value)}
          />
          <Input
            type="number"
            min="0"
            placeholder="Max budget (INR)"
            value={budgetMax}
            onChange={(e) => setBudgetMax(e.target.value)}
          />
          <Input
            type="date"
            aria-label="Move-in start"
            value={moveWindowStart}
            onChange={(e) => setMoveWindowStart(e.target.value)}
          />
          <Input
            type="date"
            aria-label="Move-in end"
            value={moveWindowEnd}
            onChange={(e) => setMoveWindowEnd(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="text-xs text-ink-secondary flex items-center gap-2">
            Max members (2–8)
            <Input
              type="number"
              min="2"
              max="8"
              value={maxMembers}
              onChange={(e) => setMaxMembers(e.target.value)}
              className="w-20 py-1.5"
            />
          </label>
          <Button type="submit" size="sm">Create group</Button>
        </div>
      </form>

      {/* Group List */}
      <section className="mt-6 space-y-3">
        <h2 className="text-base font-semibold text-navy">Your groups &amp; invitations</h2>
        {loading ? (
          <SkeletonCard />
        ) : groups.length === 0 ? (
          <p className="rounded-card border border-dashed border-border-strong p-6 text-center text-sm text-ink-muted">
            No groups or pending invitations yet.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {groups.map((g) => (
              <Card key={g.id} padding="sm" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-navy">{g.name}</p>
                    <Badge variant={g.myStatus === 'INVITED' ? 'accent' : g.myRole === 'OWNER' ? 'navy' : 'neutral'}>
                      {g.myStatus === 'INVITED' ? 'Invited' : g.myRole}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {[g.areaId, g.cityId].filter(Boolean).join(', ') || 'Area TBD'} · {g.activeMemberCount}/{g.maxMembers} members
                    {g.budgetMin !== null || g.budgetMax !== null
                      ? ` · ${g.currency} ${g.budgetMin ?? 0}–${g.budgetMax ?? 'open'}`
                      : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {g.myStatus === 'INVITED' ? (
                    <>
                      <Button size="sm" onClick={() => handleJoin(g.id)}>Accept</Button>
                      <Button variant="secondary" size="sm" onClick={() => handleDecline(g.id)}>Reject</Button>
                    </>
                  ) : (
                    <>
                      <Button variant="secondary" size="sm" onClick={() => openGroup(g.id)}>
                        View details
                      </Button>
                      {g.myRole === 'OWNER' ? (
                        <Button variant="ghost" size="sm" onClick={() => startEditGroup(g)}>
                          Edit
                        </Button>
                      ) : null}
                      <Button variant="danger-outline" size="sm" onClick={() => setConfirmLeave(g)}>
                        Leave
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            ))}
          </ul>
        )}
      </section>

      {/* Group Detail & Pairwise Matrix */}
      {selectedDetail ? (
        <section className="mt-8 pt-6 border-t border-border space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-navy">{selectedDetail.group.name}</h2>
              <p className="text-xs text-ink-muted">
                {selectedDetail.pairwise.memberCount} active member{selectedDetail.pairwise.memberCount === 1 ? '' : 's'} ·{' '}
                {selectedDetail.pairwise.expectedPairCount} unique pairs · {selectedDetail.invitedCount} pending invite{selectedDetail.invitedCount === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex gap-2">
              {selectedDetail.myRole === 'OWNER' ? (
                <Button variant="secondary" size="sm" onClick={() => startEditGroup(selectedDetail.group)}>
                  Edit preferences
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={() => setSelectedDetail(null)}>
                Close
              </Button>
            </div>
          </div>

          {/* Conflict-Aware Score Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card padding="sm" className="space-y-1">
              <p className="text-[11px] font-medium text-ink-muted">Group compatibility</p>
              <p className="text-2xl font-extrabold text-accent tabular-nums">
                {selectedDetail.pairwise.groupCompatibilityScore !== null
                  ? `${Math.round(selectedDetail.pairwise.groupCompatibilityScore)}%`
                  : '—'}
              </p>
            </Card>
            <Card padding="sm" className="space-y-1">
              <p className="text-[11px] font-medium text-ink-muted">Pairwise average</p>
              <p className="text-xl font-bold text-navy tabular-nums">
                {selectedDetail.pairwise.averageScore !== null ? `${Math.round(selectedDetail.pairwise.averageScore)}%` : '—'}
              </p>
            </Card>
            <Card padding="sm" className="space-y-1">
              <p className="text-[11px] font-medium text-ink-muted">Lowest pair</p>
              <p className="text-xl font-bold text-navy tabular-nums">
                {selectedDetail.pairwise.lowestPair ? `${Math.round(selectedDetail.pairwise.lowestPair.score)}%` : '—'}
              </p>
            </Card>
            <Card padding="sm" className="space-y-1">
              <p className="text-[11px] font-medium text-ink-muted">Conflict penalty</p>
              <p className="text-xl font-bold text-red-700 tabular-nums">
                -{selectedDetail.pairwise.conflictPenalty || 0}
              </p>
            </Card>
          </div>

          {selectedDetail.pairwise.hasCriticalConflicts ? (
            <div className="rounded-control bg-red-50 border border-red-200 p-4 text-sm text-red-900 space-y-1.5">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangleIcon size={16} className="text-red-600" />
                Must-have conflicts detected in this group
              </p>
              {selectedDetail.pairwise.criticalConflicts.map((c, idx) => (
                <p key={idx} className="text-xs text-red-800">
                  <strong>{c.pair}:</strong> {c.conflicts.join(' ')}
                </p>
              ))}
            </div>
          ) : null}

          {/* Members List with Remove Permission */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-navy">Active members</h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {selectedDetail.members.map((m) => (
                <li
                  key={m.userId}
                  className="rounded-control border border-border bg-surface-subtle px-4 py-3 flex items-center justify-between gap-2 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-navy">{m.displayName}</span>
                      <Badge variant={m.role === 'OWNER' ? 'navy' : 'neutral'}>{m.role}</Badge>
                    </div>
                    <p className="text-xs text-ink-muted">{m.occupationType || 'Member'}</p>
                  </div>
                  {selectedDetail.myRole === 'OWNER' && m.userId !== user?.id ? (
                    <Button variant="danger-outline" size="sm" onClick={() => setConfirmRemove(m)}>
                      Remove
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          {/* Pairwise Matrix */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-navy">Pairwise compatibility</h3>
            {selectedDetail.pairwise.pairs.length === 0 ? (
              <p className="text-xs text-ink-muted">Invite an accepted connection to compute pairwise scores.</p>
            ) : (
              <ul className="space-y-2">
                {selectedDetail.pairwise.pairs.map((pair, idx) => (
                  <li
                    key={idx}
                    className="rounded-control border border-border bg-surface px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-medium text-ink">
                      {pair.userAName} ↔ {pair.userBName}
                    </span>
                    <div className="flex items-center gap-2">
                      {pair.mustHaveConflicts?.length > 0 ? (
                        <Badge variant="danger">Conflict</Badge>
                      ) : null}
                      <span className="font-bold text-navy tabular-nums">
                        {pair.score !== null ? `${Math.round(pair.score)}%` : 'Unknown'}
                      </span>
                      <span className="text-xs text-ink-muted tabular-nums">({pair.coverage}% cov.)</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Invite Accepted Connection */}
          <div className="rounded-control border border-border bg-surface-subtle p-4 space-y-2">
            <h3 className="text-sm font-semibold text-navy">Invite an accepted connection</h3>
            {invitableConnections.length > 0 ? (
              <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-2">
                <select
                  value={inviteUserId}
                  onChange={(e) => setInviteUserId(e.target.value)}
                  className="rm-control flex-1"
                >
                  <option value="">Select a connected roommate...</option>
                  {invitableConnections.map((c) => (
                    <option key={c.peer.userId} value={c.peer.userId}>
                      {c.peer.displayName || 'Unnamed user'}
                      {c.peer.location?.cityId ? ` · ${c.peer.location.cityId}` : ''}
                    </option>
                  ))}
                </select>
                <Button type="submit" disabled={!inviteUserId.trim()}>
                  Send invite
                </Button>
              </form>
            ) : (
              <p className="text-xs text-ink-muted">
                You can only invite users you are already connected with.{' '}
                <Link to="/connections" className="font-semibold text-accent underline">Manage connections</Link>.
              </p>
            )}
          </div>
        </section>
      ) : null}

      {/* Edit Group Preferences Modal */}
      <Modal
        open={Boolean(editingGroup)}
        title="Update group preferences"
        description="Only the group owner can change shared group targets."
        onClose={() => setEditingGroup(null)}
        size="lg"
      >
        {editingGroup ? (
          <form onSubmit={handleSaveGroupPrefs} className="space-y-4">
            <FormField id="eg-name" label="Group name" required>
              <Input
                id="eg-name"
                type="text"
                required
                minLength={2}
                value={editingGroup.name}
                onChange={(e) => setEditingGroup((prev) => ({ ...prev, name: e.target.value }))}
              />
            </FormField>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField id="eg-city" label="City (broad)">
                <Input
                  id="eg-city"
                  type="text"
                  value={editingGroup.cityId}
                  onChange={(e) => setEditingGroup((prev) => ({ ...prev, cityId: e.target.value }))}
                />
              </FormField>
              <FormField id="eg-area" label="Area (broad)">
                <Input
                  id="eg-area"
                  type="text"
                  value={editingGroup.areaId}
                  onChange={(e) => setEditingGroup((prev) => ({ ...prev, areaId: e.target.value }))}
                />
              </FormField>
              <FormField id="eg-min" label="Min budget (INR)">
                <Input
                  id="eg-min"
                  type="number"
                  min="0"
                  value={editingGroup.budgetMin}
                  onChange={(e) => setEditingGroup((prev) => ({ ...prev, budgetMin: e.target.value }))}
                />
              </FormField>
              <FormField id="eg-max" label="Max budget (INR)">
                <Input
                  id="eg-max"
                  type="number"
                  min="0"
                  value={editingGroup.budgetMax}
                  onChange={(e) => setEditingGroup((prev) => ({ ...prev, budgetMax: e.target.value }))}
                />
              </FormField>
              <FormField id="eg-start" label="Move-in start">
                <Input
                  id="eg-start"
                  type="date"
                  value={editingGroup.moveWindowStart}
                  onChange={(e) => setEditingGroup((prev) => ({ ...prev, moveWindowStart: e.target.value }))}
                />
              </FormField>
              <FormField id="eg-end" label="Move-in end">
                <Input
                  id="eg-end"
                  type="date"
                  value={editingGroup.moveWindowEnd}
                  onChange={(e) => setEditingGroup((prev) => ({ ...prev, moveWindowEnd: e.target.value }))}
                />
              </FormField>
            </div>
            <FormField id="eg-maxMembers" label="Max members (2–8)">
              <Input
                id="eg-maxMembers"
                type="number"
                min="2"
                max="8"
                value={editingGroup.maxMembers}
                onChange={(e) => setEditingGroup((prev) => ({ ...prev, maxMembers: e.target.value }))}
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setEditingGroup(null)}>Cancel</Button>
              <Button type="submit" loading={editSaving}>Save changes</Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <ConfirmModal
        open={Boolean(confirmLeave)}
        title={`Leave ${confirmLeave?.name || 'this group'}?`}
        description="You will lose access to the group pairwise matrix. If you are the owner, ownership transfers to the earliest remaining member."
        confirmLabel="Leave group"
        busy={busy}
        onConfirm={handleLeaveConfirm}
        onCancel={() => setConfirmLeave(null)}
      />

      <ConfirmModal
        open={Boolean(confirmRemove)}
        title={`Remove ${confirmRemove?.displayName || 'this member'}?`}
        description="They will lose access to the group and its compatibility matrix immediately."
        confirmLabel="Remove member"
        busy={busy}
        onConfirm={handleRemoveConfirm}
        onCancel={() => setConfirmRemove(null)}
      />
    </Layout>
  );
}
