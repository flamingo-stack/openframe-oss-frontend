'use client';

import {
  type ActionRequirement,
  AssigneeDropdown,
  type AssigneeDropdownProps,
  type InfoSectionRow,
  TruncateText,
  unmetRequirement,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { RequirementFieldset } from '@/app/components/access/requirement-fieldset';

/**
 * The ticket's Assigned row (RBAC, CU-17tkuw6b73x): the lib's picker takes no `disabled`, so without Manage on Tickets,
 * or View on Users and roles to list anyone, it is drawn in a disabled fieldset, with the reason. The compact picker is an
 * avatar that says the name only in its list, which does not open here, so the name is written beside it.
 */
export function ticketAssigneeValue(
  props: AssigneeDropdownProps,
  ...requirements: Array<ActionRequirement | undefined>
): InfoSectionRow['value'] {
  const requires = unmetRequirement(...requirements);
  if (!requires) return { type: 'assignee', ...props };
  const assignee = props.currentAssignee;
  return {
    type: 'custom',
    content: (
      <>
        {assignee && <TruncateText className={cn(assignee.deleted && 'text-ods-error')}>{assignee.name}</TruncateText>}
        <RequirementFieldset requires={requires} className="shrink-0">
          <AssigneeDropdown variant="compact" {...props} />
        </RequirementFieldset>
      </>
    ),
  };
}
