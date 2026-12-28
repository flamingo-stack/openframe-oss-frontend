import {
  MINGO_CREATE_DIALOG_MUTATION,
  MINGO_RESOLVE_APPROVAL_REQUEST_MUTATION,
  MINGO_SEND_MESSAGE_MUTATION,
  MINGO_SEND_MESSAGE_WITH_FILES_MUTATION,
  MINGO_STOP_DIALOG_GENERATION_MUTATION,
  MINGO_UPDATE_DIALOG_MODE_MUTATION,
  type MingoCreateDialogInput,
  type MingoResolveApprovalRequestInput,
  type MingoSendMessageInput,
  type MingoStopDialogGenerationInput,
  type MingoUpdateDialogModeInput,
  type MingoUserErrors,
  throwOnUserErrors,
} from '@flamingo-stack/openframe-frontend-core/chat-protocol';
import type { ChatApprovalOptions } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { noteApprovalDecision } from '@/app/components/approvals/approval-decisions';
import { type ApiRequestOptions, apiClient } from '@/lib/api-client';
import { type DialogMessagesPage, fetchDialogMessagesPage } from '@/lib/dialog-messages-page';
import type { ChatType, DialogModeValue } from '../constants';
import { API_ENDPOINTS, CHAT_FILE_REQUEST_TIMEOUT_MS } from '../constants';
import {
  GET_TICKET_QUERY,
  GET_TICKET_STATUS_TRANSITION_RULES_QUERY,
  GET_TICKETS_QUERY,
  GET_TICKETS_PAGE_QUERY,
  GET_TICKETS_PAGE_WITH_TYPE_QUERY,
  GET_BOARD_COLUMN_TICKETS_QUERY,
  GET_ESCALATED_TICKETS_QUERY,
  GET_OR_CREATE_INCIDENT_DIALOG_MUTATION,
  GET_PENDING_APPROVAL_TICKETS_COUNT_QUERY,
  GET_PENDING_APPROVAL_TICKETS_QUERY,
  MARK_DIALOG_MESSAGES_READ_MUTATION,
  REORDER_TICKET_MUTATION,
  TICKETS_DEFAULT_SORT,
  TRANSITION_TICKET_MUTATION,
} from '../queries/ticket-queries';
import type { Dialog, DialogOwnerEnum, TicketActivityState, TicketType } from '../types/dialog.types';
import type { GraphQlResponse } from '../utils/graphql';
import { extractGraphQlData } from '../utils/graphql';
import type {
  CreateDialogParams,
  FetchBoardColumnByStatusIdParams,
  FetchMessagesParams,
  FetchEscalatedTicketsParams,
  FetchPendingApprovalTicketsParams,
  FetchTicketsPageParams,
  FetchTicketsParams,
  GetOrCreateIncidentDialogParams,
  ReorderTicketParams,
  SendMessageContext,
  TicketService as TicketServiceInterface,
  TicketStatusTransitionRule,
  TicketsPage,
} from './ticket-service.types';

interface TicketNode {
  id: string;
  ticketId: string;
  ticketNumber: number;
  title: string;
  statusDefinition?: { id: string; name: string; color: string; kind?: string } | null;
  availableTransitions?: Array<{ id: string; name: string; color: string }> | null;
  owner: {
    type: DialogOwnerEnum;
    machineId?: string;
    machine?: { id: string; machineId: string; hostname: string; nickname?: string | null; organizationId?: string };
    userId?: string;
    user?: { id: string; firstName: string; lastName: string };
  };
  deviceId?: string;
  deviceHostname?: string;
  organizationId?: string;
  organizationName?: string;
  organizationImage?: { imageUrl: string; hash?: string };
  assignedTo?: string;
  assignedName?: string;
  assigneeImage?: { imageUrl: string; hash?: string };
  tags?: Array<{ id: string; key: string; color?: string }>;
  unreadMessageCount?: number;
  lastActivityAt?: string;
  activityState?: TicketActivityState;
  type?: TicketType | null;
  escalatedByUser?: boolean | null;
  resolvedBy?: string | null;
  pendingApproval?: {
    id: string;
    approvalType?: string;
    command?: string;
    explanation?: string;
    createdAt?: string;
    toolCalls?: Array<{
      toolExecutionRequestId: string;
      toolName: string;
      toolTitle?: string;
      toolExplanation?: string;
      toolType?: string;
      requiresApproval: boolean;
      approvalType?: string | null;
      toolCallArguments?: Record<string, unknown> | null;
    }>;
  } | null;
  notes?: Array<{
    id: string;
    ticketId: string;
    content: string;
    authorId: string;
    author?: { id: string; firstName: string; lastName: string };
    authorImage?: { imageUrl: string; hash?: string };
    createdAt: string;
    updatedAt: string;
  }>;
  attachments?: Array<{
    id: string;
    ticketId: string;
    fileName: string;
    contentType: string;
    fileSize: number;
    uploadedAt: string;
    uploadedBy: string;
  }>;
  dialog?: {
    id: string;
    dialogId: string;
    currentMode?: string;
    tokenUsage?: Array<{
      chatType: string;
      inputTokensSize: number | null;
      outputTokensSize: number | null;
      totalTokensSize: number | null;
      contextSize: number | null;
    }> | null;
  };
  description?: string;
  creationSource?: string;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
  order?: string;
}

