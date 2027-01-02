/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
'use client';

/**
 * useMingoUnifiedChatState: Mingo on the lib's chat engine (`useChatEngine`), the one web chat every app runs. This
 * file is the engine's configuration for OpenFrame's operator chat and nothing else:
 *
 *   transport  the JetStream live tail of the dialog's `admin-message` subject (it replays a gap and drops a redelivery
 *              itself), and the ai-agent's send / stop / approve / reject commands;
 *   history    the dialog list, the open dialog's record and its pages, read and kept with the lib's GraphQL documents
 *              (`createMingoGraphqlDialogs`, `createMingoGraphqlHistory`);
 *   store      `mingoThreadStore`, module-level, so a chat reopened mid-turn shows the turn.
 *
 * What stays the app's: the page context folded into every send (`snapshotSendContext`) and its analytics, the row
 * status at the end of each list row (`dialogStatusOf`), the link a dialog is copied as, Compact (the compaction
 * watchers report it), and the toasts of the dialog commands. Display, the faces of history rows, the list's refresh,
 * the record's re-read and the busy composer's release are the engine's (its config below).
 *
 * Call it in ONE place: `MingoChatProvider` runs it once per session through its runner; surfaces read the result
 * through `useMingoChatSurface()`, and the dock hands the engine to its panel (`ChatEngineProvider`). A second call is a
 * second dialog list and a second live tail.
 */

import {
  isOpenFrameSendRefusal,
  type MingoChatType,
  OPENFRAME_RECORD_KIND,
  type PlaybookRequest,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import {
  type ChatContextItem,
  type ChatEngineRefresh,
  type ChatHistoryBackend,
  type ChatTransport,
  createMingoGraphqlDialogs,
  type DialogItem,
  jetStreamLiveTail,
  type MingoDialogStatus,
  MingoGraphqlError,
  type MingoGraphqlPost,
  type UnifiedChatState,
  type UnifiedSendMessageOptions,
  useChatEngine,
  useSlashCommandRegistry,
} from '@flamingo-stack/openframe-frontend-core/components/chat';
import { useChatRuntime } from '@flamingo-stack/openframe-frontend-core/contexts';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo, useState } from 'react';
import { windowsMdmProfilesEnabled } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { useApprovalFailureToast } from '@/app/components/approvals/use-approval-failure-toast';
import { useMingoSheetStore } from '@/app/components/mingo-shell/mingo-sheet-store';
import { graphqlErrorCode } from '@/app/components/shared/stale-cursor-boundary';
import { useAiModelStatus } from '@/app/hooks/use-ai-model';
import { auditLogEnabled } from '@/app/hooks/use-audit-log-gate';
import { useCopyAppLink } from '@/app/hooks/use-copy-app-link';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { isMobileViewportNow } from '@/app/hooks/use-is-mobile-viewport';
import { useAdminRoleGate } from '@/app/hooks/use-permission-gate';
import { EVENT_SUBTYPE, trackDashboardActivity } from '@/lib/analytics';
import { apiClient } from '@/lib/api-client';
import { DISPLAY_APPROVAL_TYPES } from '@/lib/chat-approval-tiers';
import { featureFlags, waitForFeatureFlags } from '@/lib/feature-flags';
import { getFullImageUrl } from '@/lib/image-url';
import { useNatsAppConfig } from '@/lib/nats/nats-app-config';
import { getQueryClient } from '@/lib/query-client';
import { mingoDialogLink } from '@/lib/routes';
import { sessionPollsAllowed } from '@/lib/session-poll';
import { incidentDialogTarget, linkedInsightId } from '../../incidents/utils/fix-with-mingo-draft';
import { CHAT_TYPE, type DialogIntent, NATS_TOPICS } from '../../tickets/constants';
import { ticketService } from '../../tickets/services';
import type { MessageListRef, MessagePageRef, SendMessageContext } from '../../tickets/services/ticket-service.types';
import type { GraphQlResponse } from '../../tickets/utils/graphql';
import {
  CONTEXT_ITEMS_MAX,
  type ContextKindFlags,
  isContextKindAvailable,
  RECENT_VIEWS_MAX,
} from '../context/context-types';
import { messagePageContext } from '../context/page-context';
import { noteMingoMemoryChanged } from '../memory/api/memory-live';
import { withMingoAppliedRules } from '../memory/chat/use-mingo-applied-rules-live-tail';
import { adoptDraftModel, clearDraftModelIfCurrent, useMingoModelDraftStore } from '../models/mingo-model-draft-store';
import { MINGO_MODEL_FLAG } from '../models/mingo-model-flag';
import { type MingoModelSelection, useMingoModelSelection } from '../models/use-mingo-model-selection';
import { noteApprovalOutcome } from '../stores/mingo-approval-refusal-store';
import { useMingoCompactionStore } from '../stores/mingo-compaction-store';
import { useMingoContextStore } from '../stores/mingo-context-store';
import { noteMingoToolExecuted } from '../stores/mingo-created-entities-store';
import {
  type MingoDialogRow,
  nextMingoRowsTick,
  noteMingoDialogMissing,
  noteMingoDialogResponse,
  useMingoDialogRowsStore,
} from '../stores/mingo-dialog-rows-store';
import { mingoThreadStore } from '../stores/mingo-thread-store';
import { useMingoUsageStore } from '../stores/mingo-usage-store';
import { isRefusedQuery } from '../utils/refused-query';
import { retryingRead } from '../utils/retrying-read';
import { mingoSendFailureText } from '../utils/send-failure-text';
import { createMingoHistoryReader } from './mingo-history-reader';
import { buildUsagePanel } from './mingo-usage-panel-data';
import { useMingoDialogAutoRead } from './use-mingo-dialog-read';
import { useMingoDialogRowStatus } from './use-mingo-dialog-row-status';

