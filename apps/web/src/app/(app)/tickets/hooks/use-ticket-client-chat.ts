'use client';

/**
 * useTicketClientChat: a ticket's client chat (the end user, Fae and the technicians) on the lib's chat engine, the one
 * web chat every app runs. This file is the engine's configuration, and what of the engine it hands the page:
 *
 *   transport  the JetStream live tail of the dialog's `message` subject (it replays a gap and drops a redelivery
 *              itself), and the ai-agent's send / approve / reject commands; with email-to-ticket a send goes by email
 *              while the composer is on it, a refused message is taken back (`sendRefused`), and a stored one is read
 *              back from history, so its bubble becomes the email it is;
 *   history    the dialog's persisted client-chat pages, read with the lib's GraphQL document, and read again when an
 *              email arrives live (`useLiveEmailReread`) or a page was read while a chat message went out or came in;
 *   store      `ticketChatStore`, the client side of the dialog's two sides;
 *   observers  the ticket's own events (reopened, resolved), which read the ticket again;
 *   actions    the engine's, without the thread's ask and suggestion answers while a send would go by email.
 *
 * The engine applies the direct-mode barrier, rejects a pending approval when the technician writes over it in chat,
 * closes the turn on the technician's own direct echo and reads the model badge from the newest answer of the history.
 */

import {
  type ChatTransport,
  createMingoGraphqlHistory,
  type FetchDialogMessagesParams,
  type FetchDialogMessagesResult,
  jetStreamLiveTail,
  type UnifiedChatState,
  useChatEngine,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  type SupportedModelsByProvider,
  getModelLabelByName,
} from '@/app/(app)/settings/ai-settings/hooks/use-supported-models';
import type { AiModel } from '@/app/hooks/use-ai-model';
import { DISPLAY_APPROVAL_TYPES } from '@/lib/chat-approval-tiers';
import { isSendMessageRefusal, sendMessageRefusalToast } from '@/lib/chat-message-limit';
import { featureFlags, waitForFeatureFlags } from '@/lib/feature-flags';
import { useNatsAppConfig } from '@/lib/nats/nats-app-config';
import { useAuthStore } from '@/stores';
import { postMingoGraphql } from '../../mingo/hooks/use-mingo-unified-chat-state';
import { ASSISTANT_CONFIG, CHAT_TYPE, MESSAGE_TYPE, NATS_TOPICS, OWNER_TYPE } from '../constants';
import { isTicketSendRefusal } from '../email/send-ticket-reply';
import { useEmailReplyPublisher } from '../email/use-email-reply-publisher';
import { inboundEmailIdOf, useLiveEmailReread } from '../email/use-live-email-reread';
import type { TicketChatEmail } from '../email/use-ticket-email-side';
import { ticketService } from '../services';
import { ticketChatStore } from '../stores/ticket-chat-store';
import { TICKET_REREAD_MS, useTicketRefresh } from './use-ticket-refresh';

/**
 * The files the end user sent from Fae, drawn under their messages: asked for page by page while
 * `mingo-chat-attachments` is on (the flag the backend's chat files ship behind), since a backend without the field
 * refuses the whole query.
 */
const attachments = () => featureFlags.mingoChatAttachments.enabled();

const readClientChatHistory = createMingoGraphqlHistory(postMingoGraphql, { chatType: CHAT_TYPE.CLIENT, attachments });
const readClientChatHistoryWithEmail = createMingoGraphqlHistory(postMingoGraphql, {
  chatType: CHAT_TYPE.CLIENT,
  email: true,
  attachments,
});

/**
 * One page of the client chat's persisted messages, oldest first. A page waits for the flags (a few seconds at most,
 * `waitForFeatureFlags`): read before them, it would leave out the messages' files (and a message of files alone) for
 * good.
 */
async function fetchClientChatHistory(...args: Parameters<typeof readClientChatHistory>) {
  await waitForFeatureFlags();
  return readClientChatHistory(...args);
}

/** The same, with emails read as emails (email-to-ticket): their sender and envelope. */
async function fetchClientChatHistoryWithEmail(...args: Parameters<typeof readClientChatHistoryWithEmail>) {
  await waitForFeatureFlags();
  return readClientChatHistoryWithEmail(...args);
}