interface TicketResponse {
  ticket: TicketNode | null;
}

interface TicketsResponse {
  tickets: {
    edges: Array<{ cursor: string; node: TicketNode }>;
    pageInfo: { hasNextPage: boolean; hasPreviousPage: boolean; startCursor?: string; endCursor?: string };
    filteredCount: number;
  };
}

interface StatusMutationPayload {
  ticket: { id: string } | null;
  userErrors: Array<{ field?: string[]; message: string }>;
}

interface CreateDialogPayload extends MingoUserErrors {
  dialog: { dialogId: string } | null;
}

interface MarkDialogMessagesReadPayload {
  dialog: { id: string; unreadMessageCount: number } | null;
  userErrors: Array<{ field?: string[]; message: string }>;
}

/** One of the ai-agent's chat commands: its payload, or a `MingoUserError` carrying the user errors it refused with. */
export async function runCommand<P extends MingoUserErrors = MingoUserErrors>(
  field: string,
  query: string,
  input: object,
  options?: Pick<ApiRequestOptions, 'timeoutMs'>,
): Promise<P> {
  const response = await apiClient.post<GraphQlResponse<Record<string, P>>>(
    API_ENDPOINTS.GRAPHQL,
    { query, variables: { input } },
    options,
  );

  const payload = extractGraphQlData(response)[field];
  throwOnUserErrors(payload);
  return payload;
}

/**
 * `id` is the raw `ticketId`, not the Relay global `Ticket.id`, and `dialogId` the
 * raw `Dialog.dialogId`: routes, cache keys, NATS subjects and every comparison with
 * ids from notifications, push and REST work on raw ids. ai-agent inputs accept both.
 */
function normalizeTicketToDialog(ticket: TicketNode): Dialog {
  return {
    id: ticket.ticketId,
    title: ticket.title,
    statusId: ticket.statusDefinition?.id,
    statusName: ticket.statusDefinition?.name,
    statusColor: ticket.statusDefinition?.color,
    statusKind: ticket.statusDefinition?.kind,
    availableTransitions: ticket.availableTransitions ?? undefined,
    owner:
      ticket.owner.type === 'CLIENT'
        ? {
            type: 'CLIENT' as const,
            machineId: ticket.owner.machineId || '',
            machine: ticket.owner.machine,
          }
        : { type: ticket.owner.type },
    createdAt: ticket.createdAt,
    statusUpdatedAt: ticket.updatedAt || null,
    resolvedAt: ticket.resolvedAt || null,
    resolvedBy: ticket.resolvedBy ?? null,
    aiResolutionSuggestedAt: null,
    rating: null,

    currentMode: ticket.dialog?.currentMode,
    ticketNumber: ticket.ticketNumber,
    order: ticket.order,
    dialogId: ticket.dialog?.dialogId,
    description: ticket.description,
    creationSource: ticket.creationSource,
    deviceId: ticket.deviceId,
    deviceHostname: ticket.deviceHostname,
    organizationId: ticket.organizationId,
    organizationName: ticket.organizationName,
    organizationImageUrl: ticket.organizationImage?.imageUrl,
    organizationImageHash: ticket.organizationImage?.hash,
    assignedTo: ticket.assignedTo,
    assignedName: ticket.assignedName,
    assigneeImageUrl: ticket.assigneeImage?.imageUrl,
    assigneeImageHash: ticket.assigneeImage?.hash,
    tags: ticket.tags,
    unreadMessageCount: ticket.unreadMessageCount,
    lastActivityAt: ticket.lastActivityAt ?? null,
    activityState: ticket.activityState,
    type: ticket.type ?? undefined,
    escalatedByUser: ticket.escalatedByUser,
    pendingApproval: ticket.pendingApproval ?? undefined,
    attachments: ticket.attachments,
    tokenUsage: ticket.dialog?.tokenUsage ?? undefined,
    notes: ticket.notes?.map(note => ({
      id: note.id,
      ticketId: note.ticketId,
      content: note.content,
      authorId: note.authorId,
      authorName: note.author ? `${note.author.firstName} ${note.author.lastName}`.trim() : undefined,
      authorImageUrl: note.authorImage?.imageUrl,
      authorImageHash: note.authorImage?.hash,
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
    })),
  };
}

