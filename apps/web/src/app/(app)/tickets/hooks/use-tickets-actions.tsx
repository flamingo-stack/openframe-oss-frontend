'use client';

import {
  BoxArchiveIcon,
  CheckCircleIcon,
  PenEditIcon,
  PlusCircleIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type {
  ActionsMenuGroup,
  ActionsMenuItem,
  PageActionButton,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGenerateWithAiAction } from '@/app/(app)/mingo/hooks/use-generate-with-ai-action';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { formatCount } from '@/lib/format-number';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { DIALOG_INTENT } from '../constants';
import { type ArchiveResolvedFilter, useArchiveResolvedMutation } from './use-archive-resolved-mutation';
import { useResolvedCount } from './use-resolved-count';
import { useTicketStatistics } from './use-ticket-statistics';

interface UseTicketsActionsParams {
  isLoading: boolean;
  enabled?: boolean;
  /**
   * The Resolved status, while the list on screen shows it. Without it (a status filter that leaves Resolved out, the
   * statuses not read yet) there is nothing on screen to archive, and it is not offered.
   */
  resolvedStatusId?: string;
  /** Every filter the list on screen is read with, but the search: the archive takes these tickets and no others. */
  filter?: ArchiveResolvedFilter;
  /** There is text in the search box. The archive request takes no search, so it would take more than the list shows. */
  isSearching?: boolean;
  /** The Resolved lane's total: an empty lane offers no archive. The dialog reads a number of its own. */
  laneTotal?: number;
}

const NO_FILTER: ArchiveResolvedFilter = {};
const CLEAR_THE_SEARCH = { met: false, reason: 'Clear the search to archive resolved tickets' };

/** What the dialog says it will do; `count` is `undefined` until it is read. */
function archiveDescription(count: number | undefined, failed: boolean): string {
  if (failed) return 'Could not count the resolved tickets, so none can be archived now. Close this and try again.';
  if (count === undefined) return 'Counting the resolved tickets…';
  if (count === 0) return 'No resolved tickets match the current filters.';
  return `This will archive ${pluralize(count, 'resolved ticket')}. ${count === 1 ? 'It' : 'They'} will be moved to the Tickets Archive but can be restored later.`;
}

/**
 * Promote the "New Ticket" action to the accent (yellow) variant while the page
 * shows its empty state, so the primary CTA stands out. Re-colors the icon to the
 * on-accent token to match. No-op when `emphasize` is false (keeps the outline).
 */
export function emphasizeNewTicketAction(actions: PageActionButton[], emphasize: boolean): PageActionButton[] {
  if (!emphasize) return actions;
  return actions.map(action =>
    action.label === 'New Ticket'
      ? {
          ...action,
          variant: 'accent',
          icon: <span className="inline-flex [&_svg]:!text-ods-text-on-accent">{action.icon}</span>,
        }
      : action,
  );
}

/**
 * The Tickets list's and board's header actions: New Ticket (with Generate with AI), Edit Statuses and Archive Resolved
 * Tickets. Each changes tickets, so each needs Manage on Tickets (RBAC): without it they are drawn disabled with the
 * reason. `manageTickets` is that requirement, for the board's own changes (drag, assign, a lane's archive).
 *
 * Archive Resolved archives what its dialog states: the number is read by the archive's own filter when the dialog opens
 * and once more at the confirmation, since a ticket resolved in between would go with the others unseen.
 */
export function useTicketsActions({
  isLoading,
  enabled = true,
  resolvedStatusId,
  filter = NO_FILTER,
  isSearching = false,
  laneTotal,
}: UseTicketsActionsParams) {
  const router = useRouter();
  const { toast } = useToast();
  const archiveResolvedMutation = useArchiveResolvedMutation();
  const { resolvedCount: tenantTotal } = useTicketStatistics({ enabled });
  // A search empties the lane too, and the row stays to say why it is off.
  const hasResolved = resolvedStatusId !== undefined && (isSearching ? tenantTotal : (laneTotal ?? tenantTotal)) > 0;
  const [isArchiveConfirmOpen, setIsArchiveConfirmOpen] = useState(false);
  const [opening, setOpening] = useState(0);
  // The list went under a search or left Resolved out behind the open dialog (the browser's Back).
  if (isArchiveConfirmOpen && (isSearching || resolvedStatusId === undefined)) setIsArchiveConfirmOpen(false);
  const count = useResolvedCount({ resolvedStatusId, filter, opening, enabled: isArchiveConfirmOpen });
  const manageTickets = usePermissionRequirement('TICKETS_MANAGE');

  // Closing the dialog while the number is read again calls the archive off: the confirmation asks which opening is on
  // screen once the number is there.
  const openingOnScreen = useRef<number | undefined>(undefined);
  useEffect(() => {
    openingOnScreen.current = isArchiveConfirmOpen ? opening : undefined;
    return () => {
      openingOnScreen.current = undefined;
    };
  }, [isArchiveConfirmOpen, opening]);

  const handleNewTicket = useCallback(() => {
    router.push(routes.tickets.new());
  }, [router]);

  const handleArchiveConfirm = async () => {
    const stated = count.data;
    const { data: found, isSuccess } = await count.refetch();
    if (openingOnScreen.current !== opening) return;
    // Could not be read, or none is left: the dialog says so.
    if (!isSuccess || stated === undefined || found === 0) return;
    if (found > stated) {
      toast({
        title: 'More tickets were resolved',
        description: `${pluralize(found, 'ticket')} would be archived now, not ${formatCount(stated)}. Confirm again to archive them.`,
        variant: 'warning',
      });
      return;
    }
    archiveResolvedMutation.mutate(filter, { onSuccess: () => setIsArchiveConfirmOpen(false) });
  };

  const openArchiveResolvedConfirm = useCallback(() => {
    setOpening(previous => previous + 1);
    setIsArchiveConfirmOpen(true);
  }, []);
  const canArchiveResolved =
    manageTickets.met && hasResolved && !isSearching && !archiveResolvedMutation.isPending && !isLoading;

  const generateWithAi = useGenerateWithAiAction(DIALOG_INTENT.CREATE_TICKET, manageTickets);
  const actions = useMemo<PageActionButton[]>(() => {
    if (!enabled) return [];
    return [
      {
        label: 'New Ticket',
        onClick: handleNewTicket,
        variant: 'outline',
        icon: <PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />,
        iconAction: generateWithAi,
        requires: manageTickets,
      },
    ];
  }, [enabled, handleNewTicket, generateWithAi, manageTickets]);

  const menuActions = useMemo<ActionsMenuGroup[]>(() => {
    if (!enabled) return [];
    const items: ActionsMenuItem[] = [];
    items.push({
      id: 'edit-statuses',
      label: 'Edit Statuses',
      icon: <PenEditIcon className="text-ods-text-secondary" />,
      href: routes.tickets.statuses,
      requires: manageTickets,
    });
    items.push({
      id: 'tickets-archive',
      label: 'Tickets Archive',
      icon: <BoxArchiveIcon className="text-ods-text-secondary" />,
      href: routes.tickets.archive,
    });
    if (hasResolved) {
      items.push({
        id: 'archive-resolved',
        label: 'Archive Resolved Tickets',
        icon: <CheckCircleIcon className="text-ods-text-secondary" />,
        onClick: openArchiveResolvedConfirm,
        disabled: archiveResolvedMutation.isPending || isLoading,
        requires: manageTickets.met && isSearching ? CLEAR_THE_SEARCH : manageTickets,
      });
    }
    return [{ items }];
  }, [
    enabled,
    hasResolved,
    isSearching,
    archiveResolvedMutation.isPending,
    isLoading,
    openArchiveResolvedConfirm,
    manageTickets,
  ]);

  const dialog: ReactNode = (
    <ConfirmDialog
      open={isArchiveConfirmOpen}
      onOpenChange={open => {
        if (!open) setIsArchiveConfirmOpen(false);
      }}
      title="Archive Resolved Tickets"
      description={<span aria-live="polite">{archiveDescription(count.data, count.isError)}</span>}
      confirmLabel="Archive Tickets"
      pendingLabel="Archiving..."
      variant="destructive"
      // The number is read again at the confirmation: it stays on screen, and the button shows the wait.
      isPending={archiveResolvedMutation.isPending || (count.isFetching && count.data !== undefined)}
      onConfirm={count.data && !count.isError ? handleArchiveConfirm : undefined}
    />
  );

  return { actions, menuActions, dialog, canArchiveResolved, openArchiveResolvedConfirm, manageTickets };
}
