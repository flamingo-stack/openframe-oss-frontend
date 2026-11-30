'use client';

import {
  Board,
  type BoardChange,
  type BoardColumnDef,
  type BoardTicket,
  type BoardTicketActivity,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import { Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  CheckboxBlock,
  PageError,
  PageLayout,
  type TakeOverTicketSelection,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type InfiniteData, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HeldEmailsNotice } from '@/app/(app)/settings/email-to-ticket/components/held/held-emails-notice';
import { NO_ITEMS } from '@/app/components/shared';
import { useNow } from '@/app/hooks/use-now';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { getFullImageUrl } from '@/lib/image-url';
import { routes } from '@/lib/routes';
import { useApprovalRequests } from '../hooks/use-approval-requests';
import { useMoveTicket, useMovingTicketIds } from '../hooks/use-move-ticket';
import { useTicketStatusTransitionRules } from '../hooks/use-ticket-status-transition-rules';
import { emphasizeNewTicketAction, useTicketsActions } from '../hooks/use-tickets-actions';
import type { TicketsPage } from '../services/ticket-service.types';
import { useTicketStatusesQuery } from '../statuses/hooks/use-ticket-statuses-query';
import {
  mapDefinitionToSystem,
  SYSTEM_KIND_META,
  type TicketStatusDefinition,
  usesCanonicalStatusStyle,
} from '../statuses/types/ticket-statuses.types';
import type { Dialog, TicketActivityFilter } from '../types/dialog.types';
import { hasActiveAiDialog } from '../utils/ai-dialog';
import { resolveBoardActivity } from '../utils/board-activity';
import { resolveBoardStatusFilter } from '../utils/board-status-filter';
import { dialogsQueryKeys, ticketsQueryKeys } from '../utils/query-keys';
import { isStatusLockedByPendingApproval, STATUS_LOCKED_BY_APPROVAL_REASON } from '../utils/status-lock';
import { getTicketDeviceName } from '../utils/ticket-device-name';
import { ActivityFilter } from './activity-filter';
import { AssigneeFilter } from './assignee-filter';
import { BoardAssigneePicker } from './board-assignee-picker';
import { BoardColumnSubscriber, type BoardColumnUpdate } from './board-column-subscriber';
import { type CachedBoardColumn, usePlaceholderBoardColumns, writeCachedBoardColumns } from './board-columns-cache';
import { OrganizationFilter } from './organization-filter';
import { ReopenTicketModal, type ReopenTicketSelection, type ReopenTicketTarget } from './reopen-ticket-modal';
import { type StatusOption, StatusFilter } from './status-autocomplete';
import { TakeOverTicketModal, type TakeOverTicketTarget } from './take-over-ticket-modal';
import { TicketTagFilter } from './ticket-tag-filter';
import { TicketsEmptyState } from './tickets-empty-state';
import { TicketsFilterModal } from './tickets-filter-modal';

/** How long a CONFIRMED take-over drop may keep standing in for the refetched
 *  columns. Exists so a ticket the refetch never returns to the target lane
 *  (active filters, a server-side re-route) can't stay painted forever — the
 *  hold has no time limit while the modal is still open. */
const HELD_MOVE_SETTLE_TIMEOUT_MS = 5000;

/**
 * Re-seats a dropped ticket at its drop position on top of the raw columns.
 *
 * A drop intercepted by a lifecycle modal (Take Over / Reopen) persists
 * nothing, so the data still holds the card at its origin — without this overlay the Board's own
 * optimistic view times out (2s) and the card visibly snaps back BEHIND the
 * open modal. Pure view transform: remove the ticket from wherever the data
 * has it, insert it into the target lane at the drop anchor (after → before →
 * top, the same order the drop itself resolved).
 */
function applyHeldMove(columns: BoardColumnDef[], move: BoardChange): BoardColumnDef[] {
  const source = columns.find(column => column.tickets.some(t => t.id === move.ticketId));
  const ticket = source?.tickets.find(t => t.id === move.ticketId);
  const targetExists = columns.some(column => column.id === move.toColumnId);
  // Source gone (the refetch already moved it) or the target lane is not on
  // the board — nothing sensible to overlay.
  if (!source || !ticket || !targetExists) return columns;
  if (source.id === move.toColumnId && !move.afterTicketId && !move.beforeTicketId) return columns;

  return columns.map(column => {
    const without = column.tickets.filter(t => t.id !== move.ticketId);
    if (column.id !== move.toColumnId) {
      return without.length === column.tickets.length ? column : { ...column, tickets: without };
    }
    const tickets = [...without];
    const afterIndex = move.afterTicketId ? tickets.findIndex(t => t.id === move.afterTicketId) : -1;
    if (afterIndex >= 0) {
      tickets.splice(afterIndex + 1, 0, ticket);
    } else if (move.beforeTicketId) {
      const beforeIndex = tickets.findIndex(t => t.id === move.beforeTicketId);
      tickets.splice(beforeIndex >= 0 ? beforeIndex : tickets.length, 0, ticket);
    } else {
      // No anchor: the drop landed at the top of the lane — and a confirmed
      // take-over into a status other than the dropped lane also lands here.
      tickets.unshift(ticket);
    }
    return { ...column, tickets };
  });
}

/**
 * The layout-defining half of a lane — everything the column header renders
 * from, with no ticket data. Used both for the columns the board renders and
 * for the set written to the skeleton's cache, so a change to how a lane is
 * styled can't leave the cached lanes looking different from the live ones.
 *
 * AI_ASSISTANCE/RESOLVED style their header from the canonical status key
 * (icon/variant); TECH_REQUIRED and custom statuses render from the backend
 * `color`. `id` stays the statusId regardless.
 *
 * System lanes also carry the same status description the settings page shows
 * (`SYSTEM_KIND_META`), surfaced as an info-icon tooltip in the column header.
 */
function toLaneDefinition(status: TicketStatusDefinition): CachedBoardColumn {
  return {
    id: status.id,
    statusKey: usesCanonicalStatusStyle(status.kind) ? mapDefinitionToSystem(status).statusKey : undefined,
    label: status.name,
    color: status.color,
    system: status.isSystem,
    tooltip: status.kind === 'CUSTOM' ? undefined : SYSTEM_KIND_META[status.kind].tooltip,
  };
}

interface TicketsBoardProps {
  selector?: ReactNode;
  organizationIds?: string[];
  onOrganizationIdsChange?: (ids: string[]) => void;
  assigneeIds?: string[];
  onAssigneeIdsChange?: (ids: string[]) => void;
  tagIds?: string[];
  onTagIdsChange?: (ids: string[]) => void;
  /** Only tickets with unread client-chat messages (the card badge). */
  unreadOnly?: boolean;
  onUnreadOnlyChange?: (value: boolean) => void;
  /** Server-side activity filter (active / stale / awaiting client); OR within the list. */
  activity?: TicketActivityFilter[];
  onActivityChange?: (values: TicketActivityFilter[]) => void;
  /**
   * `?status=` (status ids, shared with the table): the lanes the board shows. Its control
   * appears only while it is applied — the lanes themselves are the statuses — so a link
   * that narrows the board (Mingo's home cards) shows what it applied and can be cleared.
   */
  statusIds?: string[];
  onStatusIdsChange?: (ids: string[]) => void;
  /**
   * Applies organization+assignee+new-messages+activity filters atomically (mobile filter
   * modal), plus `status` while a status filter is applied (the modal's Status section).
   */
  onFiltersChange?: (filters: {
    organizationIds: string[];
    assigneeIds: string[];
    unreadOnly: boolean;
    activity: TicketActivityFilter[];
    status?: string[];
  }) => void;
  search: string;
  onSearchChange: (value: string) => void;
}

function initialsOf(name?: string): string | undefined {
  if (!name) return undefined;
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map(p => p.charAt(0).toUpperCase()).join('') || undefined;
}

type IsUserDeleted = (id?: string | null) => boolean;

/**
 * Board tickets are rebuilt for every lane on every column tick — NATS updates,
 * the 15s refetch, each optimistic move. Handing the memoized cards a fresh
 * object each time would re-render the whole board (and every assignee picker
 * in it), so cache per dialog: react-query's structural sharing keeps unchanged
 * dialogs identical, and the derived inputs are part of the cache key. The
 * activity indicator is keyed by value (kind + label): it shifts without the
 * dialog changing — staleness crosses its threshold on the minute tick.
 */
/**
 * The card as this page builds it: the lib's `BoardTicket` plus whether it offers
 * an assign control. The flag rides on the card object, set in the same pass
 * that builds the lanes, so `renderAssignSlot` reads it while the card renders.
 * It used to read a Set through a ref written after the commit: a card's first
 * render saw the previous (empty) set and drew the picker, and the memoized card
 * then kept it until something unrelated re-rendered it.
 */
type TicketsBoardTicket = BoardTicket & { hideAssign: boolean };

const boardTicketCache = new WeakMap<
  Dialog,
  { isUserDeleted?: IsUserDeleted; activityKey: string; hideAssign: boolean; ticket: TicketsBoardTicket }
>();

/**
 * Cards that offer no assign control: everything in an AI Handling lane (kind
 * AI_ASSISTANCE), plus Resolved-lane tickets closed without a technician -
 * resolvedBy AI_AGENT (the AI closed it itself) or END_USER (the client closed
 * it in the Fae chat; the BE attributes AI-driven chat closes this way). Null
 * keeps the control: tickets resolved before the BE tracked resolvedBy may well
 * have been closed by a technician. Assignment stays on the dialog page. Lanes
 * are matched by kind, not by `BoardTicket.status`: that field is the
 * tenant-defined display name.
 */
function isAiOwnedTicket(statusKind: string, dialog: Dialog): boolean {
  if (statusKind === 'AI_ASSISTANCE') return true;
  return statusKind === 'RESOLVED' && (dialog.resolvedBy === 'AI_AGENT' || dialog.resolvedBy === 'END_USER');
}

function toBoardTicket(
  dialog: Dialog,
  hideAssign: boolean,
  isUserDeleted?: IsUserDeleted,
  activity?: BoardTicketActivity,
): TicketsBoardTicket {
  const activityKey = activity ? `${activity.kind}|${activity.label ?? ''}` : '';
  const cached = boardTicketCache.get(dialog);
  if (
    cached &&
    cached.isUserDeleted === isUserDeleted &&
    cached.activityKey === activityKey &&
    cached.hideAssign === hideAssign
  ) {
    return cached.ticket;
  }
  const ticket = dialogToBoardTicket(dialog, hideAssign, isUserDeleted, activity);
  boardTicketCache.set(dialog, { isUserDeleted, activityKey, hideAssign, ticket });
  return ticket;
}

function dialogToBoardTicket(
  dialog: Dialog,
  hideAssign: boolean,
  isUserDeleted?: IsUserDeleted,
  activity?: BoardTicketActivity,
): TicketsBoardTicket {
  const deviceName = getTicketDeviceName(dialog);
  return {
    id: dialog.id,
    title: dialog.title,
    ticketNumber: dialog.ticketNumber !== undefined ? String(dialog.ticketNumber) : '',
    status: dialog.statusName ?? EMPTY_VALUE,
    // The lib prop is named deviceHostnames, but it is the card's device line — name the
    // device like the table and the details page do (nickname first), not by its hostname.
    deviceHostnames: deviceName ? [deviceName] : undefined,
    organizationName: dialog.organizationName,
    assignees: dialog.assignedTo
      ? [
          {
            id: dialog.assignedTo,
            name: dialog.assignedName,
            initials: initialsOf(dialog.assignedName),
            avatarUrl: getFullImageUrl(dialog.assigneeImageUrl, dialog.assigneeImageHash),
            deleted: isUserDeleted?.(dialog.assignedTo) || undefined,
          },
        ]
      : undefined,
    tags: dialog.tags?.map(t => t.key),
    // The card's "N ago" label must track the LAST lifecycle change (a reopen
    // bumps `Ticket.updatedAt`), not the creation time — a ticket reopened
    // minutes ago otherwise still reads as untouched since it was created.
    createdAt: dialog.statusUpdatedAt ?? dialog.createdAt,
    // The card has no numeric affordance — `BoardTicket` carries a boolean, which
    // draws the column-coloured border and the "New Message" tag. The exact count
    // lives on the table row; here any unread at all is the signal. Shared by
    // every technician: once one of them reads the chat the tag drops for all.
    hasNewMessage: (dialog.unreadMessageCount ?? 0) > 0,
    pendingApproval: dialog.pendingApproval,
    escalatedByUser: dialog.escalatedByUser === true,
    activity,
    hideAssign,
  };
}

export function TicketsBoard({
  selector,
  organizationIds,
  onOrganizationIdsChange,
  assigneeIds,
  onAssigneeIdsChange,
  tagIds,
  onTagIdsChange,
  unreadOnly,
  onUnreadOnlyChange,
  activity,
  onActivityChange,
  statusIds,
  onStatusIdsChange,
  onFiltersChange,
  search,
  onSearchChange,
}: TicketsBoardProps) {
  const debouncedSearch = useDebounce(search, 300);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  // Keeps staleness labels ticking between the 15s column polls.
  const now = useNow(60_000);

  const { data: statusesData, isLoading: statusesLoading, error: statusesError } = useTicketStatusesQuery();
  const { data: transitionRules } = useTicketStatusTransitionRules();
  const { mutate: moveTicket } = useMoveTicket();
  const movingIds = useMovingTicketIds();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { handleApproveRequest, handleRejectRequest } = useApprovalRequests();

  const handleApprovalAction = useCallback(
    async (ticketId: string, requestId: string | undefined, approve: boolean) => {
      if (!requestId) return;
      try {
        if (approve) await handleApproveRequest(requestId);
        else await handleRejectRequest(requestId);
        toast({
          title: approve ? 'Request approved' : 'Request rejected',
          description: approve ? 'The pending request has been approved.' : 'The pending request has been rejected.',
          variant: 'success',
        });
        queryClient.setQueriesData<InfiniteData<TicketsPage>>({ queryKey: dialogsQueryKeys.boardColumns() }, prev => {
          if (!prev?.pages.some(p => p.dialogs.some(d => d.id === ticketId && d.pendingApproval))) return prev;
          return {
            ...prev,
            pages: prev.pages.map(page => ({
              ...page,
              dialogs: page.dialogs.map(d => (d.id === ticketId ? { ...d, pendingApproval: undefined } : d)),
            })),
          };
        });
        queryClient.invalidateQueries({ queryKey: ticketsQueryKeys.detail(ticketId) });
      } catch (error) {
        toast({
          title: 'Error',
          description: error instanceof Error ? error.message : 'Failed to update approval request',
          variant: 'destructive',
        });
      }
    },
    [handleApproveRequest, handleRejectRequest, toast, queryClient],
  );

  const [columnUpdates, setColumnUpdates] = useState<Record<string, BoardColumnUpdate>>({});
  const { isUserDeleted } = useUserStatusMap(
    Object.values(columnUpdates).flatMap(update => (update.state?.tickets ?? []).map(ticket => ticket.assignedTo)),
  );
  // Bumped when an intercepted drag is discarded (Take Over / Reopen cancelled):
  // nothing was persisted, but the Board's internal drag state still shows the
  // card in the target column. A fresh `columns` array identity makes it resync
  // from props.
  const [boardResetNonce, setBoardResetNonce] = useState(0);
  // A drop a lifecycle modal (Take Over / Reopen) intercepted: the view keeps
  // the card at the drop position (see `applyHeldMove`) until the modal
  // decides. The ref mirrors the state for the success/close handlers, which
  // run back to back in one event and must see each other's writes.
  const heldMoveRef = useRef<BoardChange | null>(null);
  const [heldMove, setHeldMoveState] = useState<BoardChange | null>(null);
  const setHeldMove = useCallback((move: BoardChange | null) => {
    heldMoveRef.current = move;
    setHeldMoveState(move);
  }, []);
  // Whether the modal is closing because its action COMMITTED — then the hold
  // survives the close and keeps the card in place until the refetch shows it
  // in the target lane.
  const holdConfirmedRef = useRef(false);
  const [reopenTarget, setReopenTarget] = useState<ReopenTicketTarget | null>(null);

  const statuses = useMemo(() => (statusesData?.snapshot ?? []).filter(s => s.kind !== 'ARCHIVED'), [statusesData]);
  // The lanes on screen: every status, or the ones `?status=` names. Only these subscribe,
  // load and count towards the board's loading/error state; `statuses` stays the full set
  // for what is about the tenant's statuses as a whole (kinds, the lane cache).
  const { activeIds: activeStatusIds, lanes: laneStatuses } = useMemo(
    () => resolveBoardStatusFilter(statuses, statusIds),
    [statuses, statusIds],
  );
  const statusFilterOptions = useMemo<StatusOption[]>(
    () => statuses.map(s => ({ value: s.id, label: s.name, color: s.color })),
    [statuses],
  );
  const statusFilterActive = activeStatusIds.length > 0;

  // Every filter the lanes are fetched under, so "Archive Resolved" archives
  // exactly the tickets the Resolved lane shows (its count is the lane total).
  const archiveFilter = useMemo(
    () => ({ organizationIds, assigneeIds, tagIds, unreadOnly, activity }),
    [organizationIds, assigneeIds, tagIds, unreadOnly, activity],
  );
  const filteredResolvedTotal = useMemo(() => {
    const resolvedId = statuses.find(s => s.kind === 'RESOLVED')?.id;
    return resolvedId ? columnUpdates[resolvedId]?.state.total : undefined;
  }, [statuses, columnUpdates]);
  const {
    actions: baseActions,
    menuActions,
    dialog: ticketsActionsDialog,
    canArchiveResolved,
    openArchiveResolvedConfirm,
  } = useTicketsActions({
    isLoading: statusesLoading,
    filter: archiveFilter,
    resolvedCountOverride: filteredResolvedTotal,
  });

  const loadMoreRef = useRef<Record<string, () => void>>({});

  const onUpdate = useCallback((statusId: string, update: BoardColumnUpdate) => {
    setColumnUpdates(prev => ({ ...prev, [statusId]: update }));
  }, []);

  const registerLoadMore = useCallback((statusId: string, loadMore: () => void) => {
    loadMoreRef.current[statusId] = loadMore;
  }, []);

  const params = useMemo(
    () => ({ search: debouncedSearch, organizationIds, assigneeIds, tagIds, unreadOnly, activity }),
    [debouncedSearch, organizationIds, assigneeIds, tagIds, unreadOnly, activity],
  );

  const allowedFromByStatusId = useMemo<Record<string, string[]>>(() => {
    if (!transitionRules) return {};
    const map: Record<string, string[]> = {};
    for (const { from, to } of transitionRules) {
      for (const target of to) {
        (map[target] ??= []).push(from);
      }
    }
    return map;
  }, [transitionRules]);

  const isLoading = statusesLoading || laneStatuses.some(s => columnUpdates[s.id]?.isLoading ?? true);
  const columnError = laneStatuses.map(s => columnUpdates[s.id]?.error).find(Boolean) ?? null;

  // Lanes to show until the statuses query resolves. Read once per mount so the
  // set can't shift underneath the board mid-load — and past hydration, since the
  // cache behind it is browser-only (see `usePlaceholderBoardColumns`).
  const placeholderColumns = usePlaceholderBoardColumns();

  const boardColumns = useMemo<BoardColumnDef[]>(() => {
    // No statuses yet means no lanes to map, and an empty `Board` is a blank
    // strip — which is what flashed between the route skeleton and the loaded
    // board. Stand in with the same placeholders the skeleton renders, so the
    // handoff (and a plain client-side navigation into /tickets, where no shell
    // skeleton is involved at all) has nothing to redraw.
    // Narrowed like the live lanes, so a filtered board doesn't load as the full one.
    if (statusesLoading && statuses.length === 0) return resolveBoardStatusFilter(placeholderColumns, statusIds).lanes;

    // Referenced so a nonce bump rebuilds the array identity (see boardResetNonce).
    void boardResetNonce;

    return laneStatuses.map(status => {
      const state = columnUpdates[status.id]?.state;
      return {
        ...toLaneDefinition(status),
        tickets: (state?.tickets ?? []).map(ticket =>
          toBoardTicket(
            ticket,
            isAiOwnedTicket(status.kind, ticket),
            isUserDeleted,
            resolveBoardActivity(ticket, status, now),
          ),
        ),
        total: state?.total,
        hasMore: state?.hasMore,
        isLoading,
        isLoadingMore: state?.isLoadingMore,
        allowedFromColumns: transitionRules ? (allowedFromByStatusId[status.id] ?? NO_ITEMS) : undefined,
        archivable: status.kind === 'RESOLVED' && canArchiveResolved,
      };
    });
  }, [
    statuses,
    laneStatuses,
    statusIds,
    statusesLoading,
    placeholderColumns,
    columnUpdates,
    transitionRules,
    allowedFromByStatusId,
    isLoading,
    canArchiveResolved,
    isUserDeleted,
    now,
    boardResetNonce,
  ]);

  // The columns the board actually renders: the raw data plus the held drop
  // (if any) re-seated at its drop position.
  const displayColumns = useMemo(
    () => (heldMove ? applyHeldMove(boardColumns, heldMove) : boardColumns),
    [boardColumns, heldMove],
  );

  // Release the hold once the data itself shows the ticket in the target lane
  // (the post-take-over refetch or a NATS tick caught up).
  // Released during render rather than in an effect: `displayColumns` above is
  // computed from `heldMove`, so an effect would draw the board once with the
  // ticket in BOTH lanes — the held one and the settled one.
  const heldMoveSettled =
    heldMove != null &&
    Boolean(
      boardColumns.find(column => column.id === heldMove.toColumnId)?.tickets.some(t => t.id === heldMove.ticketId),
    );
  if (heldMoveSettled) {
    // `setHeldMoveState`, not the `setHeldMove` wrapper: the wrapper also writes
    // `heldMoveRef`, and a ref write during render is what `react-hooks/refs`
    // forbids. The ref is read by the drag handlers, which re-read state anyway
    // on their next call — and the effect below keeps it in step.
    setHeldMoveState(null);
  }

  useEffect(() => {
    if (heldMove === null) heldMoveRef.current = null;
  }, [heldMove]);

  // Remember the lane set so the route skeleton can lay out the same board on
  // the next cold start (see `board-columns-cache`). Only the layout-defining
  // fields; ticket data is deliberately not cached.
  useEffect(() => {
    // Never cache the placeholder set back over itself.
    if (statusesLoading || statuses.length === 0) return;
    // Built from `statuses`, not `boardColumns`: the latter's memo identity
    // changes on every NATS column tick, so depending on it re-ran a
    // JSON.stringify + synchronous localStorage read per update just to learn
    // nothing had changed. Lane definitions only move when the query data does.
    writeCachedBoardColumns(statuses.map(toLaneDefinition));
  }, [statuses, statusesLoading]);

  const getTicketHref = useCallback((id: string) => routes.tickets.dialog(id), []);

  // Stable identities for everything the board hands down to each card: an
  // inline arrow here re-renders every card (and its assignee picker) on every
  // drag frame, which is exactly what `TicketCard`'s memo is there to prevent.
  const handleApprove = useCallback(
    (ticketId: string, requestId?: string) => handleApprovalAction(ticketId, requestId, true),
    [handleApprovalAction],
  );
  const handleReject = useCallback(
    (ticketId: string, requestId?: string) => handleApprovalAction(ticketId, requestId, false),
    [handleApprovalAction],
  );

  const loadMore = useCallback((columnId: string) => {
    loadMoreRef.current[columnId]?.();
  }, []);

  // Full Dialog per card (board tickets carry only display fields) — used to
  // detect AI-worked tickets and to feed the Take Over modal.
  const dialogById = useMemo(() => {
    const map = new Map<string, Dialog>();
    for (const update of Object.values(columnUpdates)) {
      for (const ticket of update.state?.tickets ?? []) {
        map.set(ticket.id, ticket);
      }
    }
    return map;
  }, [columnUpdates]);

  const [takeOverTarget, setTakeOverTarget] = useState<TakeOverTicketTarget | null>(null);

  // A lifecycle modal (Take Over / Reopen) COMMITTED the drop it was holding.
  // Runs from the modal's `onSuccess`, which fires BEFORE its `onClose`, so
  // `closeHeldModal` below can tell a confirmed close from a cancel.
  const confirmHeldMove = useCallback(
    (statusId: string) => {
      holdConfirmedRef.current = true;
      const held = heldMoveRef.current;
      if (!held) return;
      // The user may have picked a different status in the modal than the lane they
      // dropped into — hold the card in the CONFIRMED lane, and drop the anchors
      // with it: they describe slots in a lane the ticket is no longer headed for.
      if (held.toColumnId !== statusId) {
        setHeldMove({
          ticketId: held.ticketId,
          fromColumnId: held.fromColumnId,
          toColumnId: statusId,
          afterTicketId: null,
          beforeTicketId: null,
        });
        return;
      }
      // Neither `takeOverTicket` nor the reopen transition carries ordering, so
      // the dropped slot is lost and the ticket lands wherever the backend ranks
      // it. Replay the drop as a reorder now that the modal's action has put it
      // in the lane those anchors belong to. `sourceStatusId` is the lane it
      // came FROM — the entry the optimistic update has to lift the card out of;
      // the request is a plain re-rank either way (an anchored move never
      // transitions), since the ticket already has the status it asks for.
      if (held.afterTicketId === null && held.beforeTicketId === null) return;
      moveTicket({
        ticketId: held.ticketId,
        sourceStatusId: held.fromColumnId,
        targetStatusId: statusId,
        afterTicketId: held.afterTicketId,
        beforeTicketId: held.beforeTicketId,
      });
    },
    [moveTicket, setHeldMove],
  );

  // The holding modal closed: keep the hold if it confirmed (until the refetch
  // shows the ticket in the target lane), release the card otherwise.
  const closeHeldModal = useCallback(() => {
    if (holdConfirmedRef.current) {
      holdConfirmedRef.current = false;
    } else {
      // Cancelled/dismissed: nothing was persisted — release the card.
      setHeldMove(null);
    }
    setBoardResetNonce(nonce => nonce + 1);
  }, [setHeldMove]);

  const handleTakeOverSuccess = useCallback(
    (selection: TakeOverTicketSelection) => confirmHeldMove(selection.statusId),
    [confirmHeldMove],
  );
  const handleTakeOverClose = useCallback(() => {
    setTakeOverTarget(null);
    closeHeldModal();
  }, [closeHeldModal]);

  const handleReopenSuccess = useCallback(
    (selection: ReopenTicketSelection) => confirmHeldMove(selection.statusId),
    [confirmHeldMove],
  );
  const handleReopenClose = useCallback(() => {
    setReopenTarget(null);
    closeHeldModal();
  }, [closeHeldModal]);

  // Backstop for a confirmed take-over / reopen whose refetch never lands the
  // ticket in the target lane (filters can legitimately exclude it there).
  // Deliberately NOT armed while a modal is open — the hold has no time limit
  // there.
  useEffect(() => {
    if (!heldMove || takeOverTarget || reopenTarget) return undefined;
    const timer = setTimeout(() => setHeldMove(null), HELD_MOVE_SETTLE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [heldMove, takeOverTarget, reopenTarget, setHeldMove]);

  // AI-owned cards (AI Handling lane, AI/user-closed Resolved) render no
  // assign control at all - assignment stays on the dialog page. Everything
  // else gets the plain picker: outside AI Handling the AI is already stopped
  // (`hasActiveAiDialog`), so assigning is a one-click change, not a take-over.
  const renderAssignSlot = useCallback((ticket: BoardTicket) => {
    // The board hands back the card object it was given, so the flag is there.
    if ('hideAssign' in ticket && ticket.hideAssign === true) return null;
    return <BoardAssigneePicker ticket={ticket} />;
  }, []);

  const handleChange = useCallback(
    (change: BoardChange) => {
      if (change.fromColumnId !== change.toColumnId) {
        // Tech Required + pending approval: the server rejects the transition,
        // so block the drop up front - toast the reason and snap the card back.
        const sourceKind = statuses.find(s => s.id === change.fromColumnId)?.kind;
        if (isStatusLockedByPendingApproval(dialogById.get(change.ticketId))) {
          toast({
            title: 'Status Locked',
            description: STATUS_LOCKED_BY_APPROVAL_REASON,
            variant: 'destructive',
            duration: 5000,
          });
          setBoardResetNonce(nonce => nonce + 1);
          return;
        }
        // Dragging OUT of the Resolved lane is a REOPEN, not a plain move: it
        // goes through the confirmation modal (target status + assignee +
        // reason) instead of committing the drop. The card is HELD at the drop
        // position while the modal is open, exactly like Take Over below -
        // confirming keeps it there, cancelling releases it back.
        if (sourceKind === 'RESOLVED') {
          setHeldMove(change);
          setReopenTarget({ ticketId: change.ticketId, initialStatusId: change.toColumnId });
          return;
        }
        // Dragging an AI-worked ticket into another column is a take-over: ask
        // for confirmation (status pre-set to the target column) instead of
        // moving. Same hold as the reopen above; reordering within a column
        // never needs confirmation.
        const dialog = dialogById.get(change.ticketId);
        if (dialog && hasActiveAiDialog(dialog)) {
          setHeldMove(change);
          setTakeOverTarget({ ticket: dialog, initialStatusId: change.toColumnId });
          return;
        }
      }
      moveTicket({
        ticketId: change.ticketId,
        sourceStatusId: change.fromColumnId,
        targetStatusId: change.toColumnId,
        afterTicketId: change.afterTicketId,
        beforeTicketId: change.beforeTicketId,
      });
    },
    [moveTicket, statuses, dialogById, toast, setHeldMove],
  );

  const showEmptyState =
    !isLoading &&
    !debouncedSearch &&
    (organizationIds?.length ?? 0) === 0 &&
    (assigneeIds?.length ?? 0) === 0 &&
    (tagIds?.length ?? 0) === 0 &&
    !unreadOnly &&
    (activity?.length ?? 0) === 0 &&
    !statusFilterActive &&
    boardColumns.length > 0 &&
    boardColumns.every(column => column.tickets.length === 0);

  const actions = useMemo(() => emphasizeNewTicketAction(baseActions, showEmptyState), [baseActions, showEmptyState]);

  if (statusesError) {
    return <PageError message={statusesError.message} />;
  }
  if (columnError) {
    return <PageError message={columnError.message} />;
  }

  return (
    <>
      {laneStatuses.map(status => (
        <BoardColumnSubscriber
          key={status.id}
          statusId={status.id}
          params={params}
          onUpdate={onUpdate}
          registerLoadMore={registerLoadMore}
        />
      ))}

      <PageLayout
        title="Tickets"
        actions={actions.length > 0 ? actions : undefined}
        menuActions={menuActions.length > 0 ? menuActions : undefined}
        actionsVariant="menu-primary"
        selector={selector}
        // The board runs on under a floating composer dock (`--composer-dock-inset`, the
        // layout's), its lanes seen beside the composer: `<main>`'s padding by the dock's
        // height is taken back, and each lane keeps its last card clear of it instead.
        className="-mb-[var(--composer-dock-inset,0px)] h-[calc(100%+var(--composer-dock-inset,0px))] px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
        contentClassName="flex min-h-0 flex-col"
      >
        <HeldEmailsNotice className="shrink-0 pb-[var(--spacing-system-l)]" />
        {/* Default rich empty state (no data, no query): search + filters are hidden per the
            Figma data-placeholder-onboarding pattern — only the title bar chrome stays. */}
        {!showEmptyState && (
          <div className="flex flex-col gap-[var(--spacing-system-l)]">
            <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
              <TicketTagFilter
                search={search}
                onSearchChange={onSearchChange}
                tagIds={tagIds ?? []}
                onTagIdsChange={ids => onTagIdsChange?.(ids)}
                filterButton={
                  <Button
                    variant="outline"
                    size="icon"
                    className="content-md:hidden"
                    onClick={() => setMobileFiltersOpen(true)}
                    aria-label="Open filters"
                    leftIcon={<Filter02Icon className="text-ods-text-primary" />}
                  />
                }
              />
            </div>
            {/* Mobile keeps these filters in the modal next to the search input.
                Tablet lays them out two per row, desktop four (the mock's grid) —
                five while an applied status filter leads the row. */}
            <div
              className={cn(
                'hidden gap-[var(--spacing-system-l)] content-md:grid content-md:grid-cols-2',
                statusFilterActive ? 'content-lg:grid-cols-5' : 'content-lg:grid-cols-4',
              )}
            >
              {statusFilterActive && (
                <StatusFilter
                  options={statusFilterOptions}
                  value={activeStatusIds}
                  onChange={ids => onStatusIdsChange?.(ids)}
                  className="col-span-1"
                />
              )}
              <OrganizationFilter
                value={organizationIds ?? []}
                onChange={ids => onOrganizationIdsChange?.(ids)}
                className="col-span-1"
              />
              <AssigneeFilter
                value={assigneeIds ?? []}
                onChange={ids => onAssigneeIdsChange?.(ids)}
                className="col-span-1"
              />
              <ActivityFilter
                value={activity ?? []}
                onChange={values => onActivityChange?.(values)}
                className="col-span-1"
              />
              <CheckboxBlock
                checked={unreadOnly ?? false}
                onCheckedChange={checked => onUnreadOnlyChange?.(checked)}
                label="New Messages Only"
                className="col-span-1"
              />
            </div>
          </div>
        )}

        <TicketsFilterModal
          isOpen={mobileFiltersOpen}
          onClose={() => setMobileFiltersOpen(false)}
          organizationIds={organizationIds ?? []}
          assigneeIds={assigneeIds ?? []}
          unreadOnly={unreadOnly ?? false}
          activity={activity ?? []}
          status={statusFilterActive ? { value: activeStatusIds, options: statusFilterOptions } : undefined}
          onApply={filters => onFiltersChange?.({ ...filters, activity: filters.activity ?? [] })}
        />

        {showEmptyState ? (
          <TicketsEmptyState />
        ) : (
          <div aria-busy={isLoading || movingIds.size > 0} className="-mx-[var(--spacing-system-l)] min-h-0 flex-1">
            <Board
              columns={displayColumns}
              onChange={handleChange}
              onLoadMore={loadMore}
              onArchiveColumn={openArchiveResolvedConfirm}
              getTicketHref={getTicketHref}
              renderAssignSlot={renderAssignSlot}
              onApprove={handleApprove}
              onReject={handleReject}
              collapseStorageKey="tickets-board"
              laneEndInset="var(--composer-dock-inset,0px)"
              className="h-full px-[var(--spacing-system-l)]"
            />
          </div>
        )}
      </PageLayout>
      {ticketsActionsDialog}
      <TakeOverTicketModal target={takeOverTarget} onClose={handleTakeOverClose} onSuccess={handleTakeOverSuccess} />
      <ReopenTicketModal target={reopenTarget} onClose={handleReopenClose} onSuccess={handleReopenSuccess} />
    </>
  );
}
