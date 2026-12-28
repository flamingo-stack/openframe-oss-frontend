'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { userAccessCell_user$key } from '@/__generated__/userAccessCell_user.graphql';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { userAccess } from './person-access';
import { PersonAccessCell } from './person-access-cell';
import { PersonAccessGridCell } from './person-access-grid-cell';

const userAccessCellFragment = graphql`
  fragment userAccessCell_user on User {
    ...personAccess_user
  }
`;

interface UserAccessCellProps {
  user: userAccessCell_user$key;
  column: 'role' | 'customers';
}

/** A row still being read (a loading scope) has no fragment to read: null, and the cell draws its loading form. */
function useUserAccess(user: userAccessCell_user$key) {
  const data = useFragment(userAccessCellFragment, useLoadingScope() ? null : user);
  const viewer = useCustomerLimit();
  return data ? userAccess(data, viewer) : null;
}

/** ROLE and CUSTOMERS of the users table while roles are drawn. */
export function UserAccessCell({ user, column }: UserAccessCellProps) {
  return <PersonAccessCell access={useUserAccess(user)} column={column} />;
}

export function UserAccessGridCell({ user, column }: UserAccessCellProps) {
  return <PersonAccessGridCell access={useUserAccess(user)} column={column} />;
}
