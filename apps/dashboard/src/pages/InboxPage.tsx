import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  MessageSquarePlus,
  Plus,
  Send,
  ShieldAlert,
  StickyNote,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { CounselorConversationRow, CounselorRow, MessageRow } from '@msaada/shared';
import { useAuth } from '../context/AuthContext.js';
import { filterConversationsByTab, type QueueTab } from '../lib/queue.js';
import { supabase, WEBHOOK_API_URL } from '../lib/supabase.js';
import {
  formatDateTime,
  formatShortTime,
  get24HourWindowStatus,
  getWaitTimerInfo,
} from '../lib/time.js';
import {
  Button,
  EmptyState,
  Input,
  LoadingSkeleton,
  PriorityBadge,
  StatusBadge,
  Textarea,
  cn,
} from '../components/ui.js';

interface QuickReplyRow {
  id: string;
  title: string;
  body: string;
  sort_order: number;
  active: boolean;
}

export function InboxPage() {
  const { session, counselor } = useAuth();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<QueueTab>('waiting');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showMobileDetails, setShowMobileDetails] = useState(false);
  const [seenAtByConv, setSeenAtByConv] = useState<Record<string, number>>({});

  // Live 30s ticker so waiting timers and 24h windows update smoothly
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Composer & action state
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferTarget, setTransferTarget] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);

  // Quick reply editing state
  const [addingQuickReply, setAddingQuickReply] = useState(false);
  const [qrTitle, setQrTitle] = useState('');
  const [qrBody, setQrBody] = useState('');

  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const conversationsQuery = useQuery({
    queryKey: ['counselor_conversations'],
    queryFn: async () => {
      const res = await supabase
        .from('counselor_conversations')
        .select('*')
        .returns<CounselorConversationRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  const counselorsQuery = useQuery({
    queryKey: ['active_counselors'],
    queryFn: async () => {
      const res = await supabase
        .from('counselors')
        .select('*')
        .eq('active', true)
        .order('display_name', { ascending: true })
        .returns<CounselorRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  const quickRepliesQuery = useQuery({
    queryKey: ['quick_replies'],
    queryFn: async () => {
      const res = await supabase
        .from('quick_replies')
        .select('*')
        .eq('active', true)
        .order('sort_order', { ascending: true })
        .returns<QuickReplyRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  const messagesQuery = useQuery({
    queryKey: ['messages', selectedId],
    enabled: Boolean(selectedId),
    queryFn: async () => {
      if (!selectedId) return [];
      const res = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', selectedId)
        .order('created_at', { ascending: true })
        .returns<MessageRow[]>();
      if (res.error) throw new Error(res.error.message);
      return res.data ?? [];
    },
  });

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messagesQuery.data?.length, selectedId]);

  const allConversations = useMemo(() => conversationsQuery.data ?? [], [conversationsQuery.data]);

  const waitingList = useMemo(
    () => filterConversationsByTab(allConversations, 'waiting', counselor?.user_id),
    [allConversations, counselor?.user_id],
  );
  const myChatsList = useMemo(
    () => filterConversationsByTab(allConversations, 'mine', counselor?.user_id),
    [allConversations, counselor?.user_id],
  );
  const closedList = useMemo(
    () => filterConversationsByTab(allConversations, 'closed', counselor?.user_id),
    [allConversations, counselor?.user_id],
  );

  const currentList =
    activeTab === 'waiting' ? waitingList : activeTab === 'mine' ? myChatsList : closedList;

  const selectedConversation = useMemo(
    () => allConversations.find((c) => c.id === selectedId) ?? null,
    [allConversations, selectedId],
  );

  function selectConversation(conv: CounselorConversationRow) {
    setSelectedId(conv.id);
    setShowMobileDetails(false);
    setSendError(null);
    setConfirmClose(false);
    setSeenAtByConv((prev) => ({ ...prev, [conv.id]: Date.now() }));
  }

  function isUnread(conv: CounselorConversationRow): boolean {
    if (conv.id === selectedId) return false;
    const seenAt = seenAtByConv[conv.id];
    if (conv.status === 'WAITING_HUMAN' && !seenAt) return true;
    if (!conv.last_user_message_at) return false;
    const msgAt = new Date(conv.last_user_message_at).getTime();
    return !seenAt || msgAt > seenAt;
  }

  async function callWebhookApi(path: string, body?: Record<string, unknown>) {
    const token = session?.access_token;
    if (!token) throw new Error('Not signed in');
    const res = await fetch(`${WEBHOOK_API_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.message ?? data.error ?? `Request failed (${res.status})`);
    }
    return data;
  }

  async function handleSend(mode: 'text' | 'template' = 'text') {
    if (!selectedConversation) return;
    const trimmed = draft.trim();
    if (mode === 'text' && !trimmed) return;

    setSending(true);
    setSendError(null);
    try {
      await callWebhookApi('/api/send', {
        conversationId: selectedConversation.id,
        mode,
        ...(mode === 'text' ? { body: trimmed } : {}),
      });
      if (mode === 'text') setDraft('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['messages', selectedConversation.id] }),
        queryClient.invalidateQueries({ queryKey: ['counselor_conversations'] }),
      ]);
      if (selectedConversation.status === 'WAITING_HUMAN') {
        setActiveTab('mine');
      }
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to send reply.');
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend('text');
    }
  }

  async function handleClaim() {
    if (!selectedConversation || !counselor) return;
    setSendError(null);
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('conversations')
      .update({
        status: 'HUMAN',
        assigned_counselor: counselor.user_id,
        claimed_at: selectedConversation.claimed_at ?? nowIso,
      })
      .eq('id', selectedConversation.id);

    if (error) {
      setSendError(error.message);
      return;
    }

    await supabase.from('audit_log').insert({
      actor: counselor.user_id,
      action: 'COUNSELOR_CLAIM_CONVERSATION',
      target: selectedConversation.id,
    });

    setActiveTab('mine');
    await queryClient.invalidateQueries({ queryKey: ['counselor_conversations'] });
  }

  async function handleTransfer() {
    if (!selectedConversation || !counselor || !transferTarget) return;
    setSendError(null);
    const { error } = await supabase
      .from('conversations')
      .update({
        status: 'HUMAN',
        assigned_counselor: transferTarget,
        claimed_at: selectedConversation.claimed_at ?? new Date().toISOString(),
      })
      .eq('id', selectedConversation.id);

    if (error) {
      setSendError(error.message);
      return;
    }

    await supabase.from('audit_log').insert({
      actor: counselor.user_id,
      action: 'COUNSELOR_TRANSFER_CONVERSATION',
      target: selectedConversation.id,
      metadata: { to_counselor: transferTarget },
    });

    setShowTransfer(false);
    setTransferTarget('');
    await queryClient.invalidateQueries({ queryKey: ['counselor_conversations'] });
  }

  async function handleAddPrivateNote() {
    if (!selectedConversation || !counselor || !noteDraft.trim()) return;
    setSendError(null);
    const { error } = await supabase.from('messages').insert({
      conversation_id: selectedConversation.id,
      direction: 'out',
      sender_type: 'counselor',
      body: noteDraft.trim(),
      is_private_note: true,
    });
    if (error) {
      setSendError(error.message);
      return;
    }

    await supabase.from('audit_log').insert({
      actor: counselor.user_id,
      action: 'COUNSELOR_ADD_PRIVATE_NOTE',
      target: selectedConversation.id,
    });

    setNoteDraft('');
    setShowNoteForm(false);
    await queryClient.invalidateQueries({ queryKey: ['messages', selectedConversation.id] });
  }

  async function handleCloseChat() {
    if (!selectedConversation) return;
    setSending(true);
    setSendError(null);
    try {
      await callWebhookApi(`/api/conversations/${selectedConversation.id}/close`);
      setConfirmClose(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['messages', selectedConversation.id] }),
        queryClient.invalidateQueries({ queryKey: ['counselor_conversations'] }),
      ]);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to close conversation.');
    } finally {
      setSending(false);
    }
  }

  async function handleAddQuickReply() {
    if (!qrTitle.trim() || !qrBody.trim() || !counselor) return;
    const { error } = await supabase.from('quick_replies').insert({
      title: qrTitle.trim(),
      body: qrBody.trim(),
      sort_order: (quickRepliesQuery.data?.length ?? 0) + 1,
      created_by: counselor.user_id,
    });
    if (error) {
      setSendError(error.message);
      return;
    }
    setQrTitle('');
    setQrBody('');
    setAddingQuickReply(false);
    await queryClient.invalidateQueries({ queryKey: ['quick_replies'] });
  }

  async function handleDeleteQuickReply(id: string) {
    await supabase.from('quick_replies').update({ active: false }).eq('id', id);
    await queryClient.invalidateQueries({ queryKey: ['quick_replies'] });
  }

  const windowStatus = selectedConversation
    ? get24HourWindowStatus(selectedConversation.last_user_message_at, nowMs)
    : null;

  return (
    <div className="flex flex-1 flex-col lg:h-[calc(100vh-4rem)] lg:flex-row lg:overflow-hidden">
      {/* LEFT COLUMN: Queue (320px on desktop) */}
      <aside
        aria-label="Conversation queue"
        className={cn(
          'flex w-full flex-col border-r border-border bg-surface lg:w-80 lg:shrink-0',
          selectedConversation ? 'hidden lg:flex' : 'flex',
        )}
      >
        <div className="border-b border-border p-3">
          <div
            role="tablist"
            aria-label="Queue filters"
            className="grid grid-cols-3 gap-1 rounded-lg bg-surface-muted p-1"
          >
            {(
              [
                { id: 'waiting', label: 'Waiting', count: waitingList.length },
                { id: 'mine', label: 'My chats', count: myChatsList.length },
                { id: 'closed', label: 'Closed', count: closedList.length },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                  activeTab === tab.id
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-muted hover:text-ink',
                )}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border">
          {conversationsQuery.isLoading ? (
            <LoadingSkeleton rows={5} />
          ) : conversationsQuery.isError ? (
            <EmptyState
              icon={<AlertTriangle className="h-5 w-5 text-priority-fg" />}
              title="Could not load queue"
              description="Please check your connection and try refreshing."
            />
          ) : currentList.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title={
                activeTab === 'waiting'
                  ? 'No one is waiting right now'
                  : activeTab === 'mine'
                    ? 'No active chats assigned to you'
                    : 'No closed chats yet'
              }
              description={
                activeTab === 'waiting'
                  ? 'New anonymous referral requests will appear here automatically.'
                  : 'Select Waiting to claim an incoming request.'
              }
            />
          ) : (
            currentList.map((conv) => {
              const timer = getWaitTimerInfo(
                conv.status === 'WAITING_HUMAN'
                  ? (conv.handoff_requested_at ?? conv.created_at)
                  : (conv.last_user_message_at ?? conv.created_at),
                nowMs,
              );
              const unread = isUnread(conv);
              const selected = conv.id === selectedId;

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => selectConversation(conv)}
                  className={cn(
                    'flex w-full flex-col gap-1.5 p-4 text-left transition-colors hover:bg-surface-muted/70',
                    selected && 'bg-active-bg/40 border-l-4 border-l-primary',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {unread && (
                        <span
                          className="h-2.5 w-2.5 rounded-full bg-primary"
                          aria-label="Unread messages"
                        />
                      )}
                      <span className="font-semibold text-ink">{conv.display_label}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {conv.risk_flag && <PriorityBadge />}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate rounded bg-surface-muted px-2 py-0.5 text-muted">
                      {conv.topic_title ?? 'General support'}
                    </span>

                    {conv.status === 'WAITING_HUMAN' ? (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium',
                          timer.urgency === 'overdue'
                            ? 'bg-priority-bg text-priority-fg'
                            : timer.urgency === 'warning'
                              ? 'bg-waiting-bg text-waiting-fg'
                              : 'text-muted',
                        )}
                      >
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {timer.urgency === 'overdue' ? `Overdue · ${timer.label}` : timer.label}
                        </span>
                      </span>
                    ) : (
                      <span className="text-muted">
                        {formatShortTime(conv.last_user_message_at ?? conv.created_at)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* CENTRE COLUMN: Chat Thread */}
      <section
        aria-label="Chat thread"
        className={cn(
          'flex min-w-0 flex-1 flex-col bg-bg',
          !selectedConversation ? 'hidden lg:flex' : showMobileDetails ? 'hidden lg:flex' : 'flex',
        )}
      >
        {!selectedConversation ? (
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState
              icon={<MessageSquarePlus className="h-6 w-6" />}
              title="Select a conversation"
              description="Choose a person from the queue on the left to read messages or claim a waiting chat."
            />
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3">
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="lg:hidden"
                  onClick={() => setSelectedId(null)}
                  aria-label="Back to queue"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </Button>

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-ink">
                      {selectedConversation.display_label}
                    </h2>
                    <StatusBadge status={selectedConversation.status} />
                    {selectedConversation.risk_flag && <PriorityBadge />}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{windowStatus?.label}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedConversation.status === 'WAITING_HUMAN' && (
                  <Button type="button" size="sm" onClick={() => void handleClaim()}>
                    <UserCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Claim chat</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="lg:hidden"
                  onClick={() => setShowMobileDetails(true)}
                >
                  <Info className="h-4 w-4" aria-hidden="true" />
                  <span>Session details</span>
                </Button>
              </div>
            </div>

            {/* Messages list */}
            <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">
              {messagesQuery.isLoading ? (
                <LoadingSkeleton rows={4} />
              ) : messagesQuery.isError ? (
                <EmptyState
                  icon={<AlertTriangle className="h-5 w-5 text-priority-fg" />}
                  title="Unable to load messages"
                  description="Please refresh or try selecting this conversation again."
                />
              ) : (messagesQuery.data?.length ?? 0) === 0 ? (
                <EmptyState
                  icon={<Clock className="h-5 w-5" />}
                  title="No messages in this thread yet"
                  description="Claim the chat and send a warm greeting when you are ready."
                />
              ) : (
                messagesQuery.data?.map((msg) => {
                  if (msg.sender_type === 'system') {
                    return (
                      <div key={msg.id} className="flex justify-center py-1">
                        <span className="rounded-full bg-surface-muted px-3 py-1 text-xs text-muted">
                          {msg.body} · {formatShortTime(msg.created_at)}
                        </span>
                      </div>
                    );
                  }

                  if (msg.is_private_note) {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-lg rounded-lg border border-waiting-fg/30 bg-waiting-bg/60 px-4 py-2.5 text-sm text-ink">
                          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-waiting-fg">
                            <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Private note (internal only)</span>
                          </div>
                          <p className="whitespace-pre-wrap">{msg.body}</p>
                          <span className="mt-1 block text-right text-[11px] text-muted">
                            {formatShortTime(msg.created_at)}
                          </span>
                        </div>
                      </div>
                    );
                  }

                  const isUser = msg.direction === 'in';
                  return (
                    <div
                      key={msg.id}
                      className={cn('flex', isUser ? 'justify-start' : 'justify-end')}
                    >
                      <div
                        className={cn(
                          'max-w-lg rounded-lg px-4 py-2.5 text-sm shadow-sm',
                          isUser
                            ? 'border border-border bg-surface text-ink'
                            : 'border border-primary/20 bg-active-bg/60 text-ink',
                        )}
                      >
                        <p className="whitespace-pre-wrap">{msg.body}</p>
                        <span className="mt-1 block text-right text-[11px] text-muted">
                          {isUser ? selectedConversation.display_label : 'Counsellor'} ·{' '}
                          {formatShortTime(msg.created_at)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={threadEndRef} />
            </div>

            {/* Composer */}
            <div className="border-t border-border bg-surface p-4">
              {sendError && (
                <div
                  role="alert"
                  className="mb-3 rounded-lg border border-priority-fg/30 bg-priority-bg px-3 py-2 text-xs text-priority-fg"
                >
                  {sendError}
                </div>
              )}

              {selectedConversation.status === 'CLOSED' ? (
                <p className="text-center text-sm text-muted">
                  This session is closed. Message bodies are retained for the configured retention
                  period before automatic cleanup.
                </p>
              ) : !windowStatus?.isOpen ? (
                <div className="flex flex-col gap-2 rounded-lg border border-waiting-fg/30 bg-waiting-bg/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-waiting-fg">
                    WhatsApp&apos;s 24-hour free-form reply window has expired. You can send an
                    approved follow-up template so the user can reply again.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    disabled={sending}
                    onClick={() => void handleSend('template')}
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Send follow-up template</span>
                  </Button>
                </div>
              ) : (
                <div className="flex items-end gap-2">
                  <label htmlFor="reply-composer" className="sr-only">
                    Reply to {selectedConversation.display_label}
                  </label>
                  <Textarea
                    id="reply-composer"
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Write a calm, supportive reply… (Enter to send, Shift+Enter for new line)"
                    disabled={sending}
                    className="resize-none"
                  />
                  <Button
                    type="button"
                    disabled={sending || !draft.trim()}
                    onClick={() => void handleSend('text')}
                    aria-label="Send reply"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Send</span>
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* RIGHT COLUMN: Session Panel & Quick Replies */}
      {selectedConversation && (
        <aside
          aria-label="Session details and quick replies"
          className={cn(
            'w-full flex-col overflow-y-auto border-l border-border bg-surface p-4 lg:flex lg:w-80 lg:shrink-0',
            showMobileDetails ? 'flex' : 'hidden lg:flex',
          )}
        >
          <div className="mb-3 flex items-center justify-between lg:hidden">
            <h3 className="text-sm font-semibold">Session details</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowMobileDetails(false)}
            >
              Back to chat
            </Button>
          </div>

          {/* Fixed privacy reminder */}
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-primary/25 bg-active-bg/50 p-3 text-xs text-active-fg">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="font-medium">
              You cannot see this person&apos;s phone number. Do not ask for personal identifiers.
            </p>
          </div>

          {/* Session metadata */}
          <dl className="space-y-2 rounded-lg border border-border bg-bg p-3 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Reference code</dt>
              <dd className="font-semibold text-ink">{selectedConversation.session_code}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Chosen topic</dt>
              <dd className="font-medium text-ink">
                {selectedConversation.topic_title ?? 'General support'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Handoff requested</dt>
              <dd className="text-ink">
                {formatDateTime(selectedConversation.handoff_requested_at)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Assigned to</dt>
              <dd className="text-ink">
                {selectedConversation.assigned_counselor_name ?? 'Unassigned'}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Response timer</dt>
              <dd className="font-medium text-ink">
                {selectedConversation.claimed_at && selectedConversation.handoff_requested_at
                  ? `${Math.max(
                      0,
                      Math.round(
                        (new Date(selectedConversation.claimed_at).getTime() -
                          new Date(selectedConversation.handoff_requested_at).getTime()) /
                          60_000,
                      ),
                    )}m to claim`
                  : getWaitTimerInfo(selectedConversation.handoff_requested_at, nowMs).label}
              </dd>
            </div>
          </dl>

          {/* Session Actions */}
          {selectedConversation.status !== 'CLOSED' && (
            <div className="mt-4 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleClaim()}
                  disabled={
                    selectedConversation.status === 'HUMAN' &&
                    selectedConversation.assigned_counselor === counselor?.user_id
                  }
                >
                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Claim chat</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowTransfer((v) => !v)}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Transfer</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowNoteForm((v) => !v)}
                >
                  <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add private note</span>
                </Button>

                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => setConfirmClose((v) => !v)}
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Close chat</span>
                </Button>
              </div>

              {showTransfer && (
                <div className="space-y-2 rounded-lg border border-border bg-bg p-3">
                  <label htmlFor="transfer-select" className="block text-xs font-medium text-ink">
                    Transfer to active counsellor
                  </label>
                  <select
                    id="transfer-select"
                    value={transferTarget}
                    onChange={(e) => setTransferTarget(e.target.value)}
                    className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
                  >
                    <option value="">Select counsellor…</option>
                    {(counselorsQuery.data ?? [])
                      .filter((c) => c.user_id !== counselor?.user_id)
                      .map((c) => (
                        <option key={c.user_id} value={c.user_id}>
                          {c.display_name} ({c.role})
                        </option>
                      ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    className="w-full"
                    disabled={!transferTarget}
                    onClick={() => void handleTransfer()}
                  >
                    Confirm transfer
                  </Button>
                </div>
              )}

              {showNoteForm && (
                <div className="space-y-2 rounded-lg border border-waiting-fg/30 bg-waiting-bg/30 p-3">
                  <label
                    htmlFor="private-note-input"
                    className="block text-xs font-medium text-ink"
                  >
                    Private internal note (never sent on WhatsApp)
                  </label>
                  <Textarea
                    id="private-note-input"
                    rows={2}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Add handover context without personal identifiers…"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="w-full"
                    disabled={!noteDraft.trim()}
                    onClick={() => void handleAddPrivateNote()}
                  >
                    Save private note
                  </Button>
                </div>
              )}

              {confirmClose && (
                <div className="space-y-2 rounded-lg border border-priority-fg/30 bg-priority-bg/40 p-3">
                  <div className="flex items-start gap-2 text-xs text-priority-fg">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>Closing marks this chat complete and sends a closing note to the user.</p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      className="flex-1"
                      disabled={sending}
                      onClick={() => void handleCloseChat()}
                    >
                      Confirm close
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setConfirmClose(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Quick Replies */}
          <div className="mt-6 border-t border-border pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                Quick replies
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAddingQuickReply((v) => !v)}
                aria-label="Add quick reply"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </Button>
            </div>

            {addingQuickReply && (
              <div className="mb-3 space-y-2 rounded-lg border border-border bg-bg p-2.5">
                <Input
                  value={qrTitle}
                  onChange={(e) => setQrTitle(e.target.value)}
                  placeholder="Short title"
                  aria-label="Quick reply title"
                />
                <Textarea
                  rows={2}
                  value={qrBody}
                  onChange={(e) => setQrBody(e.target.value)}
                  placeholder="Canned message text…"
                  aria-label="Quick reply body"
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="flex-1"
                    onClick={() => void handleAddQuickReply()}
                  >
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setAddingQuickReply(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {(quickRepliesQuery.data ?? []).map((qr) => (
                <div
                  key={qr.id}
                  className="group rounded-lg border border-border bg-bg p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => (prev ? `${prev}\n${qr.body}` : qr.body))}
                      className="text-left font-medium text-primary hover:underline"
                    >
                      {qr.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteQuickReply(qr.id)}
                      aria-label={`Remove ${qr.title}`}
                      className="text-muted opacity-70 hover:text-priority-fg hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="mt-1 line-clamp-2 text-muted">{qr.body}</p>
                </div>
              ))}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
