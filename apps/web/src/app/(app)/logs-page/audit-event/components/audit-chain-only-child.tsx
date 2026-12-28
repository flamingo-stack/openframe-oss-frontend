'use client';

import type { ReactNode } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditChainOnlyChildQuery as OnlyChildQueryType } from '@/__generated__/auditChainOnlyChildQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import type { AuditChainRow } from '../../audit/lib/audit-chain';
import { readAuditChainEvent } from './audit-chain-fields';

/** The one child of an event below the path (its level nests straight down). */
const auditChainOnlyChildQuery = graphql`
  query auditChainOnlyChildQuery($parentEventId: ID!) {
    auditEvents(filter: { parentEventId: $parentEventId }, direction: ASC, first: 1) {
      edges {
        node {
          ...auditChainFields_event
        }
      }
    }
  }
`;

/**
 * The one child of an event below the path, read, then drawn by `renderChild` (the tree's node, with the levels under
 * it).
 */
export function AuditChainOnlyChild({
  parentEventId,
  renderChild,
}: {
  parentEventId: string;
  renderChild: (row: AuditChainRow) => ReactNode;
}) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<OnlyChildQueryType>(
    auditChainOnlyChildQuery,
    { parentEventId },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const node = data.auditEvents.edges[0]?.node;
  // The count said one, the read found none (it left the 92 days in between): nothing to draw.
  if (!node) return null;
  return renderChild(readAuditChainEvent(node));
}
