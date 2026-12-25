import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout';
import api from '../lib/api';

export default function Connections() {
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    loadConnections();
  }, []);

  async function loadConnections() {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/connections');
      setConnections(res.data.connections || []);
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load connections');
    } finally {
      setLoading(false);
    }
  }

  async function performAction(path, successMessage) {
    setError('');
    setNotice('');
    try {
      await api.post(path);
      setNotice(successMessage);
      await loadConnections();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Action failed');
    }
  }

  async function toggleConsent(connectionId, fieldType, currentStatus) {
    setError('');
    setNotice('');
    const nextStatus = currentStatus === 'GRANTED' ? 'REVOKED' : 'GRANTED';
    try {
      const res = await api.put(`/connections/${connectionId}/contact-consent`, {
        fieldType,
        consentStatus: nextStatus,
      });
      setNotice(
        `${fieldType === 'EMAIL' ? 'Email' : 'Phone'} sharing ${nextStatus === 'GRANTED' ? 'enabled' : 'revoked'}. ${
          nextStatus === 'REVOKED' ? res.data.revocationNotice : ''
        }`,
      );
      await loadConnections();
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to update consent');
    }
  }

  const incoming = connections.filter((c) => c.status === 'PENDING' && c.direction === 'INCOMING');
  const outgoing = connections.filter((c) => c.status === 'PENDING' && c.direction === 'OUTGOING');
  const accepted = connections.filter((c) => c.status === 'ACCEPTED');

  return (
    <Layout
      title="Connections"
      subtitle="Accepting a connection enables private chat. Phone and email remain hidden unless each owner separately consents."
    >
      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {notice ? (
        <p className="mt-4 rounded-md bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm text-emerald-800">
          {notice}
        </p>
      ) : null}
      {loading ? <p className="mt-6 text-sm text-slate-600">Loading...</p> : null}

      {!loading ? (
        <div className="mt-6 space-y-8">
          <section>
            <h2 className="text-base font-semibold text-slate-900">Incoming requests ({incoming.length})</h2>
            {incoming.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No pending incoming requests.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {incoming.map((conn) => (
                  <li key={conn.id} className="rounded-md border border-slate-200 p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-900">{conn.peer.displayName || 'Unnamed user'}</p>
                      <p className="text-xs text-slate-600">
                        {[conn.peer.occupationType, conn.peer.location?.areaId, conn.peer.location?.cityId]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => performAction(`/connections/${conn.id}/accept`, 'Connection accepted. Private chat enabled.')}
                        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => performAction(`/connections/${conn.id}/decline`, 'Connection request declined.')}
                        className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
                      >
                        Decline
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900">Accepted connections ({accepted.length})</h2>
            {accepted.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                No accepted connections yet. Browse{' '}
                <Link to="/matches" className="font-medium text-slate-900 underline">matches</Link> to send a request.
              </p>
            ) : (
              <ul className="mt-3 space-y-4">
                {accepted.map((conn) => (
                  <li key={conn.id} className="rounded-md border border-slate-200 p-4 space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="font-semibold text-slate-900">{conn.peer.displayName || 'Unnamed user'}</p>
                        <p className="text-xs text-slate-600">
                          {[conn.peer.occupationType, conn.peer.location?.areaId, conn.peer.location?.cityId]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {conn.conversationId ? (
                          <Link
                            to={`/chat/${conn.conversationId}`}
                            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white"
                          >
                            Open chat
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          onClick={() =>
                            performAction(
                              `/connections/${conn.id}/revoke`,
                              'Disconnected. Chat closed and contact sharing revoked.',
                            )
                          }
                          className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700"
                        >
                          Disconnect
                        </button>
                      </div>
                    </div>

                    <div className="rounded bg-slate-50 border border-slate-200 p-3 text-xs space-y-2">
                      <p className="font-medium text-slate-800">Contact details shared with you</p>
                      <p className="text-slate-600">
                        Email: {conn.peer.sharedContact.email || 'Hidden (not shared)'} · Phone:{' '}
                        {conn.peer.sharedContact.phone || 'Hidden (not shared)'}
                      </p>
                      <div className="pt-2 border-t border-slate-200 flex flex-wrap gap-2 items-center">
                        <span className="font-medium text-slate-800">Your sharing consent:</span>
                        <button
                          type="button"
                          onClick={() => toggleConsent(conn.id, 'EMAIL', conn.myContactConsent.EMAIL)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          {conn.myContactConsent.EMAIL === 'GRANTED' ? 'Revoke email' : 'Share email'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleConsent(conn.id, 'PHONE', conn.myContactConsent.PHONE)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          {conn.myContactConsent.PHONE === 'GRANTED' ? 'Revoke phone' : 'Share phone'}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500">{conn.revocationNotice}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900">Sent requests ({outgoing.length})</h2>
            {outgoing.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No pending outgoing requests.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {outgoing.map((conn) => (
                  <li key={conn.id} className="rounded-md border border-slate-200 p-4 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-900">{conn.peer.displayName || 'Unnamed user'}</p>
                      <p className="text-xs text-slate-500">
                        Pending · expires {new Date(conn.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => performAction(`/connections/${conn.id}/revoke`, 'Request cancelled.')}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </Layout>
  );
}

