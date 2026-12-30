'use client';

/**
 * A remote session's chat between the technician and the end user, on the lib's chat engine, the one web chat every
 * app runs. The session dialog is a DIRECT-mode client chat the backend provisions with the session, so this file is
 * the engine's configuration and the panel's view of its thread:
 *
 *   transport  the JetStream live tail of the dialog's `message` subject (it replays a gap and drops a redelivery
 *              itself), and the send of a client-chat message;
 *   history    the dialog's persisted client-chat pages, read with the lib's GraphQL document.
 *
 * The technician's own line shows as soon as it is sent (the engine's optimistic row), and its ADMIN-owned echo closes
 * the turn instead of drawing a second row. The panel draws people's lines only: system notices and assistant turns
 * are left out.
 */

import { type ChatMessage, textOfParts } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  type ChatTransport,
  createMingoGraphqlHistory,
  jetStreamLiveTail,
  useChatEngine,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { postMingoGraphql } from '@/app/(app)/mingo/hooks/use-mingo-unified-chat-state';
import { CHAT_TYPE, NATS_TOPICS, OWNER_TYPE } from '@/app/(app)/tickets/constants';
import { ticketService } from '@/app/(app)/tickets/services';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { isSendMessageRefusal, SEND_UNKNOWN_OUTCOME_TOAST, sendMessageRefusalToast } from '@/lib/chat-message-limit';
import { getFullImageUrl } from '@/lib/image-url';
import { useNatsAppConfig } from '@/lib/nats/nats-app-config';
import { sessionPollsAllowed } from '@/lib/session-poll';
import { signedInName } from '@/lib/signed-in-person';
import { useRemoteAccessSession } from '../components/remote-access/remote-access-session-context';
import {
  REMOTE_SESSION_END_USER_NAME,
  type RemoteSessionChatMessage,
  type RemoteSessionChatTechnician,
} from '../types/remote-session-chat';

/** One page of the session dialog's persisted client-chat messages, oldest first. */
const fetchSessionChatHistory = createMingoGraphqlHistory(postMingoGraphql, { chatType: CHAT_TYPE.CLIENT });

/** The technician's own direct message comes back as theirs: an ADMIN row that names them, or no one. */
const ownUserId = () => useAuthStore.getState().user?.id;

/** How often the history page is read while the live feed is not up. */
export const HISTORY_FALLBACK_MS = 10_000;

/**
 * The chat dialog of the current remote session: the id the session record carries, null until the record is known
 * and when the backend provisioned no chat.
 */
export function useRemoteSessionDialogId(): string | null {
  return useRemoteAccessSession().session?.dialogId ?? null;
}

/** The signed-in technician as the chat shows them on their own rows. */
export function useRemoteSessionChatTechnician(): RemoteSessionChatTechnician {
  const user = useAuthStore(s => s.user);
  return useMemo(
    () => ({
      name: signedInName(user) || user?.email || 'Technician',
      avatarUrl: getFullImageUrl(user?.image?.imageUrl, user?.image?.hash),
    }),
    [user],
  );
}

/**
 * A message of the engine's thread as the panel's line, or null for what is not a person's line (a system notice, an
 * assistant turn, a hidden send). A row the engine wrote for the viewer's own send names no author: the technician's.
 */
export function sessionChatLineOf(
  message: ChatMessage,
  technician: RemoteSessionChatTechnician,
): RemoteSessionChatMessage | null {
  if (message.role !== 'user' || message.metadata?.hidden) return null;
  const body = textOfParts(message.parts);
  if (!body) return null;
  const author = message.metadata?.author;
  const fromEndUser = author?.authorType === 'user';
  return {
    id: message.id,
    author: fromEndUser ? 'user' : 'technician',
    authorName: fromEndUser ? REMOTE_SESSION_END_USER_NAME : author?.name || technician.name,
    sentAt: message.metadata?.createdAt ?? new Date().toISOString(),
    body,
  };
}