/** The technician's own direct message comes back as theirs: an ADMIN row that names them, or no one. */
const ownUserId = () => useAuthStore.getState().user?.id;

interface UseTicketClientChatOptions {
  /** The ticket's dialog, or null while it has none. */
  dialogId: string | null;
  /** The ticket is in direct mode as far as this page knows (a technician took it over). */
  isDirectMode: boolean;
  /** The assistant's name, as the end user's Fae client shows it. */
  assistantName: string;
  /** The model the NEXT reply would use: the customer's effective AI configuration. */
  baselineModel: AiModel | null;
  modelsByProvider: SupportedModelsByProvider | undefined;
  /** The ticket changed: an approval answered here, or an event of the ticket's own (reopened, resolved). */
  onTicketChanged: () => void;
  /**
   * Email-to-ticket (the `email-to-ticket` flag): emails draw as emails, and a message the composer sends by email goes
   * out as a reply by email (`sendTicketReply`) instead of a chat message.
   */
  email: TicketChatEmail;
}

export function useTicketClientChat({
  dialogId,
  isDirectMode,
  assistantName,
  baselineModel,
  modelsByProvider,
  onTicketChanged,
  email,
}: UseTicketClientChatOptions): UnifiedChatState {
  const { toast } = useToast();
  const { getWsUrl, onBeforeReconnect } = useNatsAppConfig();
  const publisher = useEmailReplyPublisher();
  // Read at send time, so the transport (and the live tail under it) is not rebuilt when the composer's channel moves.
  const emailSend = useRef({ email, publisher });
  // The engine's history reread, set once the engine below exists; a send or a ticket event only runs after that.
  const reloadThread = useRef<(() => void) | undefined>(undefined);
  const refreshTicket = useTicketRefresh({ dialogId, isDirectMode, onTicketChanged, reloadThread });
  const liveEmail = useLiveEmailReread({
    enabled: email.enabled,
    dialogId,
    read: fetchClientChatHistoryWithEmail,
    reloadThread,
    onEmailArrived: () => refreshTicket({ rereadThread: false }),
  });
  useEffect(() => {
    emailSend.current = { email, publisher };
  });

  const readPage = email.enabled ? liveEmail.fetchDialogMessages : fetchClientChatHistory;
  // The reads of the thread's first page: how many are running, how many have started, and when the live tail last drew
  // a chat message. Such a page replaces the thread, so one read while a chat message goes out or comes in can take its
  // bubble away, and the live tail does not deliver it again.
  const firstPageReads = useRef({ running: 0, started: 0, lastDirectAt: 0 });
  useEffect(() => {
    firstPageReads.current.lastDirectAt = 0;
  }, [dialogId]);
  // The engine reads the history by the function's identity.
  const fetchDialogMessages = useCallback(
    (params: FetchDialogMessagesParams): Promise<FetchDialogMessagesResult> => {
      if (params.cursor !== undefined) return readPage(params);
      const reads = firstPageReads.current;
      reads.running += 1;
      reads.started += 1;
      // The chunk goes out before its message is stored, and a replica may be behind: this page may lack it too.
      if (Date.now() - reads.lastDirectAt < TICKET_REREAD_MS) refreshTicket({ rereadThread: true });
      return readPage(params).finally(() => {
        reads.running -= 1;
      });
    },
    [readPage, refreshTicket],
  );

  const { transformChunk: transformEmailChunk } = liveEmail;
  const transformChunk = useCallback(
    (raw: unknown): unknown => {
      const isDirect = (raw as { type?: unknown } | null)?.type === MESSAGE_TYPE.DIRECT_MESSAGE;
      // An arriving email asks for its own reread, which waits for it (`useLiveEmailReread`).
      if (isDirect && !(email.enabled && inboundEmailIdOf(raw))) {
        firstPageReads.current.lastDirectAt = Date.now();
        if (firstPageReads.current.running > 0) refreshTicket({ rereadThread: true });
      }
      return transformEmailChunk(raw);
    },
    [email.enabled, refreshTicket, transformEmailChunk],
  );

  const transport = useMemo<ChatTransport>(
    () => ({
      replays: true,
      useLiveTail: jetStreamLiveTail({ getNatsWsUrl: getWsUrl, topic: NATS_TOPICS.MESSAGE, onBeforeReconnect }),
      publish: async (text, options) => {
        const { email: side, publisher: replies } = emailSend.current;
        const route = side.replyRoute;
        if (route) {
          const sent = await replies.publishEmail(side.ticketId, route, text.trim());
          // The engine drew the send as a chat bubble: text alone. The stored reply is an email, its envelope and
          // delivery state only in history, and no chunk of the live tail replaces the bubble with it. Read the thread
          // again, so it shows the email at once instead of after a reload of the page.
          reloadThread.current?.();
          return sent;
        }
        if (!options.dialogId) return false;
        const { running, started } = firstPageReads.current;
        try {
          await ticketService.sendMessage(options.dialogId, text.trim(), CHAT_TYPE.CLIENT);
        } catch (error) {
          // The ai-agent refused the message's input (over the limit): nothing was stored. The engine takes the bubble
          // back (`sendRefused`) and the composer gets the draft back; the toast says why, never the raw path.
          if (isSendMessageRefusal(error)) toast(sendMessageRefusalToast(error));
          throw side.enabled ? replies.chatSendFailure(side.ticketId, error) : error;
        }
        // The page read meanwhile may lack the message: the thread is read once more, after the refresh's pause.
        if (running > 0 || firstPageReads.current.started !== started) refreshTicket({ rereadThread: true });
        return true;
      },
      approve: async requestId => {
        await ticketService.resolveApprovalRequest(requestId, true);
        onTicketChanged();
      },
      reject: async requestId => {
        await ticketService.resolveApprovalRequest(requestId, false);
        onTicketChanged();
      },
    }),
    [getWsUrl, onBeforeReconnect, onTicketChanged, refreshTicket, toast],
  );

  const historyModelLabel = useCallback(
    (_provider: string, model: string) => getModelLabelByName(modelsByProvider, model),
    [modelsByProvider],
  );

  const chat = useChatEngine(
    {
      transport,
      history: { fetchDialogMessages },
      store: ticketChatStore,
      side: 'client',
      dialogId,
      chatTypeFilter: CHAT_TYPE.CLIENT,
      assistantName,
      assistantType: ASSISTANT_CONFIG.FAE.type,
      displayApprovalTypes: DISPLAY_APPROVAL_TYPES,
      directMode: isDirectMode,
      transformChunk,
      observers: { onTicketEvent: () => refreshTicket({ rereadThread: true }) },
      directMessages: { ownDirectOwnerType: OWNER_TYPE.ADMIN, ownUserId },
      // The backend rejects a pending approval under a chat message, and leaves it pending under a reply by email.
      sendSupersedesPending: !email.replyRoute,
      // A message the server refused (by email, by chat that cannot reach the requester, or its input over the limit)
      // stored nothing: its bubble is taken back (the toast says why).
      sendRefused: isTicketSendRefusal,
      historyModelLabel,
      modelProvider: baselineModel?.provider ?? null,
      modelLabel: baselineModel?.displayName ?? null,
      onActionError: (action, error) =>
        toast({
          title: action === 'approve' ? 'Approval Failed' : 'Rejection Failed',
          description: error instanceof Error ? error.message : 'Unable to resolve request',
          variant: 'destructive',
          duration: 5000,
        }),
      debug: () => featureFlags.debugNatsChunks.enabled(),
    },
    { active: !!dialogId },
  );
  useEffect(() => {
    reloadThread.current = chat.reloadHistory;
  });
  // An ask card's answer and a suggestion's prompt are sends of the engine too, so on email they would reach the
  // requester as a reply by email. The lib has no read-only form for them: without its action an ask card is locked
  // under its "already answered" hint, and a suggestion chip is still drawn but does nothing.
  if (!email.replyRoute) return chat;
  return { ...chat, actions: { ...chat.actions, selectAsk: undefined, pickSuggestion: undefined } };
}
