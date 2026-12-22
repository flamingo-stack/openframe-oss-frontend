'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerVariables, UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { ComponentProps } from 'react';
import { graphql } from 'react-relay';
import type { mailboxesTableQuery as MailboxesTableQueryType } from '@/__generated__/mailboxesTableQuery.graphql';
import { NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { forwardPage } from '@/app/hooks/forward-page';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { toMailboxRow } from './mailbox-row';
import { MAILBOXES_PAGE_SIZE, MailboxesRows } from './mailboxes-rows';

/**
 * One page of mailboxes per request, its cursor in the URL (`cursor`; no `@connection`: a cursor from a link must read
 * exactly its page). `mailboxes` pages forward only (`first` / `after`; its cursor is a mailbox id, and one it cannot
 * find answers an empty page, which the pager drops). Every mailbox but a disconnected one, those not saved yet
 * last (contract part A, `mailboxes`, D52).
 */
const mailboxesTableQuery = graphql`
  query mailboxesTableQuery(
    $search: String
    $filter: MailboxFilterInput
    $sort: SortInput
    $first: Int!
    $after: String
  ) {
    mailboxes(search: $search, filter: $filter, sort: $sort, first: $first, after: $after) {
      filteredCount
      edges {
        node {
          ...mailboxRow_mailbox
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

type MailboxesTableProps = Omit<ComponentProps<typeof MailboxesRows>, 'page'> & {
  /** The list's position in the URL: footer props, the stale check, the cursor drop. */
  pager: UseCursorPagerReturn;
  /** Deferred: the page variables to spread into the query (they lag the URL while the next page is read). */
  pageVariables: CursorPagerVariables;
};

/**
 * The Mailboxes rows, with their own boundary: in its scope the reader draws placeholder rows and does not fetch. A
 * cursor the server refuses drops to the first page (`StaleCursorBoundary`); any other error goes up to the page's
 * `ContentErrorBoundary` unchanged.
 */
export function MailboxesTable(props: MailboxesTableProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.pageVariables)} onStaleCursor={props.pager.dropCursor}>
      <MailboxesTableLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard). */
function MailboxesTableLoading(props: MailboxesTableProps) {
  return (
    <LoadingSuspense label="Loading mailboxes">
      <MailboxesTableReader {...props} />
    </LoadingSuspense>
  );
}

function MailboxesTableReader({ pager, pageVariables, ...props }: MailboxesTableProps) {
  // A top-level page (no prefix): the loaded table's row above the rows, the pager waiting and the auto-refresh picker.
  const controls = useLoadingPagedTable(undefined);
  if (useLoadingScope()) {
    return <MailboxesRows {...props} page={{ rows: NO_ITEMS, totalCount: 0, ...controls }} />;
  }
  return <MailboxesTableQuery {...props} pager={pager} pageVariables={pageVariables} />;
}

/**
 * The page the URL names, its footer and the auto-refresh. The list is read again each time it mounts
 * (`store-and-network`): a mailbox connected, edited or disconnected elsewhere is on its page when the viewer comes
 * back.
 */
function MailboxesTableQuery({ pager, pageVariables, ...props }: MailboxesTableProps) {
  const { filter, sort, debouncedSearch, isPending } = props;
  const retryKey = useRetryKey();
  const variables = {
    search: debouncedSearch || null,
    filter,
    sort,
    ...forwardPage(pageVariables, MAILBOXES_PAGE_SIZE),
  };
  const queryData = useStoreAndNetworkQuery<MailboxesTableQueryType>(mailboxesTableQuery, variables, {
    fetchKey: retryKey,
  });
  const refetch = useRefetchPage<MailboxesTableQueryType>(mailboxesTableQuery, variables);
  const { edges, pageInfo, filteredCount } = queryData.mailboxes;
  // A top-level page: its auto-refresh interval has no prefix, as its other params.
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, refetch, isPending });

  return (
    <MailboxesRows
      {...props}
      page={{
        // A disconnect deletes the record from the store: until the network answers, a cached page holds an edge with no node.
        rows: edges.flatMap(({ node }) => (node ? [toMailboxRow(node)] : [])),
        totalCount: filteredCount,
        pager: paged.pager,
        refresh: paged.refresh,
      }}
    />
  );
}
