'use client';

import { ContextItemsList } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { graphql, useLazyLoadQuery, usePaginationFragment } from 'react-relay';
import type { mdmProfileItemsList_query$key } from '@/__generated__/mdmProfileItemsList_query.graphql';
import type { mdmProfileItemsListPaginationQuery } from '@/__generated__/mdmProfileItemsListPaginationQuery.graphql';
import type { mdmProfileItemsListQuery } from '@/__generated__/mdmProfileItemsListQuery.graphql';
import { useRetryKey } from '@/app/components/shared/content-error-boundary';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { MDM_PROFILE_CONTEXT_KIND } from './context-types';
import { type ContextItemsProps, MINGO_CONTEXT_PAGE_SIZE } from './items-shared';

/** The Windows profiles a chat can be about, searched by the server by name, a page at a time. */
const mdmProfileItemsFragment = graphql`
  fragment mdmProfileItemsList_query on Query
  @refetchable(queryName: "mdmProfileItemsListPaginationQuery")
  @argumentDefinitions(
    search: { type: "String" }
    first: { type: "Int", defaultValue: 10 }
    after: { type: "String" }
  ) {
    mdmProfilesConnection(platform: WINDOWS, search: $search, first: $first, after: $after)
      @connection(key: "mdmProfileItemsList_mdmProfilesConnection") {
      edges {
        node {
          id
          name
        }
      }
    }
  }
`;

const itemsListQuery = graphql`
  query mdmProfileItemsListQuery($search: String, $first: Int) {
    ...mdmProfileItemsList_query @arguments(search: $search, first: $first)
  }
`;

export function MdmProfileItemsList({
  query,
  selectedKeys,
  onToggle,
  atLimit,
  pageSize = MINGO_CONTEXT_PAGE_SIZE,
}: ContextItemsProps) {
  // A profile Mingo or this tab created or removed shows in the next read.
  const changed = useListRefreshEpoch('mdmProfiles');
  const retryKey = useRetryKey();
  const root = useLazyLoadQuery<mdmProfileItemsListQuery>(
    itemsListQuery,
    { search: query.trim() || null, first: pageSize },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  const { data, loadNext, hasNext, isLoadingNext } = usePaginationFragment<
    mdmProfileItemsListPaginationQuery,
    mdmProfileItemsList_query$key
  >(mdmProfileItemsFragment, root);
  const items = data.mdmProfilesConnection.edges.map(({ node }) => ({
    type: MDM_PROFILE_CONTEXT_KIND,
    id: node.id,
    label: node.name,
  }));
  return (
    <ContextItemsList
      items={items}
      selectedKeys={selectedKeys}
      onToggle={onToggle}
      atLimit={atLimit}
      hasMore={hasNext}
      onLoadMore={() => loadNext(pageSize)}
      loadingMore={isLoadingNext}
      emptyLabel="No configuration profiles"
    />
  );
}
