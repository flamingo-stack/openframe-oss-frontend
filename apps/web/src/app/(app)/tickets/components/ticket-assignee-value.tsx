'use client';

import {
  type AssigneeDropdownProps,
  type InfoSectionRow,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { isUnmet } from '@/app/components/access/requirement-tooltip';
import { CompactAssigneePicker, type CompactAssigneePickerProps } from './compact-assignee-picker';

/**
 * The ticket's Assigned row (RBAC, CU-17tkuw6b73x). The compact picker is an avatar that says the name only in its list
 * of people, which opens neither without Manage on Tickets nor without View on Users and roles, so there the name is
 * written beside it.
 */
export function ticketAssigneeValue(
  props: AssigneeDropdownProps,
  { manage, people }: Pick<CompactAssigneePickerProps, 'manage' | 'people'>,
): InfoSectionRow['value'] {
  if (!isUnmet(manage) && !isUnmet(people.requires)) return { type: 'assignee', ...props };
  const assignee = props.currentAssignee;
  return {
    type: 'custom',
    content: (
      <>
        {assignee && <TruncateText className={cn(assignee.deleted && 'text-ods-error')}>{assignee.name}</TruncateText>}
        <CompactAssigneePicker {...props} manage={manage} people={people} />
      </>
    ),
  };
}
