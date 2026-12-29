'use client';

import { UserMinusIcon, UserPlusIcon, UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  ActionsMenuDropdown,
  type AssigneeDropdownProps,
  Button,
  SquareAvatar,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactElement, useId } from 'react';
import { DeletedUserAvatar } from '@/app/components/shared/deleted-user';
import type { AvatarOption } from '../hooks/use-ticket-options';
import { assignOthersReason } from './assign-others-reason';

type CurrentAssignee = AssigneeDropdownProps['currentAssignee'];

/** The trigger of the lib's compact picker (`AssigneeDropdown`), which draws it only over its own list. */
function compactTrigger(assignee: CurrentAssignee, describedBy: string): ReactElement {
  if (!assignee) {
    return (
      <Button
        variant="transparent"
        size="icon-sm"
        type="button"
        aria-label="Assign user"
        aria-describedby={describedBy}
        className="shrink-0"
      >
        <UserPlusIcon />
      </Button>
    );
  }
  return (
    <Button
      variant="card"
      type="button"
      aria-label="Change assignee"
      aria-describedby={describedBy}
      className="w-auto shrink-0"
    >
      {assignee.deleted ? (
        <DeletedUserAvatar size="sm" accessibleLabel={`Deleted user: ${assignee.name}`} />
      ) : (
        <SquareAvatar
          src={assignee.avatarSrc}
          alt={assignee.name}
          fallback={assignee.name || 'User'}
          size="sm"
          variant="round"
        />
      )}
    </Button>
  );
}

interface SelfAssignMenuProps {
  currentAssignee?: CurrentAssignee;
  /** The signed-in person, from `useAssigneeOptions`. */
  me: AvatarOption;
  /** Why nobody else can be chosen. */
  requires: ActionRequirement;
  isPending?: boolean;
  onAssign: (userId: string | null) => void;
  /** The host's own trigger: a button described by that id. Default: the lib's compact one. */
  renderTrigger?: (describedBy: string) => ReactElement;
  align?: 'start' | 'end';
}

/**
 * The assignee picker of a person who may assign and may not list people (no View on Users and roles, RBAC,
 * CU-17tkuw6b73x): who holds the record, taking it or giving one's own back, and why nobody else can be chosen. The lib's
 * picker is a list of people with no row for a reason, so this is a menu under the same trigger.
 */
export function SelfAssignMenu({
  currentAssignee,
  me,
  requires,
  isPending = false,
  onAssign,
  renderTrigger = describedBy => compactTrigger(currentAssignee, describedBy),
  align = 'end',
}: SelfAssignMenuProps) {
  const descriptionId = useId();
  const mine = currentAssignee?.id === me.value;
  const holder = currentAssignee ? `Assigned to ${currentAssignee.name}` : 'Unassigned';

  return (
    <>
      <ActionsMenuDropdown
        align={align}
        header={
          <div className="px-[var(--spacing-system-sf)] py-[var(--spacing-system-xsf)]">
            <TruncateText variant="h6" tone="secondary">
              {holder}
            </TruncateText>
          </div>
        }
        groups={[
          {
            items: [
              {
                id: 'self',
                label: mine ? 'Unassign me' : 'Assign to me',
                icon: mine ? <UserMinusIcon /> : <UserPlusIcon />,
                disabled: isPending,
                onClick: () => onAssign(mine ? null : me.value),
              },
              { id: 'others', label: 'Assign to someone else', icon: <UsersIcon />, requires },
            ],
          },
        ]}
        customTrigger={renderTrigger(descriptionId)}
      />
      {/* The menu's keys skip the disabled row, so the trigger says the reason too. */}
      <span id={descriptionId} hidden>
        {`${holder}. ${assignOthersReason(requires)}`}
      </span>
    </>
  );
}
