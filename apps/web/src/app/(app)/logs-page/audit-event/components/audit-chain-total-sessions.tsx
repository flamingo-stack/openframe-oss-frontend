'use client';

import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditChainTotalSessionsQuery as SessionsQueryType } from '@/__generated__/auditChainTotalSessionsQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { type AuditChainRow, auditChainLeftToSessions } from '../../audit/lib/audit-chain';
import { AuditChainCaption } from './audit-chain-caption';

/** How many of the chain's events are of the sessions started in it. Asked only for a chain that started one. */
const auditChainTotalSessionsQuery = graphql`
  query auditChainTotalSessionsQuery($rootEventId: ID!, $remoteSessionIds: [ID!]!) {
    auditEventFilters(filter: { rootEventId: $rootEventId, remoteSessionIds: $remoteSessionIds }) {
      filteredCount
    }
  }
`;

interface AuditChainTotalSessionsProps {
  path: AuditChainRow[];
  /** Every event under the chain's root, those of its sessions among them. */
  descendants: number;
  sessionIds: string[];
  /** How many of the sessions' starts are under the root. */
  starts: number;
}

/** The caption of a chain that started remote sessions: without the events their own lists show. */
export function AuditChainTotalSessions({ path, descendants, sessionIds, starts }: AuditChainTotalSessionsProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<SessionsQueryType>(
    auditChainTotalSessionsQuery,
    { rootEventId: path[0].eventId, remoteSessionIds: sessionIds },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const leftToSessions = auditChainLeftToSessions(data.auditEventFilters.filteredCount, starts, path);
  return <AuditChainCaption descendants={descendants - leftToSessions} />;
}
