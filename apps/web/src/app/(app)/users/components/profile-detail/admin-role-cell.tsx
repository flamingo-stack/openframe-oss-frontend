'use client';

import { graphql } from 'react-relay';
import type { adminRoleCellQuery as AdminRoleCellQueryType } from '@/__generated__/adminRoleCellQuery.graphql';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { adminRoleValue } from '../../utils/person-presentation';

/**
 * The admin roles below the top one are a live read at the provider (a few calls): asked apart, so that a slow or a
 * failed one costs this cell and nothing else.
 */
const adminRoleCellQuery = graphql`
  query adminRoleCellQuery($id: ID!, $list: Boolean!) {
    directoryAccount(id: $id) @include(if: $list) {
      id
      details {
        otherAdminRoles
      }
    }
  }
`;

interface AdminRoleCellProps {
  accountId: string;
  source: string;
  /** The top admin role, as OpenFrame stores it. */
  topAdmin: string;
}

/** Admin Role of a directory account: a bar until the provider answers. */
export function AdminRoleCell({ accountId, source, topAdmin }: AdminRoleCellProps) {
  const { data, isLoading } = useNonSuspendingQuery<AdminRoleCellQueryType>(adminRoleCellQuery, {
    id: accountId,
    list: true,
  });
  return (
    <InfoCell
      label="Admin Role"
      loading={isLoading}
      value={adminRoleValue(topAdmin, source, data.directoryAccount?.details)}
    />
  );
}
