'use client';

import { graphql } from 'react-relay';
import type { useDefaultAccessQuery } from '@/__generated__/useDefaultAccessQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';

const defaultAccessQuery = graphql`
  query useDefaultAccessQuery($list: Boolean!) {
    defaultAccess @include(if: $list) {
      preset
      applies
    }
  }
`;

/**
 * The access an invitation gets when it names no role, asked for at each opening of the form. Null until it is answered
 * and after a failed read: the default can still be given, only not named.
 */
export function useDefaultAccess() {
  const { data, isLoading, refetch } = useNonSuspendingQuery<useDefaultAccessQuery>(
    defaultAccessQuery,
    { list: true },
    true,
    'network-only',
  );
  return {
    defaultAccess: data.defaultAccess ?? null,
    isLoading,
    /** Asks again; a failure leaves what was read before. */
    refetch: () => refetch().catch(() => undefined),
  };
}
