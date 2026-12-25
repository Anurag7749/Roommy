import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

export default function Safety() {
  const [blocks, setBlocks] = useState([]);
  const [reports, setReports] = useState([]);
  const [targetType, setTargetType] = useState('USER');
  const [targetId, setTargetId] = useState('');
  const [category, setCategory] = useState('');
  const [details, setDetails] = useState('');
  const [blockInput, setBlockInput] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    loadSafety();
  }, []);

  async function loadSafety() {
    setError('');
    try {
      const [blocksRes, reportsRes] = await Promise.all([api.get('/blocks'), api.get('/reports/mine')]);
      setBlocks(blocksRes.data.blocks || []);
      setReports(reportsRes.data.reports || []);
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load safety settings');
    }
  }

  async function handleBlock(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.post('/blocks', { blockedId: blockInput.trim() });
      setBlockInput('');
      setNotice('User blocked. Any active connections and contact sharing with them have been revoked.');
      await loadSafety();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to block user');
    }
  }

  async function handleUnblock(blockedId) {
    setError('');
    setNotice('');
    try {
      await api.delete(`/blocks/${blockedId}`);
      setNotice('User unblocked.');
      await loadSafety();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to unblock user');
    }
  }

  async function handleReport(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await api.post('/reports', {
        targetType,
        targetId: targetId.trim(),
        category: category.trim(),
        details: details.trim() || null,
      });
      setTargetId('');
      setCategory('');
      setDetails('');
      setNotice('Report submitted to the moderation queue.');
      await loadSafety();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to submit report');
    }
  }

  return (
    <Layout
      title="Safety & reporting"
      subtitle="Block users to immediately stop new contact and restrict visibility, or submit a report for moderation review."
    >
      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {notice ? (
        <p className="mt-4 rounded-md bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800">
          {notice}
        </p>
      ) : null}

      <section className="mt-6 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Blocked users</h2>
        <form onSubmit={handleBlock} className="flex gap-2">
          <input
            type="text"
            required
            placeholder="User UUID to block"
            value={blockInput}
            onChange={(e) => setBlockInput(e.target.value)}
            className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white">
            Block
          </button>
        </form>
        {blocks.length === 0 ? (
          <p className="text-sm text-slate-500">You have not blocked anyone.</p>
        ) : (
          <ul className="space-y-2">
            {blocks.map((b) => (
              <li key={b.id} className="flex items-center justify-between rounded-md border border-slate-200 px-4 py-2.5 text-sm">
                <span>
                  {b.displayName} <span className="text-xs text-slate-400">({b.blockedId})</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleUnblock(b.blockedId)}
                  className="text-xs font-medium text-slate-700 hover:underline"
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8 pt-6 border-t border-slate-200 space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Submit a report</h2>
        <form onSubmit={handleReport} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="USER">Profile / User</option>
              <option value="MESSAGE">Message</option>
              <option value="GROUP">Group</option>
            </select>
            <input
              type="text"
              required
              placeholder="Target UUID"
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <input
            type="text"
            required
            placeholder="Category (e.g. Harassment, Spam, Scam)"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <textarea
            rows={3}
            placeholder="Additional details (optional)"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            className="block w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
          <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">
            Submit report
          </button>
        </form>
      </section>

      <section className="mt-8 pt-6 border-t border-slate-200 space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Your submitted reports</h2>
        {reports.length === 0 ? (
          <p className="text-sm text-slate-500">No reports submitted.</p>
        ) : (
          <ul className="space-y-2">
            {reports.map((r) => (
              <li key={r.id} className="rounded-md border border-slate-200 px-4 py-2.5 text-sm flex justify-between">
                <span>
                  {r.targetType} · {r.category}
                </span>
                <span className="text-xs font-medium text-slate-600">{r.status}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Layout>
  );
}

