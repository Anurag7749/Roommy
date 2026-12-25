import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import Layout from '../components/Layout';
import ConfirmModal from '../components/ConfirmModal';
import { useAuth } from '../context/AuthContext';
import api from '../lib/api';
import {
  AlertCircleIcon,
  Badge,
  Button,
  Input,
  MessageIcon,
  SkeletonCard,
  useToast,
} from '../components/ui';

function getInitials(name) {
  const parts = String(name || 'RM').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'RM').slice(0, 2).toUpperCase();
}

export default function Chat() {
  const { conversationId } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [socketStatus, setSocketStatus] = useState('connecting');
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [confirmBlock, setConfirmBlock] = useState(null);
  const [blocking, setBlocking] = useState(false);

  const socketRef = useRef(null);
  const activeIdRef = useRef(conversationId || null);
  const bottomRef = useRef(null);

  useEffect(() => {
    activeIdRef.current = conversationId || null;
  }, [conversationId]);

  useEffect(() => {
    loadConversations();
    const socket = io('/', { withCredentials: true, transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketStatus('connected');
      if (activeIdRef.current) {
        socket.emit('conversation:join', { conversationId: activeIdRef.current });
      }
    });

    socket.on('disconnect', () => setSocketStatus('disconnected'));
    socket.on('connect_error', () => setSocketStatus('disconnected'));

    socket.on('message:new', (message) => {
      if (!message) return;
      const isViewing = message.conversationId === activeIdRef.current;

      setConversations((prev) =>
        prev
          .map((conv) =>
            conv.id === message.conversationId
              ? {
                  ...conv,
                  lastMessage: message,
                  lastMessageAt: message.createdAt,
                  unreadCount: isViewing || message.senderId === user?.id ? 0 : (conv.unreadCount || 0) + 1,
                }
              : conv,
          )
          .sort((a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime()),
      );

      if (!isViewing) return;
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
      if (message.senderId !== user?.id) {
        api.post(`/conversations/${message.conversationId}/read`).catch(() => undefined);
      }
    });

    socket.on('message:moderated', (payload) => {
      if (!payload || payload.conversationId !== activeIdRef.current) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === payload.messageId
            ? {
                ...m,
                moderationStatus: payload.moderationStatus,
                body: payload.moderationStatus === 'REMOVED' ? '[Message removed by moderation]' : m.body,
              }
            : m,
        ),
      );
    });

    socket.on('conversation:closed', (payload) => {
      if (payload?.conversationId && payload.conversationId === activeIdRef.current) {
        setError('This connection was disconnected and messaging is now closed.');
      }
      if (payload?.conversationId) {
        setConversations((prev) => prev.filter((c) => c.id !== payload.conversationId));
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setPage(1);
      setTotalPages(1);
      return undefined;
    }

    loadMessages(conversationId, 1, false);
    api.post(`/conversations/${conversationId}/read`).catch(() => undefined);
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c)),
    );

    const socket = socketRef.current;
    if (socket && socket.connected) {
      socket.emit('conversation:join', { conversationId });
    }

    return () => {
      if (socket) {
        socket.emit('conversation:leave', { conversationId });
      }
    };
  }, [conversationId]);

  useEffect(() => {
    if (page === 1) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, page]);

  async function loadConversations() {
    setLoading(true);
    setError('');
    try {
      const convRes = await api.get('/conversations');
      setConversations(convRes.data.conversations || []);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load conversations.');
    } finally {
      setLoading(false);
    }
  }

  async function loadMessages(id, targetPage = 1, prepend = false) {
    if (prepend) {
      setLoadingOlder(true);
    } else {
      setLoadingMessages(true);
      setError('');
    }
    try {
      const res = await api.get(`/conversations/${id}/messages`, {
        params: { page: targetPage, limit: 50 },
      });
      const fetched = res.data.items || [];
      setPage(targetPage);
      setTotalPages(res.data.pagination?.totalPages || 1);
      setMessages((prev) => {
        if (!prepend) return fetched;
        const existingIds = new Set(prev.map((m) => m.id));
        const older = fetched.filter((m) => !existingIds.has(m.id));
        return [...older, ...prev];
      });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to load messages.');
    } finally {
      setLoadingOlder(false);
      setLoadingMessages(false);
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
      setConversations((prev) =>
        prev
          .map((conv) => (conv.id === conversationId ? { ...conv, lastMessage: msg, lastMessageAt: msg.createdAt, unreadCount: 0 } : conv))
          .sort((a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime()),
      );
      setDraft('');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleBlockPeer() {
    if (!confirmBlock) return;
    setBlocking(true);
    try {
      await api.post('/blocks', { blockedId: confirmBlock.userId });
      toast.info(`${confirmBlock.displayName || 'User'} blocked and chat closed.`);
      setConfirmBlock(null);
      await loadConversations();
      navigate('/chat', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to block user.');
      setConfirmBlock(null);
    } finally {
      setBlocking(false);
    }
  }

  const activeConversation = conversations.find((c) => c.id === conversationId);

  return (
    <Layout
      wide
      title="Messages"
      subtitle="Real-time private chat unlocked exclusively between mutually accepted connections."
    >
      {error ? (
        <div role="alert" className="mt-4 flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircleIcon size={17} className="mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          <SkeletonCard />
          <div className="md:col-span-2"><SkeletonCard /></div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Conversation List */}
          <aside className="space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Conversations</h2>
              <Badge variant={socketStatus === 'connected' ? 'success' : 'warning'}>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    socketStatus === 'connected' ? 'bg-emerald-600' : 'bg-amber-600'
                  }`}
                />
                {socketStatus === 'connected' ? 'Live' : 'Syncing'}
              </Badge>
            </div>

            {conversations.length === 0 ? (
              <div className="rounded-card border border-dashed border-border-strong p-5 text-center text-xs text-ink-muted space-y-2">
                <MessageIcon size={20} className="mx-auto text-ink-muted" />
                <p>No active chats yet.</p>
                <Link to="/connections" className="inline-block font-semibold text-accent underline">
                  View connections
                </Link>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {conversations.map((conv) => {
                  const selected = conv.id === conversationId;
                  return (
                    <li key={conv.id}>
                      <Link
                        to={`/chat/${conv.id}`}
                        className={`flex items-center gap-3 rounded-control border p-3 transition-all ${
                          selected
                            ? 'border-navy bg-navy text-white shadow-sm'
                            : 'border-border bg-surface text-ink hover:bg-surface-subtle hover:border-border-strong'
                        }`}
                      >
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            selected ? 'bg-white/20 text-white' : 'bg-navy-soft text-navy'
                          }`}
                        >
                          {getInitials(conv.peer.displayName)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold truncate">{conv.peer.displayName}</p>
                            {conv.unreadCount > 0 ? (
                              <span className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                                {conv.unreadCount}
                              </span>
                            ) : null}
                          </div>
                          <p className={`text-xs truncate ${selected ? 'text-slate-300' : 'text-ink-muted'}`}>
                            {conv.lastMessage ? conv.lastMessage.body : 'Connected — say hello!'}
                          </p>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Message Panel */}
          <section className="md:col-span-2 flex flex-col rounded-card border border-border bg-surface overflow-hidden min-h-[460px] shadow-card">
            {!conversationId ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2 text-ink-muted">
                <MessageIcon size={28} />
                <p className="text-sm font-medium text-navy">Select a conversation</p>
                <p className="text-xs">Choose a connected roommate on the left to start chatting.</p>
              </div>
            ) : (
              <>
                <div className="border-b border-border bg-surface-subtle px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">
                      {getInitials(activeConversation?.peer?.displayName)}
                    </div>
                    <div>
                      <p className="font-semibold text-sm text-navy">
                        {activeConversation?.peer?.displayName || 'Conversation'}
                      </p>
                      <p className="text-[11px] text-emerald-700 font-medium">Mutually connected</p>
                    </div>
                  </div>
                  {activeConversation?.peer ? (
                    <div className="flex items-center gap-2 text-xs">
                      <Link
                        to={`/safety?targetType=USER&targetId=${encodeURIComponent(activeConversation.peer.userId)}&label=${encodeURIComponent(activeConversation.peer.displayName || 'User')}`}
                        className="rounded-control border border-border-strong bg-surface px-2.5 py-1 font-medium text-ink-secondary hover:bg-navy-soft"
                      >
                        Report
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConfirmBlock(activeConversation.peer)}
                        className="rounded-control border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-red-700 hover:bg-red-100"
                      >
                        Block
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-2.5 max-h-[420px] bg-canvas/40">
                  {page < totalPages ? (
                    <div className="text-center pb-2">
                      <button
                        type="button"
                        disabled={loadingOlder}
                        onClick={() => loadMessages(conversationId, page + 1, true)}
                        className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-ink-secondary hover:bg-navy-soft"
                      >
                        {loadingOlder ? 'Loading...' : 'Load older messages'}
                      </button>
                    </div>
                  ) : null}

                  {loadingMessages ? (
                    <p className="text-xs text-ink-muted text-center py-8">Loading messages...</p>
                  ) : messages.length === 0 ? (
                    <p className="text-sm text-ink-muted text-center py-10">No messages yet. Say hello!</p>
                  ) : (
                    messages.map((msg) => {
                      const mine = msg.senderId === user?.id;
                      return (
                        <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${
                              mine
                                ? 'bg-navy text-white rounded-br-sm'
                                : 'bg-surface border border-border text-ink rounded-bl-sm'
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                            <div className={`mt-1 flex items-center gap-2 text-[10px] ${mine ? 'text-slate-300' : 'text-ink-muted'}`}>
                              <span className="tabular-nums">
                                {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              {!mine && msg.moderationStatus !== 'REMOVED' ? (
                                <Link
                                  to={`/safety?targetType=MESSAGE&targetId=${encodeURIComponent(msg.id)}&label=${encodeURIComponent(`Message from ${activeConversation?.peer?.displayName || 'peer'}`)}`}
                                  className="hover:underline"
                                >
                                  Report
                                </Link>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                <form onSubmit={handleSend} className="border-t border-border bg-surface p-3 flex gap-2">
                  <Input
                    type="text"
                    placeholder="Write a message..."
                    maxLength={2000}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className="flex-1"
                  />
                  <Button type="submit" loading={sending} disabled={!draft.trim()}>
                    Send
                  </Button>
                </form>
              </>
            )}
          </section>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmBlock)}
        title={`Block ${confirmBlock?.displayName || 'this user'}?`}
        description="Blocking immediately revokes your connection, closes this chat room, and hides both profiles from each other."
        confirmLabel="Block user"
        busy={blocking}
        onConfirm={handleBlockPeer}
        onCancel={() => setConfirmBlock(null)}
      />
    </Layout>
  );
}
