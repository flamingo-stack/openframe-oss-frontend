'use client';

import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditChainTotalQuery as TotalQueryType } from '@/__generated__/auditChainTotalQuery.graphql';
import type { auditChainTotalSessionsQuery as SessionsQueryType } from '@/__generated__/auditChainTotalSessionsQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import {
  AUDIT_SESSION_START_ACTION,
  type AuditChainRow,
  auditChainCaption,
  auditChainLeftToSessions,
  auditStartedSession,
} from '../../audit/lib/audit-chain';

/**
 * How many events the chain's root started, at any depth (the caption), and the remote sessions started among them: the
 * chain ends at a session's start, so its caption counts without the session's events. Twenty is far past what one
 * chain starts: a session has an approved request of its own.
 */
const auditChainTotalQuery = graphql`
  query auditChainTotalQuery($rootEventId: ID!, $sessionStart: [String!]!) {
    auditEventFilters(filter: { rootEventId: $rootEventId }) {
      filteredCount
    }
    auditEvents(filter: { rootEventId: $rootEventId, actions: $sessionStart }, first: 20) {
      edges {
        node {
          action
          targetId
        }
      }
    }
  }
`;

/** How many of the chain's events are of the sessions started in it. Asked only for a chain that started one. */
const auditChainTotalSessionsQuery = graphql`
  query auditChainTotalSessionsQuery($rootEventId: ID!, $remoteSessionIds: [ID!]!) {
    auditEventFilters(filter: { rootEventId: $rootEventId, remoteSessionIds: $remoteSessionIds }) {
      filteredCount
    }
  }
`;

/** The caption of a chain drawn from its root (the path's top): how many events it draws. */
export function AuditChainTotal({ path }: { path: AuditChainRow[] }) {
  const root = path[0];
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<TotalQueryType>(
    auditChainTotalQuery,
    { rootEventId: root.eventId, sessionStart: [AUDIT_SESSION_START_ACTION] },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const descendants = data.auditEventFilters.filteredCount;
  const startedUnder = data.auditEvents.edges.flatMap(({ node }) => auditStartedSession(node) ?? []);
  const startedByRoot = auditStartedSession(root);
  const sessionIds = startedByRoot ? [startedByRoot, ...startedUnder] : startedUnder;
  if (sessionIds.length === 0) return <Caption descendants={descendants} />;
  return (
    <SessionsTotal
      path={path}
      descendants={descendants}
      sessionIds={sessionIds}
      // The root is outside its own count, so a session it started has its start outside too.
      starts={startedUnder.length}
    />
  );
}

function SessionsTotal({
  path,
  descendants,
  sessionIds,
  starts,
}: {
  path: AuditChainRow[];
  descendants: number;
  sessionIds: string[];
  starts: number;
}) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<SessionsQueryType>(
    auditChainTotalSessionsQuery,
    { rootEventId: path[0].eventId, remoteSessionIds: sessionIds },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const leftToSessions = auditChainLeftToSessions(data.auditEventFilters.filteredCount, starts, path);
  return <Caption descendants={descendants - leftToSessions} />;
}

function Caption({ descendants }: { descendants: number }) {
  return <p className="text-ods-text-secondary text-h6">{auditChainCaption(descendants)}</p>;
}
