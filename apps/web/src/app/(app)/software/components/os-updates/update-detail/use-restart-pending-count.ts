'use client';

import { graphql } from 'react-relay';
import type { useRestartPendingCountQuery as RestartPendingCountQueryType } from '@/__generated__/useRestartPendingCountQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { OsUpdateOnDeviceStatus } from '@/generated/schema-enums';

const restartPendingCountQuery = graphql`
  query useRestartPendingCountQuery($osUpdateId: ID!, $list: Boolean!) {
    osUpdateDeviceFilters(osUpdateId: $osUpdateId) @include(if: $list) {
      statuses {
        value
        count
      }
    }
  }
`;

/** How many of an update's pending devices have it installed and only wait for a restart; 0 until it is known. */
export function useRestartPendingCount(osUpdateId: string, enabled: boolean): { count: number; isLoading: boolean } {
  const { data, isLoading } = useNonSuspendingQuery<RestartPendingCountQueryType>(
    restartPendingCountQuery,
    { osUpdateId, list: true },
    enabled,
  );
  const statuses = data.osUpdateDeviceFilters?.statuses ?? [];
  const count = statuses.find(status => status.value === OsUpdateOnDeviceStatus.RESTART_PENDING)?.count ?? 0;
  return { count, isLoading };
}