/** The technician's own row whose send failed: the turn after it is the engine's error. */
function isFailedSend(message: ChatMessage, next: ChatMessage | undefined): boolean {
  return (
    message.role === 'user' &&
    message.metadata?.author?.authorType !== 'user' &&
    next?.role === 'assistant' &&
    next.parts.some(part => part.type === 'data-error')
  );
}

export interface RemoteSessionChatState {
  messages: RemoteSessionChatMessage[];
  isLoading: boolean;
  sending: boolean;
  technician: RemoteSessionChatTechnician;
  /** Resolves `false` when nothing was sent (blank text, no dialog, failure). */
  send: (body: string) => Promise<boolean>;
  /** The end user wrote while the panel was closed: the Open Chat marker. */
  hasUnread: boolean;
  /** The technician has seen the chat (the panel opened or closed). */
  markRead: () => void;
}

/** How many end-user lines the technician has seen in the dialog: the history it opened with, and what came in since. */
/**
 * How far into the dialog the technician has seen the end user's lines: the latest stream position and time among them.
 * A position, not a count: a history re-read keeps only the latest page, so a count of lines can shrink under it and
 * hide what came after.
 */
interface SeenLines {
  dialogId: string | null;
  seq: number;
  at: number;
  /** The first page is in: until then nothing is counted as seen or unseen. */
  ready: boolean;
}

/** Where a line sits in the dialog: its stream position, and its time for a line that has none. */
interface LineMark {
  seq: number | undefined;
  at: number;
}

const NOTHING_SEEN = { seq: Number.NEGATIVE_INFINITY, at: Number.NEGATIVE_INFINITY };

function markOf(message: ChatMessage): LineMark {
  const at = Date.parse(message.metadata?.createdAt ?? '');
  return { seq: message.metadata?.streamSeq, at: Number.isNaN(at) ? Number.NEGATIVE_INFINITY : at };
}

/** The latest position and time among these lines (and what was seen before). */
function latestOf(marks: readonly LineMark[], from = NOTHING_SEEN): { seq: number; at: number } {
  let { seq, at } = from;
  for (const mark of marks) {
    if (mark.seq !== undefined && mark.seq > seq) seq = mark.seq;
    if (mark.at > at) at = mark.at;
  }
  return { seq, at };
}

const isUnseen = (mark: LineMark, seen: { seq: number; at: number }) =>
  mark.seq !== undefined ? mark.seq > seen.seq : mark.at > seen.at;

/**
 * The session dialog's chat: the engine's thread as the panel's lines, and the Open Chat marker. The tail runs whether
 * the panel is open or not, so an end-user line that arrives while `panelOpen` is false raises `hasUnread`; the history
 * the page opens with is old news and never does, nor do the technician's own lines.
 *
 * `host` is the technician who runs the session, when that is not the one signed in (a colleague watching it): a live
 * line of theirs that carries no name is theirs, not the watcher's. Without it, the signed-in technician.
 */