/** A ticket list's `TicketFilterInput`: only the filters that narrow (an empty list or `false` sends none). */
function ticketListFilter(params: Omit<FetchTicketsParams, 'cursor' | 'limit'>): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  if (params.statusIds.length) {
    filter.statusIds = params.statusIds;
  }
  if (params.organizationIds?.length) {
    filter.organizationIds = params.organizationIds;
  }
  if (params.deviceIds?.length) {
    filter.deviceIds = params.deviceIds;
  }
  if (params.requesterIds?.length) {
    filter.requesterIds = params.requesterIds;
  }
  if (params.assigneeIds?.length) {
    filter.assigneeIds = params.assigneeIds;
  }
  if (params.tagIds?.length) {
    filter.tagIds = params.tagIds;
  }
  if (params.unreadOnly) {
    filter.hasUnreadNotifications = true;
  }
  if (params.types?.length) {
    filter.types = params.types;
  }
  return filter;
}

/** A ticket connection as a page of the list's rows. */
function ticketsPageOf(connection: TicketsResponse['tickets'] | undefined): TicketsPage {
  return {
    dialogs: (connection?.edges || []).map(edge => normalizeTicketToDialog(edge.node)),
    pageInfo: connection?.pageInfo || {
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
    filteredCount: connection?.filteredCount ?? 0,
  };
}

export class TicketService implements TicketServiceInterface {
  async fetchDialogs(params: FetchTicketsParams): Promise<TicketsPage> {
    const response = await apiClient.post<GraphQlResponse<TicketsResponse>>(API_ENDPOINTS.GRAPHQL, {
      query: GET_TICKETS_QUERY,
      variables: {
        filter: ticketListFilter(params),
        first: params.limit,
        after: params.cursor || undefined,
        search: params.search || undefined,
        sort: params.sort ?? TICKETS_DEFAULT_SORT,
      },
    });

    return ticketsPageOf(extractGraphQlData(response).tickets);
  }

  async fetchTicketsPage(
    { page, withType, ...params }: FetchTicketsPageParams,
    signal?: AbortSignal,
  ): Promise<TicketsPage> {
    const response = await apiClient.post<GraphQlResponse<TicketsResponse>>(
      API_ENDPOINTS.GRAPHQL,
      {
        query: withType ? GET_TICKETS_PAGE_WITH_TYPE_QUERY : GET_TICKETS_PAGE_QUERY,
        variables: {
          filter: ticketListFilter(params),
          // The pager's pair for this page; the other pair is null (the server reads backward when either of
          // `last` / `before` is set).
          first: page.first,
          after: page.after,
          last: page.last,
          before: page.before,
          search: params.search || undefined,
          sort: params.sort ?? TICKETS_DEFAULT_SORT,
        },
      },
      { signal },
    );

    return ticketsPageOf(extractGraphQlData(response).tickets);
  }

  async fetchBoardColumnByStatusId(params: FetchBoardColumnByStatusIdParams): Promise<TicketsPage> {
    const response = await apiClient.post<GraphQlResponse<TicketsResponse>>(API_ENDPOINTS.GRAPHQL, {
      query: GET_BOARD_COLUMN_TICKETS_QUERY,
      variables: {
        statusId: params.statusId,
        limit: params.limit,
        cursor: params.cursor,
        search: params.search || undefined,
        organizationIds: params.organizationIds?.length ? params.organizationIds : undefined,
        assigneeIds: params.assigneeIds?.length ? params.assigneeIds : undefined,
        tagIds: params.tagIds?.length ? params.tagIds : undefined,
        hasUnreadNotifications: params.unreadOnly || undefined,
        activity: params.activity?.length ? params.activity : undefined,
      },
    });

    const data = extractGraphQlData(response);
    const connection = data.tickets;

    return {
      dialogs: (connection?.edges || []).map(edge => normalizeTicketToDialog(edge.node)),
      pageInfo: connection?.pageInfo || {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
      filteredCount: connection?.filteredCount ?? 0,
    };
  }

  async fetchPendingApprovalTickets(params: FetchPendingApprovalTicketsParams): Promise<TicketsPage> {
    const response = await apiClient.post<GraphQlResponse<TicketsResponse>>(API_ENDPOINTS.GRAPHQL, {
      query: GET_PENDING_APPROVAL_TICKETS_QUERY,
      variables: { statusId: params.statusId, limit: params.limit, cursor: params.cursor },
    });
    const connection = extractGraphQlData(response).tickets;
    return {
      dialogs: (connection?.edges || []).map(edge => normalizeTicketToDialog(edge.node)),
      pageInfo: connection?.pageInfo || {
        hasNextPage: false,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: null,
      },
      filteredCount: connection?.filteredCount ?? 0,
    };
  }

  async countPendingApprovalTickets(statusId: string): Promise<number> {
    const response = await apiClient.post<GraphQlResponse<{ tickets: { filteredCount: number } | null }>>(
      API_ENDPOINTS.GRAPHQL,
      { query: GET_PENDING_APPROVAL_TICKETS_COUNT_QUERY, variables: { statusId } },
    );
    return extractGraphQlData(response).tickets?.filteredCount ?? 0;
  }

  async fetchEscalatedTickets(params: FetchEscalatedTicketsParams): Promise<{ tickets: Dialog[]; count: number }> {
    const response = await apiClient.post<GraphQlResponse<TicketsResponse>>(API_ENDPOINTS.GRAPHQL, {
      query: GET_ESCALATED_TICKETS_QUERY,
      variables: { statusIds: params.statusIds, limit: params.limit },
    });
    const connection = extractGraphQlData(response).tickets;
    return {
      tickets: (connection?.edges || []).map(edge => normalizeTicketToDialog(edge.node)),
      count: connection?.filteredCount ?? 0,
    };
  }

  async fetchDialog(id: string): Promise<Dialog | null> {
    const response = await apiClient.post<GraphQlResponse<TicketResponse>>(API_ENDPOINTS.GRAPHQL, {
      query: GET_TICKET_QUERY,
      variables: { id },
    });

    const data = extractGraphQlData(response);
    if (!data.ticket) return null;

    return normalizeTicketToDialog(data.ticket);
  }

  async fetchMessages(params: FetchMessagesParams): Promise<DialogMessagesPage> {
    return fetchDialogMessagesPage({
      dialogId: params.dialogId,
      chatType: params.chatType,
      cursor: params.cursor,
      limit: params.limit,
    });
  }

  async transitionTicket(ticketId: string, toStatusId: string): Promise<void> {
    const response = await apiClient.post<GraphQlResponse<Record<'transitionTicket', StatusMutationPayload>>>(
      API_ENDPOINTS.GRAPHQL,
      { query: TRANSITION_TICKET_MUTATION, variables: { input: { ticketId, toStatusId } } },
    );

    const payload = extractGraphQlData(response).transitionTicket;
    if (payload.userErrors?.length) {
      throw new Error(payload.userErrors[0].message);
    }
    if (!payload.ticket) {
      throw new Error('transitionTicket returned no ticket');
    }
  }

  async fetchTicketStatusTransitionRules(): Promise<TicketStatusTransitionRule[]> {
    const response = await apiClient.post<
      GraphQlResponse<{ ticketStatusTransitionRules: Array<{ from: { id: string }; to: Array<{ id: string }> }> }>
    >(API_ENDPOINTS.GRAPHQL, { query: GET_TICKET_STATUS_TRANSITION_RULES_QUERY });

    const data = extractGraphQlData(response);
    return data.ticketStatusTransitionRules.map(r => ({
      from: r.from.id,
      to: r.to.map(t => t.id),
    }));
  }

  async reorderTicket(params: ReorderTicketParams): Promise<void> {
    const input: Record<string, unknown> = {
      id: params.id,
      afterTicketId: params.afterTicketId,
      beforeTicketId: params.beforeTicketId,
    };
    if (params.statusId) {
      input.statusId = params.statusId;
    }

    const response = await apiClient.post<GraphQlResponse<Record<'reorderTicket', StatusMutationPayload>>>(
      API_ENDPOINTS.GRAPHQL,
      { query: REORDER_TICKET_MUTATION, variables: { input } },
    );

    const data = extractGraphQlData(response);
    const payload = data.reorderTicket;

    if (payload.userErrors?.length) {
      throw new Error(payload.userErrors[0].message);
    }
    if (!payload.ticket) {
      throw new Error('reorderTicket returned no ticket');
    }
  }

  async markDialogMessagesRead(dialogId: string): Promise<number> {
    const response = await apiClient.post<
      GraphQlResponse<Record<'markDialogMessagesRead', MarkDialogMessagesReadPayload>>
    >(API_ENDPOINTS.GRAPHQL, { query: MARK_DIALOG_MESSAGES_READ_MUTATION, variables: { input: { id: dialogId } } });

    const payload = extractGraphQlData(response).markDialogMessagesRead;

    if (payload.userErrors?.length) {
      throw new Error(payload.userErrors[0].message);
    }

    return payload.dialog?.unreadMessageCount ?? 0;
  }

  async createDialog(params: CreateDialogParams): Promise<string> {
    const input: MingoCreateDialogInput = params;
    const { dialog } = await runCommand<CreateDialogPayload>('createDialog', MINGO_CREATE_DIALOG_MUTATION, input);
    if (!dialog?.dialogId) {
      throw new Error('Invalid response: dialog id not found');
    }
    return dialog.dialogId;
  }

  async getOrCreateIncidentDialog(params: GetOrCreateIncidentDialogParams): Promise<string> {
    const { dialog } = await runCommand<CreateDialogPayload>(
      'getOrCreateIncidentDialog',
      GET_OR_CREATE_INCIDENT_DIALOG_MUTATION,
      params,
    );
    if (!dialog?.dialogId) throw new Error('Invalid response: dialog id not found');
    return dialog.dialogId;
  }

  async updateDialogMode(dialogId: string, mode: DialogModeValue): Promise<void> {
    const input: MingoUpdateDialogModeInput = { id: dialogId, mode };
    await runCommand('updateDialogMode', MINGO_UPDATE_DIALOG_MODE_MUTATION, input);
  }

  async stopDialogGeneration(dialogId: string, chatType: ChatType): Promise<void> {
    const input: MingoStopDialogGenerationInput = { id: dialogId, chatType };
    await runCommand('stopDialogGeneration', MINGO_STOP_DIALOG_GENERATION_MUTATION, input);
  }

  async sendMessage(
    dialogId: string,
    content: string,
    chatType: ChatType,
    context?: SendMessageContext,
  ): Promise<void> {
    const {
      contextItems,
      currentView,
      recentViews,
      currentPage,
      currentList,
      attachmentIds,
      windowsMdmProfileXml,
      playbook,
    } = context ?? {};
    const withFiles = !!attachmentIds?.length;
    const input: MingoSendMessageInput & Pick<SendMessageContext, 'windowsMdmProfileXml'> = {
      dialogId,
      content,
      chatType,
      ...(contextItems?.length ? { contextItems } : {}),
      ...(currentView ? { currentView } : {}),
      ...(recentViews?.length ? { recentViews } : {}),
      ...(currentPage ? { currentPage } : {}),
      ...(currentList ? { currentList } : {}),
      ...(windowsMdmProfileXml !== undefined ? { windowsMdmProfileXml } : {}),
      ...(playbook ? { playbook } : {}),
      // A backend without the field refuses the message: sent only with files, which only the flag lets stage.
      ...(withFiles ? { attachmentIds } : {}),
    };
    if (!withFiles) {
      await runCommand('sendMessage', MINGO_SEND_MESSAGE_MUTATION, input);
      return;
    }
    // With files: the document that also asks which file a refusal is about (`userErrors.attachmentId`), behind the same
    // backend gate as the field, and the time the server takes to read the chat's files before it accepts the message.
    await runCommand('sendMessage', MINGO_SEND_MESSAGE_WITH_FILES_MUTATION, input, {
      timeoutMs: CHAT_FILE_REQUEST_TIMEOUT_MS,
    });
  }

  async resolveApprovalRequest(requestId: string, approve: boolean, options?: ChatApprovalOptions): Promise<void> {
    const input: MingoResolveApprovalRequestInput = {
      id: requestId,
      approve,
      // Only what was chosen or typed: a backend without these fields still takes a plain approve.
      ...(approve && options?.ruleScope ? { ruleScope: options.ruleScope } : {}),
      ...(approve && options?.toolCallInputs?.length ? { toolCallInputs: options.toolCallInputs } : {}),
      // The PC's name typed on a Mingo wipe's card: saas-tenant approves wipeWindowsDevice only with it.
      ...(approve && options?.confirmation ? { confirmation: options.confirmation } : {}),
    };
    try {
      await runCommand('resolveApprovalRequest', MINGO_RESOLVE_APPROVAL_REQUEST_MUTATION, input);
    } catch (error) {
      // Which request was refused: the chat engine hands its host the error alone, and who can approve it is read by its
      // id (`approvalNeededText`).
      throw error instanceof Error ? Object.assign(error, { approvalRequestId: requestId }) : error;
    }
    // Every surface decides through here, so this is where the Needs approval page and its
    // badge learn that a request is settled, whichever surface settled it.
    noteApprovalDecision(requestId, approve);
  }
}
