'use client';

import { PenEditIcon, TrashIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  ActionsMenuDropdown,
  type ActionsMenuItem,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { userActionsCell_user$key } from '@/__generated__/userActionsCell_user.graphql';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { rawIdOf } from '@/lib/relay-id';
import { useAccessActionLabel, userActionRequirements } from './user-action-requirements';

const userActionsCellFragment = graphql`
  fragment userActionsCell_user on User {
    id
    ...userActionRequirements_user
  }
`;

export type UserAction = 'access' | 'delete';

interface UserActionsCellProps {
  user: userActionsCell_user$key;
  /** The table opens the dialog (`useRowDialog`). */
  onAction: (action: UserAction) => void;
}

/**
 * What may be done to a person from the list: an action the backend would refuse is drawn disabled with its reason. A
 * person's own row has no Delete: their account is deleted from their own page.
 */
export function UserActionsCell({ user, onAction }: UserActionsCellProps) {
  // A row still being read (a loading scope) has no fragment to read: the trigger is drawn for real and inert.
  const data = useFragment(userActionsCellFragment, useLoadingScope() ? null : user);
  const ownId = useAuthStore(state => state.user?.id);
  const accessLabel = useAccessActionLabel();

  const items: ActionsMenuItem[] = [];
  if (data) {
    const requires = userActionRequirements(data);
    items.push({
      id: 'access',
      label: accessLabel,
      icon: <PenEditIcon className="h-6 w-6 text-ods-text-secondary" />,
      requires: requires.changeAccess,
      onClick: () => onAction('access'),
    });
    if (rawIdOf(data.id) !== ownId) {
      items.push({
        id: 'delete',
        label: 'Delete',
        // No color class: `danger` paints label and icon via currentColor.
        icon: <TrashIcon className="h-6 w-6" />,
        danger: true,
        requires: requires.remove,
        onClick: () => onAction('delete'),
      });
    }
  }

  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <ActionsMenuDropdown groups={items.length > 0 ? [{ items }] : []} />
    </div>
  );
}
