import { useEffect, useState } from 'react';
import Layout from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';

export default function AdminModeration() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [tab, setTab] = useState('reports');

  const [reports, setReports] = useState([]);
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [reportsPage, setReportsPage] = useState(1);
  const [reportsTotalPages, setReportsTotalPages] = useState(1);
  const [notes, setNotes] = useState({});

  const [auditLogs, setAuditLogs] = useState([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(1);
  const [auditActionFilter, setAuditActionFilter] = useState('');

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (tab === 'reports') {
      loadQueue(1);
    } else if (isAdmin) {
      loadAuditLogs(1);
    }
  }, [tab, statusFilter]);

  async function loadQueue(page = 1) {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 20 };
      if (statusFilter) params.status = statusFilter;
      const res = await api.get('/admin/reports', { params });
      setReports(res.data.items || []);
      setReportsPage(res.data.pagination?.page || page);
      setReportsTotalPages(res.data.pagination?.totalPages || 1);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load moderation queue');
    } finally {
      setLoading(false);
    }
  }

  async function loadAuditLogs(page = 1) {
    setLoading(true);
    setError('');
    try {
      const params = { page, limit: 30 };
      if (auditActionFilter.trim()) params.action = auditActionFilter.trim();
      const res = await api.get('/admin/audit-logs', { params });
      setAuditLogs(res.data.items || []);
      setAuditPage(res.data.pagination?.page || page);
      setAuditTotalPages(res.data.pagination?.totalPages || 1);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load audit logs');
    } finally {
      setLoading(false);
    }
  }

  async function handleAction(reportId, status, messageModerationStatus) {
    setError('');
    try {
      const resolutionNote = (notes[reportId] || '').trim() || undefined;
      await api.post(`/admin/reports/${reportId}/action`, {
        status,
        ...(resolutionNote ? { resolutionNote } : {}),
        ...(messageModerationStatus ? { messageModerationStatus } : {}),
      });
      await loadQueue(reportsPage);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update report');
    }
  }

  return (
    <Layout
      wide
      title="Moderation & Audit"
      subtitle="Restricted to moderators and administrators. Every read and action is recorded in the audit log."
    >
      <div className="mt-4 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('reports')}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${
            tab === 'reports' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          Moderation queue
        </button>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              tab === 'audit' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Audit logs
          </button>
        ) : null}
      </div>

      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}

      {tab === 'reports' ? (
        <div className="mt-4 space-y-4">
          <div className="flex items-center gap-2">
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

          {loading ? <p className="text-sm text-slate-600">Loading...</p> : null}

          {!loading && reports.length === 0 ? (
            <p className="text-sm text-slate-500">No reports matching this status.</p>
          ) : (
            <ul className="space-y-3">
              {reports.map((report) => {
                const closed = report.status === 'RESOLVED' || report.status === 'DISMISSED';
                return (
                  <li key={report.id} className="rounded-md border border-slate-200 p-4 space-y-2 text-sm">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {report.targetType} · {report.category}
                      </span>
                      <span className="text-xs font-medium rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">
                        {report.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Reporter: <strong>{report.reporterName || report.reporterId}</strong> · Target:{' '}
                      <strong>{report.targetSummary || report.targetId}</strong>
                    </p>
                    {report.details ? <p className="text-slate-700">{report.details}</p> : null}
                    {report.resolutionNote ? (
                      <p className="text-xs text-slate-500 italic">Note: {report.resolutionNote}</p>
                    ) : null}

                    {!closed ? (
                      <div className="space-y-2 pt-2">
                        <input
                          type="text"
                          placeholder="Resolution note (optional)"
                          value={notes[report.id] || ''}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [report.id]: e.target.value }))}
                          className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          {report.status === 'OPEN' ? (
                            <button
                              type="button"
                              onClick={() => handleAction(report.id, 'REVIEWING')}
                              className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                            >
                              Mark reviewing
                            </button>
                          ) : null}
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
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}

          {reportsTotalPages > 1 ? (
            <div className="flex items-center justify-between text-xs pt-2">
              <button
                type="button"
                disabled={reportsPage <= 1}
                onClick={() => loadQueue(reportsPage - 1)}
                className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50"
              >
                Previous
              </button>
              <span>Page {reportsPage} of {reportsTotalPages}</span>
              <button
                type="button"
                disabled={reportsPage >= reportsTotalPages}
                onClick={() => loadQueue(reportsPage + 1)}
                className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadAuditLogs(1);
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              type="text"
              placeholder="Filter by action (e.g. REPORT_RESOLVED)"
              value={auditActionFilter}
              onChange={(e) => setAuditActionFilter(e.target.value)}
              className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <button type="submit" className="rounded-md bg-slate-900 px-4 py-1.5 text-sm text-white">
              Filter
            </button>
          </form>

          {loading ? <p className="text-sm text-slate-600">Loading...</p> : null}
          {!loading && auditLogs.length === 0 ? (
            <p className="text-sm text-slate-500">No audit entries found.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Time</th>
                    <th className="px-3 py-2 font-medium">Action</th>
                    <th className="px-3 py-2 font-medium">Resource</th>
                    <th className="px-3 py-2 font-medium">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-500">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-800">{log.action}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {log.resourceType}
                        {log.resourceId ? ` (${log.resourceId.slice(0, 8)}…)` : ''}
                      </td>
                      <td className="px-3 py-2 text-slate-700">{log.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {auditTotalPages > 1 ? (
            <div className="flex items-center justify-between text-xs pt-2">
              <button
                type="button"
                disabled={auditPage <= 1}
                onClick={() => loadAuditLogs(auditPage - 1)}
                className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50"
              >
                Previous
              </button>
              <span>Page {auditPage} of {auditTotalPages}</span>
              <button
                type="button"
                disabled={auditPage >= auditTotalPages}
                onClick={() => loadAuditLogs(auditPage + 1)}
                className="rounded border border-slate-300 px-3 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          ) : null}
        </div>
      )}
    </Layout>
  );
}
