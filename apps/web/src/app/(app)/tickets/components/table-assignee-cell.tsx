'use client';

import { UserPlusIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  SearchableSelect,
  type SearchableSelectOption,
  SquareAvatar,
  unmetRequirement,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { memo, useMemo } from 'react';
import { RequirementFieldset } from '@/app/components/access/requirement-fieldset';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useAssignTicket } from '../hooks/use-assign-ticket';
import { useAssigneeOptions } from '../hooks/use-assignee-options';
import { SelfAssignMenu } from './self-assign-menu';

interface UnassignedTicketCellProps {
  ticketId: string;
  /**
   * Offers the assign dropdown. Off for archived rows and for tickets the AI
   * is still working — there assignment is a take-over and stays on the details
   * page, which runs that flow.
   */
  interactive: boolean;
}

/** The ghost avatar + "Unassigned" label the mock puts in the ASSIGNED column. */
function UnassignedFace({ interactive }: { interactive?: boolean }) {
  return (
    <>
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-full border border-ods-border text-ods-text-secondary',
          interactive && 'transition-colors group-hover:border-ods-accent group-hover:text-ods-accent',
        )}
      >
        <UserPlusIcon className="size-4" />
      </span>
      <span className="truncate text-ods-text-secondary text-h4">Unassigned</span>
    </>
  );
}

/**
 * The ASSIGNED cell for a ticket nobody owns yet: "Unassigned" with the ghost
 * avatar, and (when `interactive`) the same assign dropdown the board card
 * offers — one first assignment from the list. Re-assigning an owned ticket is
 * deliberately NOT offered here; that lives on the ticket details page. Without
 * View on Users and roles (RBAC) nobody can be listed, and the menu under the same
 * trigger offers oneself; without Manage on Tickets the trigger is disabled with the
 * reason. Read here, in the cell, so every table the shared ticket columns draw gets it.
 *
 * Memoized: one per unassigned row, re-rendered on every table update.
 */
export const UnassignedTicketCell = memo(function UnassignedTicketCellImpl({
  ticketId,
  interactive,
}: UnassignedTicketCellProps) {
  const manageTickets = usePermissionRequirement('TICKETS_MANAGE');
  // Searched on the server; an unsearched page is served from the Relay store after the first cell.
  const { options, isLoading, onSearchChange, requires, me } = useAssigneeOptions({
    enabled: interactive && manageTickets.met,
  });
  const unmet = unmetRequirement(manageTickets, me ? undefined : requires);
  const assign = useAssignTicket();

  const selectOptions = useMemo<SearchableSelectOption[]>(
    () =>
      options.map(option => ({
        value: String(option.value),
        label: option.label,
        icon: (
          <SquareAvatar
            src={option.imageUrl}
            alt={option.label}
            fallback={option.label}
            size="sm"
            variant="round"
            className="h-6 w-6 shrink-0"
          />
        ),
      })),
    [options],
  );

  if (!interactive) {
    return (
      <div className="flex min-w-0 items-center gap-2">
        <UnassignedFace />
      </div>
    );
  }

  const trigger = (describedBy?: string) => (
    <button
      type="button"
      aria-label="Assign user"
      aria-describedby={describedBy}
      className="group flex min-w-0 cursor-pointer items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ods-focus disabled:cursor-not-allowed"
    >
      <UnassignedFace interactive={!unmet} />
    </button>
  );

  if (me && !unmet) {
    return (
      <div data-no-row-click className="pointer-events-auto">
        <SelfAssignMenu
          me={me}
          requires={requires}
          isPending={assign.isPending}
          onAssign={userId => assign.mutate({ ticketId, assigneeId: userId })}
          renderTrigger={trigger}
          align="start"
        />
      </div>
    );
  }

  return (
    // The rows are links; the picker region opts out of row navigation.
    <div data-no-row-click className="pointer-events-auto">
      <RequirementFieldset requires={unmet}>
        <SearchableSelect
          options={selectOptions}
          value={null}
          onValueChange={userId => assign.mutate({ ticketId, assigneeId: userId })}
          searchPlaceholder="Search users..."
          emptyText="No users found"
          isLoading={isLoading}
          onSearchChange={onSearchChange}
          align="start"
          contentClassName="w-72"
          trigger={trigger()}
        />
      </RequirementFieldset>
    </div>
  );
});
UnassignedTicketCell.displayName = 'UnassignedTicketCell';
