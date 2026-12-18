'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery, usePaginationFragment } from 'react-relay';
import type { possibleDuplicates_list$key } from '@/__generated__/possibleDuplicates_list.graphql';
import type { possibleDuplicatesListPaginationQuery as PaginationQueryType } from '@/__generated__/possibleDuplicatesListPaginationQuery.graphql';
import type { possibleDuplicatesQuery as PossibleDuplicatesQueryType } from '@/__generated__/possibleDuplicatesQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { toDuplicatePair } from './possible-duplicate-pair';
import { PossibleDuplicatesBlock } from './possible-duplicates-block';

/** Pairs read at once, and added by Show More. */
export const DUPLICATES_PAGE_SIZE = 5;

/** The customer's possible duplicates, oldest first (the API's order), with the count the Users tab shows. */
const possibleDuplicatesQuery = graphql`
  query possibleDuplicatesQuery($organizationId: ID!, $first: Int!) {
    ...possibleDuplicates_list @arguments(organizationId: $organizationId, first: $first)
  }
`;

const listFragment = graphql`
  fragment possibleDuplicates_list on Query
  @refetchable(queryName: "possibleDuplicatesListPaginationQuery")
  @argumentDefinitions(organizationId: { type: "ID!" }, first: { type: "Int" }, after: { type: "String" }) {
    possibleDuplicates(organizationId: $organizationId, first: $first, after: $after)
      @connection(key: "possibleDuplicates_possibleDuplicates") {
      __id
      totalCount
      edges {
        node {
          ...possibleDuplicatePair_pair
        }
      }
    }
  }
`;

interface PossibleDuplicatesProps {
  /** The customer whose Users tab this is: possible duplicates are listed per customer. */
  organizationId: string;
}

/**
 * Possible duplicates on a customer's Users tab (CONTRACT.md 0.12 §1; F130): a line with the count of pairs of a
 * profile from the directory and one made by hand that may be the same person, and Review Them opening the pairs in
 * place. Nothing is drawn while the count is read, or when it is zero: no notice for a new pair either (the task's
 * scope). A failed read shows its own error here, never in place of the list below.
 *
 * TODO(FE question #8, design): the prototype (tabs 1, 2) puts the count in the list's footer and the pairs on a page
 * of their own; until a frame exists the pairs open in place above the list, in the lib's cards.
 */
export function PossibleDuplicates(props: PossibleDuplicatesProps) {
  return (
    <ContentErrorBoundary label="possible-duplicates" message="Couldn't load the possible duplicates.">
      <PossibleDuplicatesLoading {...props} />
    </ContentErrorBoundary>
  );
}

function PossibleDuplicatesLoading(props: PossibleDuplicatesProps) {
  return (
    <LoadingSuspense bare label="Loading possible duplicates">
      <PossibleDuplicatesReader {...props} />
    </LoadingSuspense>
  );
}

/** While the count is read nothing is drawn: a line that may then go would push the list down and back. */
function PossibleDuplicatesReader(props: PossibleDuplicatesProps) {
  if (useLoadingScope()) return null;
  return <PossibleDuplicatesQuery {...props} />;
}

function PossibleDuplicatesQuery({ organizationId }: PossibleDuplicatesProps) {
  const retryKey = useRetryKey();
  // A decision elsewhere on the list (This is a person, Not a person, Unlink) can make or end a pair.
  const listEpoch = useListRefreshEpoch('directoryUsers');
  const data = useLazyLoadQuery<PossibleDuplicatesQueryType>(
    possibleDuplicatesQuery,
    { organizationId, first: DUPLICATES_PAGE_SIZE },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${listEpoch}` },
  );
  const {
    data: list,
    loadNext,
    hasNext,
    isLoadingNext,
  } = usePaginationFragment<PaginationQueryType, possibleDuplicates_list$key>(listFragment, data);
  const { __id: connectionId, totalCount, edges } = list.possibleDuplicates;
  if (totalCount === 0 || edges.length === 0) return null;
  return (
    <PossibleDuplicatesBlock
      connectionId={connectionId}
      totalCount={totalCount}
      pairs={edges.map(edge => toDuplicatePair(edge.node))}
      hasMore={hasNext}
      loadingMore={isLoadingNext}
      onShowMore={() => loadNext(DUPLICATES_PAGE_SIZE)}
    />
  );
}