const ADMIN_CHAT_TYPE: MingoChatType = 'ADMIN_AI_CHAT';

const WELCOME_TEXT = "Hi! I'm Mingo AI, ready to help with your technical tasks. What can I do for you?";

/**
 * The statuses the chat list shows. Sent explicitly because the backend returns ARCHIVED dialogs too when no statuses
 * are passed: the archive is its own page.
 */
export const ACTIVE_DIALOG_STATUSES = ['ACTIVE', 'ACTION_REQUIRED', 'ON_HOLD', 'RESOLVED'] as const;

/** Dialogs one page of the Mingo list holds: the conversation lists draw this many rows while it loads. */
export const MINGO_DIALOGS_PAGE_SIZE = 20;

/**
 * What the engine asks again: generated titles, row statuses and dialogs started elsewhere arrive with no event, and a
 * turn's end can be lost with the tail that carried it. Sooner while a fresh dialog waits for its generated title,
 * while the composer is locked, and while another chat of the viewer's is being answered (`expecting`): only the next
 * read shows that it ended and left a reply to read. A signed-out or hidden session asks nothing.
 */
const MINGO_REFRESH: ChatEngineRefresh = {
  intervalMs: 60_000,
  awaitingTitleMs: 10_000,
  expectingMs: 10_000,
  busyMs: 15_000,
  allowed: sessionPollsAllowed,
};

/**
 * One of the viewer's own chats is being answered. Another admin's chat leaves this viewer nothing to read, so it is
 * not worth the faster list.
 */
export function awaitsOwnReply(rows: ReadonlyMap<string, MingoDialogRow>, currentUserId: string | undefined): boolean {
  if (!currentUserId) return false;
  for (const row of rows.values()) {
    if (row.streaming && row.ownerUserId === currentUserId) return true;
  }
  return false;
}

/** A history row's author face, stored relative, as a full address. */
const avatarUrlOf = (stored: string) => getFullImageUrl(stored);

/**
 * One request to the ai-agent's `/chat/graphql`, as the lib's GraphQL readers post it. Every dialog node the answer
 * carries is noted for the list's rows (`noteMingoDialogResponse`), with the moment it was asked: an answer asked before
 * the viewer marked a chat read must not bring its unread replies back.
 *
 * An answer with data beside a failed sub-resolver is still the answer: only a field the server could not resolve at
 * all (null, with errors) rejects. Otherwise a flaky sub-resolver would read as "this dialog does not exist".
 *
 * A rejection is a `MingoGraphqlError` that says whether the server refused to run the query at all (`isRefusedQuery`):
 * the lib then stops asking for what this backend does not have, and treats anything else as temporary.
 */
