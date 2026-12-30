import type { MingoPlaybookInput } from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { CursorPagerVariables } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { AIProvider } from '@/generated/schema-enums';
import type { DialogMessagesPage } from '@/lib/dialog-messages-page';
import type { ChatType, DialogIntent, DialogModeValue } from '../constants';
import type { CursorPageInfo, Dialog, TicketActivityFilter, TicketType } from '../types/dialog.types';

export interface TicketsPage {
  dialogs: Dialog[];
  pageInfo: CursorPageInfo;
  filteredCount: number;
}

/**
 * Server sort of the tickets LIST: by ticket number, newest first by default,
 * flipped from the TICKET column header (Figma tickets 8002-256659) or the
 * filter modal. Callers that pass no sort (board columns, pickers, the device
 * and customer tabs) get the board position (`order`) from the service.
 */
export type TicketListSortField = 'ticketNumber';

export interface TicketListSort {
  field: TicketListSortField;
  direction: 'ASC' | 'DESC';
}

export interface FetchTicketsParams {
  // Lifecycle status ids; callers resolve them from the status snapshot before
  // firing (there is no enum fallback — an empty list sends no status filter).
  statusIds: string[];
  search?: string;
  organizationIds?: string[];
  /** Machine ids (`Ticket.deviceId`), not Relay global ids — openframe-oss-lib#2550. */
  deviceIds?: string[];
  /**
   * Raw profile ids (`TicketFilterInput.requesterIds`, at most 50): the person's tickets. Only where the client identity
   * gate is on: the backend refuses the key elsewhere.
   */
  requesterIds?: string[];
  /** Raw user ids, and `UNASSIGNED` (`ticketFilterInput`). */
  assigneeIds?: string[];
  tagIds?: string[];
  // Sent as `TicketFilterInput.hasUnreadNotifications: true`; the backend
  // treats false and null alike (no filter), so only `true` is ever sent.
  // Despite the name it keeps the tickets whose client chat has messages the
  // technicians have not read (`unreadMessageCount > 0`, openframe-saas-tenant#3301),
  // so the filter matches the row badge.
  unreadOnly?: boolean;
  /** Sent as `TicketFilterInput.types`, only when non-empty; a backend without ticket types refuses the field. */
  types?: TicketType[];
  /** List sort; null/undefined keeps the board position order. */
  sort?: TicketListSort | null;
  cursor?: string;
  limit: number;
}

/**
 * One page of a paged ticket list (`GET_TICKETS_PAGE_QUERY`): the list's scope and filters, and the page the URL's
 * pager asks for (`first` / `after`, or `last` / `before` for the page before a cursor).
 */
export interface FetchTicketsPageParams extends Omit<FetchTicketsParams, 'cursor' | 'limit'> {
  page: CursorPagerVariables;
  /** Read each row's `type` (`GET_TICKETS_PAGE_WITH_TYPE_QUERY`): only while `ticket-types` is on. */
  withType?: boolean;
}

export interface FetchBoardColumnByStatusIdParams {
  statusId: string;
  search?: string;
  organizationIds?: string[];
  assigneeIds?: string[];
  tagIds?: string[];
  unreadOnly?: boolean;
  // Sent as `TicketFilterInput.activity`; OR within the list, AND with the
  // other params. Empty list sends no filter.
  activity?: TicketActivityFilter[];
  cursor?: string;
  limit: number;
}

export interface FetchPendingApprovalTicketsParams {
  statusId: string;
  cursor?: string;
  limit: number;
}

export interface FetchEscalatedTicketsParams {
  statusIds: readonly string[];
  limit: number;
}

export interface ReorderTicketParams {
  id: string;
  afterTicketId: string | null;
  beforeTicketId: string | null;
  // Lifecycle column id, forwarded as ReorderTicketInput.statusId. Always send it,
  // on a same-column reorder too: the backend uses its presence to choose between
  // the lifecycle ranking (statusId columns — what the board shows) and the legacy
  // one (the deprecated `status` enum). See `moveTicketRequest`.
  statusId?: string;
}

export interface TicketStatusTransitionRule {
  from: string;
  to: string[];
}

export interface FetchMessagesParams {
  dialogId: string;
  chatType: ChatType;
  cursor?: string;
  limit: number;
}

export interface CreateDialogParams {
  model?: { provider: AIProvider; modelName: string };
  agentType: 'ADMIN' | 'CLIENT';
  ticketId?: string;
  /** The stored insight id when the chat is about an incident — the server lists the chat under it. */
  insightId?: string;
  /** Honoured for admin callers only. */
  mode?: DialogModeValue;
  /** ADMIN dialogs in AI mode only; the server opens the dialog with its greeting. */
  intent?: DialogIntent;
}

