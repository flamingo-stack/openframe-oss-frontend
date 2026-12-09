'use client';

import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditChainTotalQuery as TotalQueryType } from '@/__generated__/auditChainTotalQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { auditChainCaption } from '../../audit/lib/audit-chain';

/** How many events the chain's root started, at any depth (the caption). A facet read: it writes no view event. */
const auditChainTotalQuery = graphql`
  query auditChainTotalQuery($rootEventId: ID!) {
    auditEventFilters(filter: { rootEventId: $rootEventId }) {
      filteredCount
    }
  }
`;

/** The caption of a chain drawn from its root: how many events the root started. */
export function AuditChainTotal({ rootEventId }: { rootEventId: string }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<TotalQueryType>(
    auditChainTotalQuery,
    { rootEventId },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  return <p className="text-ods-text-secondary text-h6">{auditChainCaption(data.auditEventFilters.filteredCount)}</p>;
}
