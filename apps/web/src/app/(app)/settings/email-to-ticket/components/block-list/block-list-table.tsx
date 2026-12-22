'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type AutoRefreshControlProps,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  type CursorPagerFooterProps,
  type CursorPagerVariables,
  useCursorPager,
  type UseCursorPagerReturn,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql } from 'react-relay';
import type { blockListTableQuery as BlockListTableQueryType } from '@/__generated__/blockListTableQuery.graphql';
import { NO_ITEMS, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { BLOCK_LIST_TABLE_COLUMNS } from './block-list-columns';
import { type BlockListEntryRow, getBlockListEntryRowId, toBlockListEntryRow } from './block-list-entry-row';

export const BLOCK_LIST_PAGE_SIZE = 20;

/**
 * The block list's URL prefix: a section of the mailbox's details page (`?id=`), so its pager keys are its own
 * (`blockCursor`, `blockPage`, `blockRefresh`).
 */
const BLOCK_LIST_PREFIX = 'block';

/**
 * One page of a mailbox's Block list per request, newest first (contract part D, `emailBlockList`), its cursor in the
 * URL (no `@connection`: a cursor from a link must read exactly its page). The list pages forward only (`first` /
 * `after`; its cursor is an entry id, and one it cannot read answers an empty page, which the pager drops).
 */
const blockListTableQuery = graphql`
  query blockListTableQuery($mailboxId: ID!, $first: Int!, $after: String) {
    emailBlockList(mailboxId: $mailboxId, first: $first, after: $after) {
      filteredCount
      edges {
        node {
          ...blockListEntryRow_entry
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

interface BlockListPageProps {
  mailboxId: string;
  /** The list's position in the URL: footer props, the stale check, the cursor drop. */
  pager: UseCursorPagerReturn;
  /** Deferred: the page variables to spread into the query (they lag the URL while the next page is read). */
  pageVariables: CursorPagerVariables;
  /** The next page is being read: the rows on screen are the last page's. */
  isPending: boolean;
}

/**
 * A mailbox's Block list, read-only, one page at a time (First · Prev · Next; Prev pages back through history). Its
 * entries are added and removed in Edit Mailbox, whose save marks the list changed: the page is read again here.
 */
export function BlockListTable({ mailboxId }: { mailboxId: string }) {
  const pager = useCursorPager({
    prefix: BLOCK_LIST_PREFIX,
    pageSize: BLOCK_LIST_PAGE_SIZE,
    ...PAGED_LISTS.emailBlockList,
    resetOn: mailboxId,
  });
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(mailboxId, '', pager.variables);
  return (
    <BlockListTableList mailboxId={deferredFilters} pager={pager} pageVariables={deferredPage} isPending={isPending} />
  );
}

/**
 * The rows, with their own boundary: in its scope the reader draws placeholder rows and does not fetch. A cursor the
 * server refuses drops to the first page (`StaleCursorBoundary`); any other error goes up to the page's
 * `ContentErrorBoundary` unchanged.
 */
function BlockListTableList(props: BlockListPageProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.pageVariables)} onStaleCursor={props.pager.dropCursor}>
      <BlockListTableLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard). */
function BlockListTableLoading(props: BlockListPageProps) {
  return (
    <LoadingSuspense label="Loading block list">
      <BlockListTableReader {...props} />
    </LoadingSuspense>
  );
}

function BlockListTableReader(props: BlockListPageProps) {
  // The loaded table's row above the rows: the pager waiting and the auto-refresh picker.
  const controls = useLoadingPagedTable(BLOCK_LIST_PREFIX);
  if (useLoadingScope()) return <BlockListRows rows={NO_ITEMS} totalCount={0} {...controls} />;
  return <BlockListTableQuery {...props} />;
}

function BlockListTableQuery({ mailboxId, pager, pageVariables, isPending }: BlockListPageProps) {
  const retryKey = useRetryKey();
  // Edit Mailbox's save adds and removes entries (on another page): it marks the list changed, the page is read again.
  const changed = useListRefreshEpoch('emailBlockList');
  const variables = { mailboxId, ...forwardPage(pageVariables, BLOCK_LIST_PAGE_SIZE) };
  const queryData = useStoreAndNetworkQuery<BlockListTableQueryType>(blockListTableQuery, variables, {
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<BlockListTableQueryType>(blockListTableQuery, variables);
  const { edges, pageInfo, filteredCount } = queryData.emailBlockList;
  const paged = usePagedTable({
    pager,
    pageInfo,
    rowCount: edges.length,
    prefix: BLOCK_LIST_PREFIX,
    refetch,
    isPending,
  });
  return (
    <BlockListRows
      rows={edges.map(({ node }) => toBlockListEntryRow(node))}
      totalCount={filteredCount}
      isPending={isPending}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}

interface BlockListRowsProps {
  rows: readonly BlockListEntryRow[];
  totalCount: number;
  isPending?: boolean;
  /** The pager; `null` while the first page is read. */
  pager: CursorPagerFooterProps | null;
  refresh: AutoRefreshControlProps | null;
}

function BlockListRows({ rows, totalCount, isPending = false, pager, refresh }: BlockListRowsProps) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid('email-to-ticket-block-list');
  const table = useDataTable<BlockListEntryRow>({
    data: loading ? loadingPlaceholderRows<BlockListEntryRow>(BLOCK_LIST_PAGE_SIZE) : (rows as BlockListEntryRow[]),
    columns: BLOCK_LIST_TABLE_COLUMNS,
    getRowId: getBlockListEntryRowId,
    enableSorting: false,
  });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={BLOCK_LIST_PAGE_SIZE}
      loadingCells={loading}
      stickyHeader={false}
      itemName="result"
      totalCount={totalCount}
      isPending={isPending}
      emptyState={oneLineEmptyState('No senders are blocked. Add them in Edit Mailbox.')}
      pager={pager}
      refresh={refresh}
    />
  );
}
