'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type AutoRefreshControlProps,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { possibleDuplicatesTableQuery as DuplicatesQueryType } from '@/__generated__/possibleDuplicatesTableQuery.graphql';
import { ContentErrorBoundary, EmptyState, NO_ITEMS, useRetryKey } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { type PagedListPosition, useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { toDuplicatePair } from './possible-duplicate-pair';
import {
  DUPLICATE_CARD_HEIGHT_CLASS,
  type DuplicateActions,
  duplicateColumns,
  type DuplicateRow,
} from './possible-duplicates-columns';

export const DUPLICATES_PAGE_SIZE = 20;

/**
 * One page of a customer's possible duplicates, oldest first (the API's order), its cursor in the URL. Forward only, and
 * with neither a search nor a sort: the API has none (`be-requirements/client-identity-duplicates-search-sort.md`).
 */
const possibleDuplicatesTableQuery = graphql`
  query possibleDuplicatesTableQuery($organizationId: ID!, $first: Int!, $after: String) {
    possibleDuplicates(organizationId: $organizationId, first: $first, after: $after) {
      totalCount
      edges {
        node {
          ...possibleDuplicatePair_pair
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

interface PossibleDuplicatesTableProps {
  organizationId: string;
  position: PagedListPosition;
  /** The rows on screen are the previous page's. */
  isPending: boolean;
  actions: DuplicateActions;
}

/**
 * The pairs, with their own boundary: a failed read shows here, under the page's title. A cursor the server refuses
 * drops to the first page (`StaleCursorBoundary`).
 */
export function PossibleDuplicatesTable(props: PossibleDuplicatesTableProps) {
  const { pager, pageVariables } = props.position;
  return (
    <ContentErrorBoundary label="possible-duplicates-table" message="Couldn't load the possible duplicates.">
      <StaleCursorBoundary cursor={readCursor(pageVariables)} onStaleCursor={pager.dropCursor}>
        <DuplicatesLoading {...props} />
      </StaleCursorBoundary>
    </ContentErrorBoundary>
  );
}

function DuplicatesLoading(props: PossibleDuplicatesTableProps) {
  return (
    <LoadingSuspense label="Loading possible duplicates">
      <DuplicatesReader {...props} />
    </LoadingSuspense>
  );
}

function DuplicatesReader(props: PossibleDuplicatesTableProps) {
  const controls = useLoadingPagedTable(props.position.paramPrefix);
  if (useLoadingScope()) {
    return <DuplicatesRows rows={NO_ITEMS} totalCount={0} isPending={false} actions={props.actions} {...controls} />;
  }
  return <DuplicatesQuery {...props} />;
}

function DuplicatesQuery({ organizationId, position, isPending, actions }: PossibleDuplicatesTableProps) {
  const { pager, pageVariables, paramPrefix } = position;
  const retryKey = useRetryKey();
  // A join, Not the Same Person, or a decision on the Users list ends a pair: the page is read again.
  const changed = useListRefreshEpoch('directoryUsers');
  const variables: DuplicatesQueryType['variables'] = {
    organizationId,
    ...forwardPage(pageVariables, DUPLICATES_PAGE_SIZE),
  };
  const data = useLazyLoadQuery<DuplicatesQueryType>(possibleDuplicatesTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<DuplicatesQueryType>(possibleDuplicatesTableQuery, variables);
  const { edges, totalCount, pageInfo } = data.possibleDuplicates;
  // A manual memo on purpose: TanStack compares `data` by identity.
  const rows = useMemo(() => edges.map(edge => toDuplicatePair(edge.node)), [edges]);
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: paramPrefix, refetch, isPending });
  return (
    <DuplicatesRows
      rows={rows}
      totalCount={totalCount}
      isPending={isPending}
      actions={actions}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}

const getRowId = (row: DuplicateRow) => row.id;

/** The table itself, from the rows it is handed: no query, so it also draws in a loading scope. */
function DuplicatesRows({
  rows,
  totalCount,
  isPending,
  actions,
  pager,
  refresh,
}: Pick<PossibleDuplicatesTableProps, 'isPending' | 'actions'> & {
  rows: readonly DuplicateRow[];
  totalCount: number;
  /** `null` while the page is read. */
  pager: CursorPagerFooterProps | null;
  refresh: AutoRefreshControlProps;
}) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid('possible-duplicates');
  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<DuplicateRow>(DUPLICATES_PAGE_SIZE) : null),
    [loading],
  );
  const table = useDataTable<DuplicateRow>({
    data: placeholderRows ?? (rows as DuplicateRow[]),
    columns: duplicateColumns(actions, tableGrid.layout === 'grid'),
    getRowId,
    enableSorting: false,
  });
  // An empty LATER page (its last pair just decided) keeps the table while its cursor is dropped.
  if (!loading && rows.length === 0 && (pager?.isFirstPage ?? true)) {
    return (
      <EmptyState
        icon={<UsersIcon />}
        title="No possible duplicates"
        description="A pair shows here when a profile from a directory and one added by hand share an email, or a full name and phone."
      />
    );
  }
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={DUPLICATES_PAGE_SIZE}
      rowHeightClassName={tableGrid.layout === 'grid' ? undefined : DUPLICATE_CARD_HEIGHT_CLASS}
      loadingCells={loading}
      itemName="result"
      totalCount={totalCount}
      isPending={isPending}
      pager={pager}
      refresh={refresh}
    />
  );
}
