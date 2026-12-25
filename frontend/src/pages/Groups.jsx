import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

export default function Groups() {
  const [groups, setGroups] = useState([]);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [name, setName] = useState('');
  const [cityId, setCityId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [maxMembers, setMaxMembers] = useState(4);
  const [inviteUserId, setInviteUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    loadGroups();
  }, []);

  async function loadGroups() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/groups');
      setGroups(res.data.groups || []);
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load groups');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateGroup(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.post('/groups', {
        name: name.trim(),
        cityId: cityId.trim() || null,
        areaId: areaId.trim() || null,
        maxMembers: Number(maxMembers) || 4,
      });
      setName('');
      setCityId('');
      setAreaId('');
      setNotice('Group created.');
      await loadGroups();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to create group');
    }
  }

  async function openGroup(groupId) {
    setError('');
    try {
      const res = await api.get(`/groups/${groupId}`);
      setSelectedDetail(res.data);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load group details');
    }
  }

  async function handleJoin(groupId) {
    setError('');
    setNotice('');
    try {
      await api.post(`/groups/${groupId}/join`);
      setNotice('You joined the group.');
      await loadGroups();
      await openGroup(groupId);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to join group');
    }
  }

  async function handleLeave(groupId) {
    setError('');
    setNotice('');
    try {
      await api.post(`/groups/${groupId}/leave`);
      setNotice('You left the group. Access revoked.');
      if (selectedDetail?.group?.id === groupId) {
        setSelectedDetail(null);
      }
      await loadGroups();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to leave group');
    }
  }

  async function handleInvite(event) {
    event.preventDefault();
    if (!selectedDetail?.group?.id || !inviteUserId.trim()) return;
    setError('');
    setNotice('');
    try {
      await api.post(`/groups/${selectedDetail.group.id}/invites`, { userId: inviteUserId.trim() });
      setInviteUserId('');
      setNotice('Invitation sent. Invited users must explicitly accept to become members.');
      await openGroup(selectedDetail.group.id);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to invite user');
    }
  }

  return (
    <Layout
      title="Roommate groups"
      subtitle="Form small groups and inspect every unique member pair. Averages never hide must-have conflicts."
    >
      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {notice ? (
        <p className="mt-4 rounded-md bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800">
          {notice}
        </p>
      ) : null}

      <form onSubmit={handleCreateGroup} className="mt-6 rounded-md bg-slate-50 border border-slate-200 p-4 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Create a group</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            minLength={2}
            placeholder="Group name (e.g. Indiranagar 3BHK)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <input
            type="number"
            min="2"
            max="8"
            value={maxMembers}
            onChange={(e) => setMaxMembers(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            placeholder="Max members (2-8)"
          />
          <input
            type="text"
            placeholder="City (broad)"
            value={cityId}
            onChange={(e) => setCityId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Area (broad)"
            value={areaId}
            onChange={(e) => setAreaId(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </div>
        <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">
          Create group
        </button>
      </form>

      <section className="mt-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Your groups &amp; invitations</h2>
        {loading ? <p className="text-sm text-slate-600">Loading...</p> : null}
        {!loading && groups.length === 0 ? (
          <p className="text-sm text-slate-500">No groups or pending invitations yet.</p>
        ) : (
          <ul className="space-y-2">
            {groups.map((g) => (
              <li key={g.id} className="rounded-md border border-slate-200 p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900">{g.name}</p>
                  <p className="text-xs text-slate-600">
                    {[g.areaId, g.cityId].filter(Boolean).join(', ') || 'Area TBD'} · {g.activeMemberCount}/{g.maxMembers}{' '}
                    members · {g.myStatus === 'INVITED' ? 'Invited' : g.myRole}
                  </p>
                </div>
                <div className="flex gap-2">
                  {g.myStatus === 'INVITED' ? (
                    <button
                      type="button"
                      onClick={() => handleJoin(g.id)}
                      className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
                    >
                      Accept invite
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => openGroup(g.id)}
                        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
                      >
                        View pairwise
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLeave(g.id)}
                        className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700"
                      >
                        Leave
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {selectedDetail ? (
        <section className="mt-8 pt-6 border-t border-slate-200 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{selectedDetail.group.name}</h2>
              <p className="text-xs text-slate-600">
                {selectedDetail.pairwise.memberCount} active members · {selectedDetail.pairwise.expectedPairCount} unique pairs ·
                Average:{' '}
                {selectedDetail.pairwise.averageScore !== null
                  ? `${Math.round(selectedDetail.pairwise.averageScore)}/100`
                  : 'N/A'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Close
            </button>
          </div>

          {selectedDetail.pairwise.hasCriticalConflicts ? (
            <div className="rounded-md bg-red-50 border border-red-200 p-3 text-sm text-red-800 space-y-1">
              <p className="font-semibold">Must-have conflicts detected in group</p>
              {selectedDetail.pairwise.criticalConflicts.map((c, idx) => (
                <p key={idx} className="text-xs">
                  {c.pair}: {c.conflicts.join(' ')}
                </p>
              ))}
            </div>
          ) : null}

          {selectedDetail.pairwise.lowestPair ? (
            <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded px-3 py-2">
              Lowest compatibility pair: <strong>{selectedDetail.pairwise.lowestPair.userAName}</strong> &amp;{' '}
              <strong>{selectedDetail.pairwise.lowestPair.userBName}</strong> (
              {Math.round(selectedDetail.pairwise.lowestPair.score)}/100)
            </p>
          ) : null}

          {selectedDetail.pairwise.pairs.length > 0 ? (
            <ul className="space-y-2">
              {selectedDetail.pairwise.pairs.map((pair, idx) => (
                <li key={idx} className="rounded border border-slate-200 px-3 py-2 text-sm flex justify-between">
                  <span>
                    {pair.userAName} ↔ {pair.userBName}
                  </span>
                  <span className="font-medium">
                    {pair.score !== null ? `${Math.round(pair.score)}/100` : 'Unknown'} ({pair.coverage}% cov.)
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">Invite at least one more member to compute pairwise scores.</p>
          )}

          <form onSubmit={handleInvite} className="flex gap-2 pt-2">
            <input
              type="text"
              placeholder="Invite member by User UUID"
              value={inviteUserId}
              onChange={(e) => setInviteUserId(e.target.value)}
              className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <button type="submit" className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white">
              Invite
            </button>
          </form>
        </section>
      ) : null}
    </Layout>
  );
}

