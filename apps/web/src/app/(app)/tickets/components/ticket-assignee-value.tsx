'use client';

import {
  type ActionRequirement,
  AssigneeDropdown,
  type AssigneeDropdownProps,
  type InfoSectionRow,
  unmetRequirement,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { RequirementFieldset } from '@/app/components/access/requirement-fieldset';

/**
 * The ticket's Assigned row (RBAC, CU-17tkuw6b73x): the lib's picker takes no `disabled`, so without Manage on Tickets
 * it is drawn in a disabled fieldset, with the reason.
 */
export function ticketAssigneeValue(
  props: AssigneeDropdownProps,
  requires: ActionRequirement,
): InfoSectionRow['value'] {
  if (!unmetRequirement(requires)) return { type: 'assignee', ...props };
  return {
    type: 'custom',
    content: (
      <RequirementFieldset requires={requires}>
        <AssigneeDropdown variant="compact" {...props} />
      </RequirementFieldset>
    ),
  };
}
