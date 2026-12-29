'use client';

import {
  type ActionRequirement,
  AssigneeDropdown,
  type AssigneeDropdownProps,
  unmetRequirement,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { RequirementFieldset } from '@/app/components/access/requirement-fieldset';
import { isUnmet } from '@/app/components/access/requirement-tooltip';
import type { AvatarOption } from '../hooks/use-ticket-options';
import { SelfAssignMenu } from './self-assign-menu';

export interface CompactAssigneePickerProps extends Omit<AssigneeDropdownProps, 'variant' | 'className'> {
  /** Manage on the record's area: unmet, the picker is drawn disabled with the reason. */
  manage: ActionRequirement;
  /** From `useAssigneeOptions`: whether the people can be listed, and the signed-in person where they cannot. */
  people: { requires: ActionRequirement; me: AvatarOption | null };
}

/**
 * The avatar that assigns a ticket or an incident, by what the person may do (RBAC, CU-17tkuw6b73x): the lib's picker;
 * without View on Users and roles, the menu that still gives them the record; without Manage, the picker disabled with
 * the reason (it takes no `disabled`, so a disabled fieldset draws it so).
 */
export function CompactAssigneePicker({ manage, people, ...picker }: CompactAssigneePickerProps) {
  const { requires, me } = people;
  const onlyMe = isUnmet(requires) ? me : null;
  // An intercepted trigger (a record still being read) opens nothing, in either form.
  if (onlyMe && !isUnmet(manage) && !picker.onTriggerClick) {
    return (
      <SelfAssignMenu
        currentAssignee={picker.currentAssignee}
        me={onlyMe}
        requires={requires}
        isPending={picker.isPending}
        onAssign={picker.onAssign}
      />
    );
  }
  return (
    <RequirementFieldset requires={unmetRequirement(manage, onlyMe ? undefined : requires)} className="shrink-0">
      <AssigneeDropdown variant="compact" {...picker} />
    </RequirementFieldset>
  );
}