export const postMingoGraphql: MingoGraphqlPost = async <T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> => {
  const askedAt = nextMingoRowsTick();
  const response = await apiClient.post<GraphQlResponse<Record<string, unknown>>>('/chat/graphql', {
    query,
    variables,
  });
  const refused = isRefusedQuery(response.data);
  // The first error's code rides on the rejection (`INVALID_CURSOR`: a paged list drops a cursor the server refused).
  const code = graphqlErrorCode(response.data?.errors?.[0]);
  if (!response.ok) {
    const validationMessage = refused ? response.data?.errors?.[0]?.message : undefined;
    const message = validationMessage || response.error || `Request failed with status ${response.status}`;
    throw Object.assign(new MingoGraphqlError(message, { refused }), { code });
  }
  const { data, errors } = response.data ?? {};
  const unresolved = !data || Object.values(data).some(value => value == null);
  if (errors?.length && unresolved) {
    throw Object.assign(new MingoGraphqlError(errors[0].message || 'GraphQL error occurred', { refused }), { code });
  }
  if (!data) throw new Error('No data received from server');
  noteMingoDialogResponse(data, askedAt);
  return data as T;
};

/** Mingo's dialog list and its dialogs, read and kept with the lib's documents. */
export const mingoDialogs = createMingoGraphqlDialogs(postMingoGraphql, {
  agentTypes: ['ADMIN'],
  statuses: ACTIVE_DIALOG_STATUSES,
  chatType: ADMIN_CHAT_TYPE,
  pendingApproval: true,
  unread: true,
  imageUrlOf: image => getFullImageUrl(image.imageUrl, image.hash) ?? null,
  // The Usage panel's breakdown and compaction zone; a backend without the fields still opens the dialog.
  tokenUsageSplit: true,
  // The files the whole chat holds (the composer's chat limit, however little of the thread is loaded), asked for while
  // `mingo-chat-attachments` is on: a backend without the field refuses the whole record.
  attachments: () => featureFlags.mingoChatAttachments.enabled(),
});

/**
 * A page of the chat list. A read that names no scope asks for the person's own chats: the engine names none for a role
 * without the My / All Chats switch, and the backend's own default adds the incident chats colleagues started.
 */
const fetchMingoDialogs: typeof mingoDialogs.fetchDialogs = params =>
  mingoDialogs.fetchDialogs({ scope: 'my', ...params });

const readMingoHistory = createMingoHistoryReader(postMingoGraphql, ADMIN_CHAT_TYPE);

/**
 * The open dialog's history, a page at a time; a failed read tries again (`retryingRead`). A page waits for the flags (a
 * few seconds at most, `waitForFeatureFlags`): read before them, it would leave out the messages' files (and a message
 * of files alone) for good.
 */
const fetchMingoHistory = retryingRead(async (...args: Parameters<typeof readMingoHistory>) => {
  await waitForFeatureFlags();
  return readMingoHistory(...args);
});

/**
 * The open dialog's record; a dialog that does not resolve is noted, so the app can tell "gone" from "failed". It waits
 * for the flags like a history page, or a cold start reads it without the chat's file count until the next re-read.
 */
const fetchMingoDialog = retryingRead(async (dialogId: string) => {
  await waitForFeatureFlags();
  const record = await mingoDialogs.fetchDialog(dialogId);
  if (!record) noteMingoDialogMissing(dialogId);
  return record;
});

/** What a Mingo message carries besides its text. */
export interface MingoSendContext {
  contextItems?: ChatContextItem[];
  openView?: { type: string; id: string } | null;
  recentViews?: Array<{ type: string; id: string }>;
  currentPage?: MessagePageRef;
  currentList?: MessageListRef;
}

