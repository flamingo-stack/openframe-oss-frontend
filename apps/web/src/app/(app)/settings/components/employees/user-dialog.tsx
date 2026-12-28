'use client';

import { graphql, useFragment } from 'react-relay';
import type { userDialog_user$key } from '@/__generated__/userDialog_user.graphql';
import { ConfirmDeleteUserModal } from '../employee-details/confirm-delete-user-modal';
import { ChangeAccessModal } from './change-access-modal';
import type { UserAction } from './user-actions-cell';

const userDialogFragment = graphql`
  fragment userDialog_user on User {
    ...changeAccessModal_user
    ...confirmDeleteUserModal_user
  }
`;

interface UserDialogProps {
  user: userDialog_user$key;
  kind: UserAction;
  isOpen: boolean;
  onClose: () => void;
}

/** The dialog a user's row action opens; the list stays under it. */
export function UserDialog({ user, kind, isOpen, onClose }: UserDialogProps) {
  const data = useFragment(userDialogFragment, user);
  if (kind === 'access') return <ChangeAccessModal user={data} isOpen={isOpen} onClose={onClose} />;
  return <ConfirmDeleteUserModal user={data} isOpen={isOpen} onClose={onClose} />;
}
