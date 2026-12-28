'use client';

import type { BoardTicket } from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  type ActionRequirement,
  AssigneeDropdown,
  unmetRequirement,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { memo } from 'react';
import { RequirementFieldset } from '@/app/components/access/requirement-fieldset';
import type { PeopleAccess } from '@/app/hooks/use-people-access';
import { useAssignTicket } from '../hooks/use-assign-ticket';
import { useAssigneeOptionsWith } from '../hooks/use-assignee-options';

interface BoardAssigneePickerProps {
  ticket: BoardTicket;
  /** Manage on Tickets (RBAC): unmet, the picker is drawn disabled with the reason. */
  requires: ActionRequirement;
  /** The access to people, read once by the board: without it there is nobody to list, and the picker says so. */
  people: PeopleAccess;
}

/** Memoized: this sits in every card, and a board update re-renders the lanes. */
export const BoardAssigneePicker = memo(function BoardAssigneePickerImpl({
  ticket,
  requires,
  people,
}: BoardAssigneePickerProps) {
  const { options, isLoading, onSearchChange } = useAssigneeOptionsWith(people);
  const assign = useAssignTicket();
  const assignee = ticket.assignees?.[0];

  return (
    <RequirementFieldset requires={unmetRequirement(requires, people.requires)}>
      <AssigneeDropdown
        variant="compact"
        currentAssignee={
          assignee
            ? {
                id: assignee.id,
                name: assignee.name ?? assignee.initials ?? assignee.id,
                avatarSrc: assignee.avatarUrl,
                deleted: assignee.deleted,
              }
            : undefined
        }
        options={options}
        isLoading={isLoading}
        onSearchChange={onSearchChange}
        isPending={assign.isPending}
        onAssign={userId => assign.mutate({ ticketId: ticket.id, assigneeId: userId })}
      />
    </RequirementFieldset>
  );
});
BoardAssigneePicker.displayName = 'BoardAssigneePicker';