/**
 * What a Mingo message carries besides its text, as it stands when it is sent: the page and its record
 * (`messagePageContext`: under the sheet, the page beneath it and its open view; on the chat page, the page it was
 * opened from and that page's record, for the chat it was opened with), the recent views from the navigation store,
 * and the picker's selection from the lib's send options. Read imperatively (`getState`) so a send does not re-create
 * on every navigation. `dialogId` is the chat the message goes to.
 */
export function snapshotSendContext(
  options?: UnifiedSendMessageOptions,
  dialogId: string | null = null,
): MingoSendContext {
  const { openView, recentViews } = useMingoContextStore.getState();
  const { lastPage, newChatPage, openerDialogId } = useMingoSheetStore.getState();
  const flags: ContextKindFlags = { windowsMdmProfiles: windowsMdmProfilesEnabled(), auditLog: auditLogEnabled() };
  const isContextAvailable = ({ type }: { type: string }) => isContextKindAvailable(type, flags);
  const { view, currentPage, currentList } = messagePageContext({
    location: window.location,
    lastPage,
    // On a phone the home and a chat started there are about the page the new chat was started over.
    phone: isMobileViewportNow() ? { newChatPage } : undefined,
    openView,
    recentViews,
    dialogId,
    openerDialogId,
    ...flags,
  });
  const isView = (ref: { type: string; id: string }) => view !== null && ref.type === view.type && ref.id === view.id;
  return {
    currentPage,
    ...(currentList ? { currentList } : {}),
    // Hard-capped at the backend's limits (10 context items, 5 recent views): a selection that slipped past the
    // picker's `atLimit` (the @-mention path), or a corrupted persisted store, must not 400 the whole message.
    contextItems: options?.contextItems?.filter(isContextAvailable).slice(0, CONTEXT_ITEMS_MAX),
    openView: view ? { type: view.type, id: view.id } : undefined,
    // The record sent as the current view is not a recent one as well (the chat page's opener comes from here).
    recentViews: recentViews
      .filter(r => isContextAvailable(r) && !isView(r))
      .slice(0, RECENT_VIEWS_MAX)
      .map(r => ({ type: r.type, id: r.id })),
  };
}

/** A chat whose first message references an incident is listed under it: the attached incident, else its record link. */
function insightIdOf(options: UnifiedSendMessageOptions | undefined, firstMessage: string | undefined) {
  return (
    options?.contextItems?.find(item => item.type === OPENFRAME_RECORD_KIND.INSIGHT)?.id ??
    (firstMessage ? linkedInsightId(firstMessage) : undefined)
  );
}

export interface MingoUnifiedChat {
  /** The engine's state, as `useChatEngine` returned it. */
  state: UnifiedChatState;
  /** The status at the end of a list row: working, waiting for approval, a reply nobody has read, or none. */
  dialogStatusOf: (dialog: DialogItem) => MingoDialogStatus | undefined;
  /** The open dialog's record answered that it does not exist for this viewer (deleted, someone else's, mistyped). */
  dialogNotFound: boolean;
  /** When the open dialog was created (its record), or null until read. */
  dialogCreatedAt: string | null;
  /** The chat's model and the ⋯ menu entry that changes it (behind `ai-mingo-chat-model-selection`). */
  modelSelection?: MingoModelSelection;
}

/**
 * What the send says about the playbook it starts, in the server's shape. A form's answers always go: only a server that
 * takes them asks with a form, and without them it asks the same again. A chip's answers come from the hub, not from a
 * form (`start: 'chip'`), so an older server never asked for them; they, and the rest, wait for `mingo-playbooks`.
 * A form's `start` is the one its server part names, and the server is never told a chip started a run (the request
 * carries no `start`), so a form it asks never says `chip`.
 */
export function playbookInputOf(playbook: PlaybookRequest | undefined): SendMessageContext['playbook'] {
  if (!playbook) return undefined;
  const inputs = Object.entries(playbook.inputs ?? {}).map(([name, value]) => ({ name, value }));
  const answersAForm = inputs.length > 0 && playbook.start !== 'chip';
  if (!answersAForm && !featureFlags.mingoPlaybooks.enabled()) return undefined;
  return { ref: playbook.ref, ...(inputs.length > 0 ? { inputs } : {}) };
}

