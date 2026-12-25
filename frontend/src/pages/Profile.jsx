import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

export default function Profile() {
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [occupationType, setOccupationType] = useState('');
  const [visibility, setVisibility] = useState('PUBLIC');
  const [accountStatus, setAccountStatus] = useState('ACTIVE');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    loadProfile();
  }, []);

  async function loadProfile() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/profile/me');
      const data = res.data.profile;
      setDisplayName(data.displayName || '');
      setBio(data.bio || '');
      setOccupationType(data.occupationType || '');
      setVisibility(data.visibility || 'PUBLIC');
      setAccountStatus(data.accountStatus || 'ACTIVE');
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load profile');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);
    try {
      await api.put('/profile/me', { displayName, bio, occupationType, visibility });
      navigate('/preferences');
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to save profile');
    } finally {
      setSaving(false);
    }
  }

  async function handleTogglePause() {
    setError('');
    setMessage('');
    const nextStatus = accountStatus === 'PAUSED' ? 'ACTIVE' : 'PAUSED';
    try {
      const res = await api.put('/profile/me', { status: nextStatus });
      setAccountStatus(res.data.profile.accountStatus);
      setMessage(
        nextStatus === 'PAUSED'
          ? 'Discovery paused. Your profile is hidden from new matches until resumed.'
          : 'Discovery resumed.',
      );
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update discovery status');
    }
  }

  async function handleDeleteAccount() {
    setError('');
    try {
      await api.delete('/profile/me');
      navigate('/login');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to delete account');
    }
  }

  return (
    <Layout
      title="Your profile"
      subtitle="Control your public summary and discovery visibility. Contact details remain private."
    >
      {loading ? <p className="mt-4 text-sm text-slate-600">Loading...</p> : null}

      <div className="mt-4 flex items-center justify-between rounded-md bg-slate-50 border border-slate-200 px-4 py-3">
        <div>
          <p className="text-sm font-medium text-slate-900">
            Discovery status: {accountStatus === 'PAUSED' ? 'Paused' : 'Active'}
          </p>
          <p className="text-xs text-slate-600">
            Pause discovery without deleting your account.
          </p>
        </div>
        <button
          type="button"
          onClick={handleTogglePause}
          disabled={loading}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          {accountStatus === 'PAUSED' ? 'Resume discovery' : 'Pause discovery'}
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700" htmlFor="displayName">Display name</label>
          <input
            id="displayName"
            type="text"
            required
            minLength={2}
            maxLength={50}
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700" htmlFor="occupationType">Occupation type</label>
          <input
            id="occupationType"
            type="text"
            placeholder="Student, Intern, Software Engineer, etc."
            value={occupationType}
            onChange={(e) => setOccupationType(e.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700" htmlFor="bio">Bio</label>
          <textarea
            id="bio"
            rows={4}
            maxLength={500}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700" htmlFor="visibility">Profile visibility</label>
          <select
            id="visibility"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="PUBLIC">Public</option>
            <option value="PRIVATE">Private</option>
            <option value="HIDDEN">Hidden</option>
          </select>
        </div>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700">{message}</p> : null}
        <button
          type="submit"
          disabled={loading || saving}
          className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save & continue to preferences'}
        </button>
      </form>

      <div className="mt-8 pt-6 border-t border-slate-200">
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="text-sm font-medium text-red-600 hover:text-red-700"
          >
            Delete account
          </button>
        ) : (
          <div className="rounded-md bg-red-50 border border-red-200 p-4 space-y-3">
            <p className="text-sm text-red-800">
              This will permanently deactivate your account, remove your profile preferences, and revoke all active sessions.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700"
              >
                Confirm delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
