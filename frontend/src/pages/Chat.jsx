import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import Layout from '../components/Layout';
import api from '../lib/api';

export default function Chat() {
  const { conversationId } = useParams();
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const socketRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    init();
    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    loadMessages(conversationId);

    const socket = socketRef.current;
    if (socket) {
      socket.emit('conversation:join', { conversationId });
      return () => {
        socket.emit('conversation:leave', { conversationId });
      };
    }
    return undefined;
  }, [conversationId]);

  async function init() {
    setLoading(true);
    setError('');
    try {
      const [meRes, convRes] = await Promise.all([api.get('/auth/me'), api.get('/conversations')]);
      setCurrentUserId(meRes.data.user.id);
      setConversations(convRes.data.conversations || []);

      const socket = io('/', { withCredentials: true, transports: ['websocket', 'polling'] });
      socketRef.current = socket;

      socket.on('message:new', (message) => {
        setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
      });

      socket.on('conversation:closed', (payload) => {
        if (payload?.conversationId === conversationId) {
          setError('This connection was disconnected and messaging is now closed.');
        }
      });

      if (conversationId) {
        socket.emit('conversation:join', { conversationId });
      }
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load conversations');
    } finally {
      setLoading(false);
    }
  }

  async function loadMessages(id) {
    setError('');
    try {
      const res = await api.get(`/conversations/${id}/messages`);
      setMessages(res.data.items || []);
    } catch (err) {
      if (err.response?.status === 401) {
        navigate('/login');
        return;
      }
      setError(err.response?.data?.error?.message || 'Unable to load messages');
    }
  }

  async function handleSend(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !conversationId) return;

    setSending(true);
    setError('');
    try {
      const res = await api.post(`/conversations/${conversationId}/messages`, { body });
      const msg = res.data.message;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setDraft('');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to send message');
    } finally {
      setSending(false);
    }
  }

  const activeConversation = conversations.find((c) => c.id === conversationId);

  return (
    <Layout
      title="Messages"
      subtitle="Private chat is only enabled between mutually accepted connections."
    >
      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {loading ? <p className="mt-6 text-sm text-slate-600">Loading...</p> : null}

      {!loading ? (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          <aside className="space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Conversations</h2>
            {conversations.length === 0 ? (
              <p className="text-sm text-slate-500">
                No active chats.{' '}
                <Link to="/connections" className="text-slate-900 underline">View connections</Link>
              </p>
            ) : (
              <ul className="space-y-1">
                {conversations.map((conv) => (
                  <li key={conv.id}>
                    <Link
                      to={`/chat/${conv.id}`}
                      className={`block rounded-md border px-3 py-2 text-sm ${
                        conv.id === conversationId
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-900'
                      }`}
                    >
                      <p className="font-medium truncate">{conv.peer.displayName}</p>
                      {conv.lastMessage ? (
                        <p
                          className={`text-xs truncate ${
                            conv.id === conversationId ? 'text-slate-300' : 'text-slate-500'
                          }`}
                        >
                          {conv.lastMessage.body}
                        </p>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section className="md:col-span-2 flex flex-col border border-slate-200 rounded-md min-h-[360px]">
            {!conversationId ? (
              <div className="flex-1 flex items-center justify-center p-6 text-sm text-slate-500">
                Select a conversation to start messaging.
              </div>
            ) : (
              <>
                <div className="border-b border-slate-200 px-4 py-2.5 flex items-center justify-between">
                  <span className="font-medium text-sm text-slate-900">
                    {activeConversation?.peer?.displayName || 'Conversation'}
                  </span>
                  <Link to="/connections" className="text-xs text-slate-500 hover:text-slate-900">
                    Manage consent / disconnect
                  </Link>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-2 max-h-96">
                  {messages.length === 0 ? (
                    <p className="text-sm text-slate-500 text-center py-6">No messages yet. Say hello!</p>
                  ) : (
                    messages.map((msg) => {
                      const mine = msg.senderId === currentUserId;
                      return (
                        <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                              mine ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-900'
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                            <p className={`mt-1 text-[10px] ${mine ? 'text-slate-300' : 'text-slate-500'}`}>
                              {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form onSubmit={handleSend} className="border-t border-slate-200 p-3 flex gap-2">
                  <input
                    type="text"
                    placeholder="Write a message..."
                    maxLength={2000}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  >
                    Send
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      ) : null}
    </Layout>
  );
}