export async function publishMingoMessage(
  dialogId: string,
  text: string,
  { contextItems, openView, recentViews, currentPage, currentList }: MingoSendContext,
  payload?: Pick<SendMessageContext, 'attachmentIds' | 'windowsMdmProfileXml' | 'playbook'>,
): Promise<void> {
  await ticketService.sendMessage(dialogId, text.trim(), CHAT_TYPE.ADMIN, {
    contextItems: contextItems?.map(item => ({ type: item.type, id: item.id })),
    currentView: openView ?? undefined,
    recentViews,
    currentPage,
    currentList,
    ...payload,
  });
  trackDashboardActivity(EVENT_SUBTYPE.SEND_MINGO_MESSAGE);
}

/** The ai-agent's commands, for the dialog the engine names. */
function useMingoTransport(): ChatTransport {
  const { getWsUrl, onBeforeReconnect } = useNatsAppConfig();
  return useMemo<ChatTransport>(
    () => ({
      replays: true,
      useLiveTail: withMingoAppliedRules(
        jetStreamLiveTail({
          getNatsWsUrl: getWsUrl,
          topic: NATS_TOPICS.ADMIN_MESSAGE,
          onBeforeReconnect,
        }),
      ),
      publish: async (text, options) => {
        if (!options.dialogId) return false;
        await publishMingoMessage(options.dialogId, text, snapshotSendContext(options, options.dialogId), {
          attachmentIds: options.openframeAttachments?.map(file => file.id),
          playbook: playbookInputOf(options.playbook),
        });
        return true;
      },
      stop: dialogId => ticketService.stopDialogGeneration(dialogId, CHAT_TYPE.ADMIN),
      approve: async (requestId, options) => {
        // A standing approval and the edited inputs (Mingo Memory's forget / remember) ride along when chosen.
        // A refusal is kept by request for the card that edits it (Memory's editors say it under the fields), then
        // thrown on: the engine puts the card back to waiting and `onActionError` toasts it.
        noteApprovalOutcome(requestId);
        try {
          await ticketService.resolveApprovalRequest(requestId, true, options);
        } catch (error) {
          noteApprovalOutcome(requestId, error);
          throw error;
        }
        trackDashboardActivity(EVENT_SUBTYPE.APPROVE_MINGO_COMMAND);
      },
      reject: async requestId => {
        noteApprovalOutcome(requestId);
        await ticketService.resolveApprovalRequest(requestId, false);
        trackDashboardActivity(EVENT_SUBTYPE.REJECT_MINGO_COMMAND);
      },
    }),
    [getWsUrl, onBeforeReconnect],
  );
}

/** The lookups every dialog command can move: the incidents' "reopen" chats and the approvals inbox. */
function invalidateDialogLookups(): void {
  void getQueryClient().invalidateQueries({ queryKey: ['mingo-dialogs'] });
}

