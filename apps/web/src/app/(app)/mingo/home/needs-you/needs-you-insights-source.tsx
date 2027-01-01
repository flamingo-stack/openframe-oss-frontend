/* oxlint-disable relay/must-colocate-fragment-spreads -- It spreads a step of a row shape that a mapper in another
 * module reads (`readInlineData`), or a fragment the page reads. Nothing in this module renders it. */
'use client';

import { useLayoutEffect, useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { needsYouInsightsSourceQuery as NeedsYouInsightsSourceQueryType } from '@/__generated__/needsYouInsightsSourceQuery.graphql';
import { toIncidentRow } from '@/app/(app)/incidents/utils/incident-transform';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { NEEDS_YOU_CANDIDATES, newIncidentRow, type ReportSource } from './needs-you-rows';

/**
 * Two reads of saas-api's insights, one round-trip. Every severity: a critical-only read left
 * the block empty on most workspaces, which have no critical incident.
 *
 * - `incidents`: NEW incidents, newest first.
 * - `newCount`: how many there are, the Incidents quick action's count.
 */
const needsYouInsightsSourceQuery = graphql`
  query needsYouInsightsSourceQuery($first: Int!) {
    incidents: insights(filter: { statuses: [NEW] }, first: $first) {
      edges {
        node {
          ...insightRowFields_insight
        }
      }
    }
    newCount: insightFilters(filter: { statuses: [NEW] }) {
      filteredCount
    }
  }
`;

/** Reports `incidents` (with the count of NEW incidents); renders nothing. */
export function NeedsYouInsightsSource({ onReport }: { onReport: ReportSource }) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<NeedsYouInsightsSourceQueryType>(
    needsYouInsightsSourceQuery,
    { first: NEEDS_YOU_CANDIDATES },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );

  // Memoized for the effect below, which reports only when the rows actually change.
  const incidentRows = useMemo(
    () => data.incidents.edges.map(edge => newIncidentRow(toIncidentRow(edge.node))),
    [data.incidents.edges],
  );
  const newCount = data.newCount.filteredCount;

  // Before paint: a source read from the store answers in the same commit, so a return to
  // the page draws its rows, not the card's loading form, for a frame.
  useLayoutEffect(() => {
    onReport('incidents', { status: 'ready', rows: incidentRows, count: newCount ?? undefined });
  }, [onReport, incidentRows, newCount]);

  return null;
}
