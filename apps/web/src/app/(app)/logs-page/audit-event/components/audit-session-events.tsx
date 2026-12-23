'use client';

import { useDeferredValue, useState } from 'react';
import { graphql, useLazyLoadQuery, usePaginationFragment } from 'react-relay';
import type { auditSessionEvents_rows$key } from '@/__generated__/auditSessionEvents_rows.graphql';
import type { auditSessionEventsQuery as SessionEventsQueryType } from '@/__generated__/auditSessionEventsQuery.graphql';
import type { auditSessionEventsRowsPaginationQuery as RowsPaginationQueryType } from '@/__generated__/auditSessionEventsRowsPaginationQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import {
  AUDIT_CHAIN_BLOCK_PAGE_SIZE,
  type AuditChainRow,
  type AuditChainTab,
  auditChainOutcomeCounts,
  auditChainRowsLeft,
  auditChainTabOutcomes,
  auditSessionCaption,
  auditSessionOutcomeCounts,
  auditSessionTabHoldsStart,
  auditStartedSession,
} from '../../audit/lib/audit-chain';
import { readAuditChainEvent } from './audit-chain-fields';
import { AuditChainRailRow } from './audit-chain-rail-row';
import type { ChainContext } from './audit-chain-row-frame';
import { AuditNoRows } from './audit-no-rows';
import { AuditOutcomeRows } from './audit-outcome-rows';
import { AuditReadBlock } from './audit-read-block';

/** A session's outcome counts, and the tab's first page, oldest first. */
const auditSessionEventsQuery = graphql`
  query auditSessionEventsQuery($remoteSessionIds: [ID!]!, $outcomes: [AuditOutcome!], $first: Int!) {
    auditEventFilters(filter: { remoteSessionIds: $remoteSessionIds }) {
      filteredCount
      outcomes {
        value
        count
      }
    }
    ...auditSessionEvents_rows @arguments(remoteSessionIds: $remoteSessionIds, outcomes: $outcomes, first: $first)
  }
`;

const sessionRowsFragment = graphql`
  fragment auditSessionEvents_rows on Query
  @refetchable(queryName: "auditSessionEventsRowsPaginationQuery")
  @argumentDefinitions(
    remoteSessionIds: { type: "[ID!]!" }
    outcomes: { type: "[AuditOutcome!]" }
    first: { type: "Int", defaultValue: 5 }
    after: { type: "String" }
  ) {
    auditEvents(
      filter: { remoteSessionIds: $remoteSessionIds, outcomes: $outcomes }
      direction: ASC
      first: $first
      after: $after
    ) @connection(key: "auditSessionEvents_auditEvents") {
      edges {
        node {
          ...auditChainFields_event
        }
      }
    }
  }
`;

const SESSION_EVENTS_ERROR_MESSAGE = "Couldn't load the session's events.";
/** A short session while it is read: the tabs, then an event inside it and its end. */
const SESSION_EVENTS_SKELETON_LINES = 4;

/**
 * "Session events", on the page of a remote session's start: every other event of the session, those about it (its end,
 * a ticket linked, its recording played) and those done inside it on the device. Most have no parent to put them in the
 * chain, so the session is what lists them. Left out for any other event.
 */
export function AuditSessionEventsSection({ open }: { open: AuditChainRow }) {
  const sessionId = auditStartedSession(open);
  if (!sessionId) return null;
  return (
    <AuditReadBlock
      title="Session events"
      label="AuditSessionEvents"
      eventId={open.eventId}
      loadingLabel="Loading the session's events"
      errorMessage={SESSION_EVENTS_ERROR_MESSAGE}
      skeletonLines={SESSION_EVENTS_SKELETON_LINES}
    >
      <AuditSessionEvents open={open} sessionId={sessionId} />
    </AuditReadBlock>
  );
}

/**
 * The session's events, oldest first, without its start: the open event, which the filter answers with the rest (the
 * session is its target), so a page that holds it is read one row longer.
 */
function AuditSessionEvents({ open, sessionId }: { open: AuditChainRow; sessionId: string }) {
  const [tab, setTab] = useState<AuditChainTab>('ALL');
  const shownTab = useDeferredValue(tab);
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<SessionEventsQueryType>(
    auditSessionEventsQuery,
    {
      remoteSessionIds: [sessionId],
      outcomes: auditChainTabOutcomes(shownTab),
      first: AUDIT_CHAIN_BLOCK_PAGE_SIZE + (auditSessionTabHoldsStart(shownTab, open.outcome) ? 1 : 0),
    },
    { fetchPolicy: 'store-or-network', fetchKey: retryKey },
  );
  const {
    data: page,
    loadNext,
    hasNext,
    isLoadingNext,
  } = usePaginationFragment<RowsPaginationQueryType, auditSessionEvents_rows$key>(sessionRowsFragment, data);
  const facets = data.auditEventFilters;
  const counts = auditSessionOutcomeCounts(
    auditChainOutcomeCounts(
      facets.filteredCount,
      facets.outcomes.map(({ value, count }) => ({ value, count })),
    ),
    open.outcome,
  );
  if (counts.ALL === 0) return <p className="text-ods-text-secondary text-h6">No other events in this session.</p>;

  const rows = page.auditEvents.edges
    .map(edge => readAuditChainEvent(edge.node))
    .filter(row => row.eventId !== open.eventId);
  const context: ChainContext = { openId: open.eventId, reference: open.occurredAt, path: [] };
  return (
    <div className="flex flex-col gap-[var(--spacing-system-s)]">
      <p className="text-ods-text-secondary text-h6">{auditSessionCaption(counts.ALL)}</p>
      <AuditOutcomeRows
        counts={counts}
        tab={tab}
        shownTab={shownTab}
        onTabChange={setTab}
        more={{
          hasNext,
          left: auditChainRowsLeft(counts, shownTab, rows.length),
          isLoading: isLoadingNext,
          load: loadNext,
        }}
      >
        {rows.length === 0 ? (
          <AuditNoRows>No events with this outcome.</AuditNoRows>
        ) : (
          <ol className="flex flex-col">
            {rows.map(row => (
              <li key={row.eventId}>
                <AuditChainRailRow row={row} context={context} />
              </li>
            ))}
          </ol>
        )}
      </AuditOutcomeRows>
    </div>
  );
}