/** Mingo's dialog list and dialogs, with the toasts a person sees for each command. */
function useMingoHistory(): ChatHistoryBackend {
  const { toast } = useToast();
  // "Compact Chat Memory" while its flag is on; the compaction watchers report how it ended.
  const compactMemoryEnabled = useFeatureFlag('mingo-compact-memory');
  const modelSelectionEnabled = useFeatureFlag(MINGO_MODEL_FLAG);
  const startCompaction = useMingoCompactionStore(s => s.startCompaction);
  // A title the app gives a dialog it creates (the Getting Started tour) is not the person's rename: no toast.
  const [appNamed] = useState(() => new Set<string>());
  return useMemo<ChatHistoryBackend>(() => {
    const failed = (title: string, fallback: string) => (error: unknown) => {
      toast({ title, description: error instanceof Error ? error.message : fallback, variant: 'destructive' });
      throw error;
    };
    return {
      fetchDialogs: fetchMingoDialogs,
      fetchArchivedDialogs: mingoDialogs.fetchArchivedDialogs,
      fetchDialog: fetchMingoDialog,
      fetchDialogMessages: fetchMingoHistory,
      createDialog: async ({ title, intent, sendOptions, firstMessage }) => {
        try {
          const incidentId = incidentDialogTarget(sendOptions?.contextItems);
          const insightId = insightIdOf(sendOptions, firstMessage);
          const draft = modelSelectionEnabled ? useMingoModelDraftStore.getState().draft : null;
          const model = draft && { provider: draft.provider, modelName: draft.modelName };
          const dialogId = incidentId
            ? await ticketService.getOrCreateIncidentDialog({ incidentId, ...(model ? { model } : {}) })
            : await ticketService.createDialog({
                agentType: 'ADMIN',
                ...(insightId ? { insightId } : {}),
                ...(intent ? { intent: intent as DialogIntent } : {}),
                ...(model ? { model } : {}),
              });
          if (draft && incidentId) clearDraftModelIfCurrent(draft);
          else if (draft) adoptDraftModel(dialogId, draft);
          if (title) appNamed.add(dialogId);
          invalidateDialogLookups();
          return { dialogId };
        } catch (error) {
          return failed('Failed to start conversation', 'Could not create a new chat')(error);
        }
      },
      renameDialog: async (dialogId, title) => {
        const silent = appNamed.delete(dialogId);
        await mingoDialogs.renameDialog(dialogId, title).catch(failed('Error', 'Failed to rename chat'));
        invalidateDialogLookups();
        if (!silent) toast({ title: 'Chat renamed', variant: 'success' });
      },
      archiveDialog: async dialogId => {
        await mingoDialogs.archiveDialog(dialogId).catch(failed('Error', 'Failed to archive chat'));
        invalidateDialogLookups();
        toast({ title: 'Chat archived', variant: 'success' });
      },
      unarchiveDialog: async dialogId => {
        await mingoDialogs.unarchiveDialog(dialogId).catch(failed('Error', 'Failed to unarchive chat'));
        invalidateDialogLookups();
        toast({ title: 'Chat unarchived', variant: 'success' });
      },
      ...(compactMemoryEnabled
        ? {
            compactDialog: async (dialogId: string) => {
              if (!startCompaction(dialogId)) toast({ title: 'Already compacting this chat' });
            },
          }
        : {}),
    };
  }, [toast, appNamed, compactMemoryEnabled, modelSelectionEnabled, startCompaction]);
}

/**
 * "Copy Chat Link": the dialog's canonical link on the clipboard, with toast feedback.
 *
 * `mingoDialogLink`, NOT the URL in the address bar: the live URL is `?mingoDialog=` riding whatever page the sharer is
 * on, so copying it would hand the recipient the sharer's screen.
 */
function useCopyDialogLink(): (dialog: DialogItem) => void {
  const { copyLink } = useCopyAppLink({
    successTitle: 'Link copied',
    successDescription: 'Anyone with access to this workspace can open it.',
  });
  return useMemo(() => (dialog: DialogItem) => copyLink(mingoDialogLink(dialog.id)), [copyLink]);
}