export interface GetOrCreateIncidentDialogParams {
  incidentId: string;
  model?: CreateDialogParams['model'];
}

/** Minimal entity ref carried in the message payload (`ContextItemInput`). */
export interface MessageContextRef {
  type: string;
  id: string;
}

/** The ai-agent's `PageKind`: a closed enum, so a value it does not know rejects the message. */
export type PageKind = 'HOME' | 'LIST' | 'ENTITY' | 'CHAT_ARCHIVE' | 'NEEDS_APPROVAL' | 'SETTINGS' | 'MEMORY' | 'OTHER';

/** The ai-agent's `ListModule`. */
export type ListModule =
  | 'DEVICES'
  | 'CUSTOMERS'
  | 'TICKETS'
  | 'SCRIPTS'
  | 'SCRIPT_SCHEDULES'
  | 'POLICIES'
  | 'QUERIES'
  | 'INCIDENTS'
  | 'LOGS'
  | 'SOFTWARE'
  | 'VULNERABILITIES'
  | 'KNOWLEDGE_BASE'
  | 'CLOUD_TENANTS'
  | 'TIME_ENTRIES';

/** The page open when the message was sent (`PageViewInput`). */
export interface MessagePageRef {
  kind: PageKind;
  /** The page name as the user sees it, 1-120 chars. */
  title: string;
  /** Its sub-view, if any (a Settings tab, an archive), up to 64 chars. */
  section?: string;
}

/** The list page open when the message was sent (`ListViewInput`): AND across fields, OR within one. */
export interface MessageListRef {
  module: ListModule;
  filters?: Array<{ field: string; values: string[] }>;
  search?: string;
}

export interface SendMessageContext {
  /** Entity-context items the user attached via the composer (max 10). */
  contextItems?: MessageContextRef[];
  /** The entity page currently open when the message was sent. */
  currentView?: MessageContextRef;
  /** Up to 5 previously-open entity views, most-recent-first. */
  recentViews?: MessageContextRef[];
  /** The page the message was sent from. Admin chats only; a server without the field rejects the message. */
  currentPage?: MessagePageRef;
  /** The list on that page, with its filters. */
  currentList?: MessageListRef;
  windowsMdmProfileXml?: string;
  /** The chat files the message carries (ready uploads, by the server's ids). Sent only when there are any. */
  attachmentIds?: string[];
  /** The playbook the message starts. Admin chats only; a server without the field rejects the message. */
  playbook?: MingoPlaybookInput;
}

export interface TicketService {
  fetchDialogs(params: FetchTicketsParams): Promise<TicketsPage>;
  /** One page of a paged ticket list; `signal` cancels the read when the page is left. */
  fetchTicketsPage(params: FetchTicketsPageParams, signal?: AbortSignal): Promise<TicketsPage>;
  fetchBoardColumnByStatusId(params: FetchBoardColumnByStatusIdParams): Promise<TicketsPage>;
  fetchPendingApprovalTickets(params: FetchPendingApprovalTicketsParams): Promise<TicketsPage>;
  countPendingApprovalTickets(statusId: string): Promise<number>;
  /** The first `limit` tickets of the given lanes that the end user escalated, newest first, and how many there are. */
  fetchEscalatedTickets(params: FetchEscalatedTicketsParams): Promise<{ tickets: Dialog[]; count: number }>;
  fetchDialog(id: string): Promise<Dialog | null>;
  fetchMessages(params: FetchMessagesParams): Promise<DialogMessagesPage>;
  transitionTicket(ticketId: string, toStatusId: string): Promise<void>;
  reorderTicket(params: ReorderTicketParams): Promise<void>;
  /** Resets the technicians' shared unread client-message counter of one dialog;
   *  resolves to the server's count after the reset (0), throws on `userErrors`. */
  markDialogMessagesRead(dialogId: string): Promise<number>;
  fetchTicketStatusTransitionRules(): Promise<TicketStatusTransitionRule[]>;
  /** Resolves to the new dialog's raw id. */
  createDialog(params: CreateDialogParams): Promise<string>;
  getOrCreateIncidentDialog(params: GetOrCreateIncidentDialogParams): Promise<string>;
  updateDialogMode(dialogId: string, mode: DialogModeValue): Promise<void>;
  /** Throws when no reply is running; the stream winds down asynchronously. */
  stopDialogGeneration(dialogId: string, chatType: ChatType): Promise<void>;
  sendMessage(dialogId: string, content: string, chatType: ChatType, context?: SendMessageContext): Promise<void>;
  /** `requestId` is the raw approval request id (`PendingApproval.id`, `approvalRequestId` in NATS/notifications). */
  resolveApprovalRequest(requestId: string, approve: boolean): Promise<void>;
}
