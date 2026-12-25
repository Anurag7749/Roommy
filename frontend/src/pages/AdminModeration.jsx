import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

export default function AdminModeration() {
  const [reports, setReports] = useState([]);
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    loadQueue();
  }, [statusFilter]);

  async function loadQueue() {
    setLoading(true);
    setError('');
    try {
      const params = statusFilter ? { status: statusFilter } : {};
      const res = await api.get('/admin/reports', { params });
      setReports(res.data.items || []);
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load moderation queue');
    } finally {
      setLoading(false);
    }
  }

  async function handleAction(reportId, status, messageModerationStatus) {
    setError('');
    try {
      await api.post(`/admin/reports/${reportId}/action`, {
        status,
        ...(messageModerationStatus ? { messageModerationStatus } : {}),
      });
      await loadQueue();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update report');
    }
  }

  return (
    <Layout
      title="Moderation queue"
      subtitle="Restricted to moderators and administrators. Every read and action is recorded in the audit log."
    >
      <div className="mt-4 flex items-center gap-2">
        <label className="text-xs font-medium text-slate-700" htmlFor="queueStatus">Status:</label>
        <select
          id="queueStatus"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
        >
          <option value="OPEN">Open</option>
          <option value="REVIEWING">Reviewing</option>
          <option value="RESOLVED">Resolved</option>
          <option value="DISMISSED">Dismissed</option>
          <option value="">All</option>
        </select>
      </div>

      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {loading ? <p className="mt-4 text-sm text-slate-600">Loading...</p> : null}

      {!loading && !error && reports.length === 0 ? (
        <p className="mt-6 text-sm text-slate-500">No reports matching this status.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {reports.map((report) => (
            <li key={report.id} className="rounded-md border border-slate-200 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="font-semibold text-slate-900">
                  {report.targetType} · {report.category}
                </span>
                <span className="text-xs font-medium text-slate-600">{report.status}</span>
              </div>
              <p className="text-xs text-slate-500">Target: {report.targetId}</p>
              {report.details ? <p className="text-slate-700">{report.details}</p> : null}
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleAction(report.id, 'REVIEWING')}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                >
                  Mark reviewing
                </button>
                <button
                  type="button"
                  onClick={() => handleAction(report.id, 'RESOLVED')}
                  className="rounded bg-slate-900 px-2.5 py-1 text-xs text-white"
                >
                  Resolve
                </button>
                {report.targetType === 'MESSAGE' ? (
                  <button
                    type="button"
                    onClick={() => handleAction(report.id, 'RESOLVED', 'REMOVED')}
                    className="rounded bg-red-700 px-2.5 py-1 text-xs text-white"
                  >
                    Remove message &amp; resolve
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleAction(report.id, 'DISMISSED')}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-600"
                >
                  Dismiss
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}