export function useRemoteSessionChat(
  dialogId: string | null,
  panelOpen = false,
  host?: RemoteSessionChatTechnician,
): RemoteSessionChatState {
  const signedIn = useRemoteSessionChatTechnician();
  const technician = host ?? signedIn;
  const { getWsUrl, onBeforeReconnect } = useNatsAppConfig();
  // The dialog the live feed is subscribed to, as its tail reports it: until then the history is polled (below).
  const [subscribedFor, setSubscribedFor] = useState<string | null>(null);

  const transport = useMemo<ChatTransport>(() => {
    const tail = jetStreamLiveTail({ getNatsWsUrl: getWsUrl, topic: NATS_TOPICS.MESSAGE, onBeforeReconnect });
    return {
      replays: true,
      useLiveTail: function useSessionLiveTail(options) {
        tail({
          ...options,
          onSubscribed: () => {
            setSubscribedFor(options.dialogId);
            options.onSubscribed?.();
          },
        });
      },
      publish: async (text, options) => {
        if (!options.dialogId) return false;
        await ticketService.sendMessage(options.dialogId, text, CHAT_TYPE.CLIENT);
        return true;
      },
    };
  }, [getWsUrl, onBeforeReconnect]);

  const chat = useChatEngine(
    {
      transport,
      history: { fetchDialogMessages: fetchSessionChatHistory },
      dialogId,
      chatTypeFilter: CHAT_TYPE.CLIENT,
      directMode: true,
      // A technician's line that names nobody is the session host's (`technician`): the one who runs it.
      directMessages: { ownDirectOwnerType: OWNER_TYPE.ADMIN, ownUserId, otherDisplayName: technician.name },
    },
    { active: dialogId !== null },
  );

  // A send that failed is no line: the engine leaves the technician's row with an error turn after it, which this chat
  // does not draw, and the draft goes back to the composer (`send` says why). Drawn, it read as delivered, and a retry
  // drew it twice.
  const { messages, endUserMarks } = useMemo(() => {
    const lines: RemoteSessionChatMessage[] = [];
    const marks: LineMark[] = [];
    chat.messages.forEach((message, index, all) => {
      if (isFailedSend(message, all[index + 1])) return;
      const line = sessionChatLineOf(message, technician);
      if (!line) return;
      lines.push(line);
      if (line.author === 'user') marks.push(markOf(message));
    });
    return { messages: lines, endUserMarks: marks };
  }, [chat.messages, technician]);
  const historyRead = dialogId !== null && !chat.isMessagesLoading;

  // What has been seen follows the thread during render (React's state from the previous render): the first page when
  // it arrives, and every line while the panel is open.
  const [seen, setSeen] = useState<SeenLines>({ dialogId: null, ...NOTHING_SEEN, ready: false });
  let next: SeenLines = seen.dialogId === dialogId ? seen : { dialogId, ...NOTHING_SEEN, ready: false };
  const unseen = next.ready && endUserMarks.some(mark => isUnseen(mark, next));
  if (historyRead && !next.ready) next = { ...next, ...latestOf(endUserMarks), ready: true };
  else if (panelOpen && unseen) next = { ...next, ...latestOf(endUserMarks, next) };
  if (next !== seen) setSeen(next);

  const markRead = useCallback(() => {
    setSeen(prev =>
      prev.ready && endUserMarks.some(mark => isUnseen(mark, prev))
        ? { ...prev, ...latestOf(endUserMarks, prev) }
        : prev,
    );
  }, [endUserMarks]);

  // Until the feed is subscribed to the dialog (a network that blocks the WebSocket, a socket still connecting), the
  // history is read again every 10 s, so the chat still moves. It stops once the feed is in; a gap after that is the
  // tail's to close (it resyncs the history when it comes back). A paused session sends nothing.
  const feedDown = historyRead && subscribedFor !== dialogId;
  const { reloadHistory } = chat;
  useEffect(() => {
    if (!feedDown || !reloadHistory) return undefined;
    const timer = setInterval(() => {
      if (sessionPollsAllowed()) reloadHistory();
    }, HISTORY_FALLBACK_MS);
    return () => clearInterval(timer);
  }, [feedDown, reloadHistory]);

  const [sending, setSending] = useState(false);
  const { sendMessage } = chat;
  const { toast } = useToast();
  const send = useCallback(
    async (body: string) => {
      const text = body.trim();
      if (!dialogId || !text) return false;
      setSending(true);
      // Why the send failed, when the engine says (`onSendFailed`): the draft comes back to the composer, and the
      // technician is told why. A refusal (over the limit) stored nothing; a send with no answer may have been stored.
      // Set in the engine's callback: typed by assertion, so the check after the await is not narrowed to `null`.
      let failure = null as { error: unknown } | null;
      try {
        const sent = await sendMessage(text, {
          onSendFailed: error => {
            failure = { error };
          },
        });
        if (failure) {
          const { error } = failure;
          toast(isSendMessageRefusal(error) ? sendMessageRefusalToast(error) : SEND_UNKNOWN_OUTCOME_TOAST);
        }
        return sent !== false;
      } finally {
        setSending(false);
      }
    },
    [dialogId, sendMessage, toast],
  );

  return {
    messages,
    isLoading: dialogId !== null && chat.isMessagesLoading,
    sending,
    technician,
    send,
    hasUnread: next.ready && endUserMarks.some(mark => isUnseen(mark, next)),
    markRead,
  };
}