/** `onScreen`: the open chat's thread is in front of the user (the provider counts the surfaces that show it). */
export function useMingoUnifiedChatState({ onScreen }: { onScreen: boolean }): MingoUnifiedChat {
  const approvalFailureToast = useApprovalFailureToast();
  const { aiModel } = useAiModelStatus();
  const currentUserId = useAuthStore(s => s.user?.id);
  const expecting = useMingoDialogRowsStore(s => awaitsOwnReply(s.rows, currentUserId));
  const refresh = useMemo<ChatEngineRefresh>(() => ({ ...MINGO_REFRESH, expecting }), [expecting]);
  const transport = useMingoTransport();
  const history = useMingoHistory();
  const copyDialogLink = useCopyDialogLink();
  // My / All Chats is for the Owner and Admins, who read everyone's chats (RBAC); any other role has its own list only.
  const everyonesChats = useAdminRoleGate();
  // The slash-command catalog (the same react-query entry `EmbeddableChat` reads): what a card's Display runs.
  const commandsUrl = useChatRuntime()?.endpoints.commandsUrl ?? '';
  const { commands: slashCommands } = useSlashCommandRegistry(commandsUrl, { enabled: Boolean(commandsUrl) });

  const state = useChatEngine({
    transport,
    history,
    store: mingoThreadStore,
    dialogScopes: everyonesChats !== 'denied',
    ...(currentUserId ? { currentUserId } : {}),
    displayApprovalTypes: DISPLAY_APPROVAL_TYPES,
    chatTypeFilter: ADMIN_CHAT_TYPE,
    dialogsPageSize: MINGO_DIALOGS_PAGE_SIZE,
    newDialogGreeting: WELCOME_TEXT,
    modelProvider: aiModel?.provider ?? null,
    modelLabel: aiModel?.displayName ?? null,
    // A create Mingo just ran adds a row to a list the page behind the chat may show.
    transformChunk: raw => {
      noteMingoToolExecuted(raw as Parameters<typeof noteMingoToolExecuted>[0]);
      noteMingoMemoryChanged(raw);
      return raw;
    },
    debug: () => featureFlags.debugNatsChunks.enabled(),
    slashCommands,
    avatarUrlOf,
    copyDialogLink,
    refresh,
    // A send the server refused reads as plain words in the thread, never the raw validation path.
    sendFailureText: mingoSendFailureText,
    // A message the server refused before storing it (a check of its files) leaves no row: the composer gets the draft
    // and its files back, and says why under the tray (`useMingoAttachments`).
    sendRefused: isOpenFrameSendRefusal,
    // An approval the server refused (no AI budget left, already answered elsewhere, the person's role): the card goes
    // back to pending, and the user is told why instead of facing the same buttons again.
    onActionError: (action, error) =>
      approvalFailureToast({
        approve: action === 'approve',
        error,
        title: action.startsWith('approve') ? 'Approval Failed' : 'Rejection Failed',
        fallback: 'Unable to resolve request',
        duration: 5000,
      }),
  });

  const { activeDialogId, messages, streamingPhase, isMessagesLoading } = state;
  const rows = useMingoDialogRowsStore(s => s.rows);
  const missing = useMingoDialogRowsStore(s => s.missing);

  const dialogStatusOf = useMingoDialogRowStatus({
    activeDialogId,
    phase: streamingPhase,
    messages,
    activeThreadLoaded: !isMessagesLoading,
    onScreen,
  });

  useMingoDialogAutoRead({
    dialogId: activeDialogId,
    currentUserId,
    onScreen,
    replyRunning: streamingPhase !== 'idle',
    readDialogAgain: mingoDialogs.fetchDialog,
  });

  // The composer's token counter opens the Usage panel (Mingo only, behind `mingo-chat-usage`): the company's tokens
  // and this chat's context. The company rows come from `MingoUsageHydrator` (the provider mounts it beside this
  // state). Off = no panel, and the counter keeps its hover card.
  const usagePanelEnabled = useFeatureFlag('mingo-chat-usage');
  const company = useMingoUsageStore(s => s.company);
  const { dialogTokenUsage = null } = state;
  const stateWithUsage = useMemo<UnifiedChatState>(
    () => ({ ...state, usagePanel: usagePanelEnabled ? buildUsagePanel(company, dialogTokenUsage) : null }),
    [state, usagePanelEnabled, company, dialogTokenUsage],
  );

  // The chat's own model (or a new chat's pick) names the footer and sizes its context bar.
  const modelSelection = useMingoModelSelection({
    activeDialogId,
    streamingPhase,
    archived: !!state.activeDialog?.archived,
    isCompacting: !!state.isCompacting,
  });
  const { current: model, contextSize } = modelSelection;

  return {
    state: model
      ? {
          ...stateWithUsage,
          currentProvider: model.provider,
          currentModelLabel: model.displayName ?? model.modelName,
          currentContextWindowMaxTokens: contextSize,
        }
      : stateWithUsage,
    modelSelection,
    dialogStatusOf,
    dialogNotFound: !!activeDialogId && missing.has(activeDialogId) && !!state.dialogError,
    dialogCreatedAt: activeDialogId ? (rows.get(activeDialogId)?.createdAt ?? null) : null,
  };
}
