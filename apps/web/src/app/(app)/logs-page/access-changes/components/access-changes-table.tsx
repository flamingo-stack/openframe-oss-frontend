'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type AutoRefreshControlProps,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps, UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { graphql } from 'react-relay';
import type { accessChangesTableQuery as AccessChangesTableQueryType } from '@/__generated__/accessChangesTableQuery.graphql';
import { NO_ITEMS, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { forwardPage } from '@/app/hooks/forward-page';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { type AccessChangeRow, toAccessChangeRow } from '../lib/access-change-row';
import { ACCESS_CHANGES_PAGE_SIZE, ACCESS_CHANGES_PARAM_PREFIX } from '../lib/access-changes-params';
import { accessChangesColumns } from './access-changes-columns';

/**
 * One page of access changes per request, newest first (the API's order), its cursor in the URL under `access`.
 * Forward only (`first` / `after`). With a customer, the rows that carry that customer; with none, the whole tenant.
 */
const accessChangesTableQuery = graphql`
  query accessChangesTableQuery($organizationId: ID, $first: Int!, $after: String) {
    accessChanges(organizationId: $organizationId, first: $first, after: $after) {
      totalCount
      edges {
        node {
          ...accessChangeRow_change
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

export interface AccessChangesTableProps {
  /** In a loading scope (the page's gate not answered) the table draws its loading form and reads nothing. */
  scoped: boolean;
  /** The customer picked, or null for every customer. Deferred with the page. */
  organizationId: string | null;
  pager: UseCursorPagerReturn;
  /** Deferred: lags the URL while the next page is read. */
  pageVariables: UseCursorPagerReturn['variables'];
  isPending: boolean;
  /** Bumped by the page's Refresh: the same page is read again. */
  refreshKey: number;
  onClearFilter: () => void;
}

/**
 * The Access changes table, one page of 20 at a time (First · Prev · Next), each row opening its person's page. A
 * cursor the server refuses drops to the first page (`StaleCursorBoundary`); any other error goes up unchanged.
 */
export function AccessChangesTable(props: AccessChangesTableProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.pageVariables)} onStaleCursor={props.pager.dropCursor}>
      <AccessChangesLoading {...props} />
    </StaleCursorBoundary>
  );
}

function AccessChangesLoading(props: AccessChangesTableProps) {
  return (
    <LoadingSuspense bare gated={props.scoped} label="Loading access changes">
      <AccessChangesReader {...props} />
    </LoadingSuspense>
  );
}

function AccessChangesReader(props: AccessChangesTableProps) {
  const controls = useLoadingPagedTable(ACCESS_CHANGES_PARAM_PREFIX);
  if (useLoadingScope()) {
    return <AccessChangesRows {...props} rows={NO_ITEMS} totalCount={0} filtered={false} {...controls} />;
  }
  return <AccessChangesQuery {...props} />;
}

function AccessChangesQuery(props: AccessChangesTableProps) {
  const { organizationId, pager, pageVariables, isPending, refreshKey } = props;
  const retryKey = useRetryKey();
  const variables: AccessChangesTableQueryType['variables'] = {
    organizationId,
    ...forwardPage(pageVariables, ACCESS_CHANGES_PAGE_SIZE),
  };
  const data = useStoreAndNetworkQuery<AccessChangesTableQueryType>(accessChangesTableQuery, variables, {
    fetchKey: `${retryKey}:${refreshKey}`,
  });
  const refetch = useRefetchPage<AccessChangesTableQueryType>(accessChangesTableQuery, variables);
  const { edges, totalCount, pageInfo } = data.accessChanges;
  // A manual memo on purpose: TanStack compares `data` by identity.
  const rows = useMemo(() => edges.map(edge => toAccessChangeRow(edge.node)), [edges]);
  const paged = usePagedTable({
    pager,
    pageInfo,
    rowCount: edges.length,
    prefix: ACCESS_CHANGES_PARAM_PREFIX,
    refetch,
    isPending,
  });
  return (
    <AccessChangesRows
      {...props}
      rows={rows}
      totalCount={totalCount}
      filtered={organizationId !== null}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}

const rowHref = (row: AccessChangeRow) => row.personHref ?? null;

interface AccessChangesRowsProps extends Pick<AccessChangesTableProps, 'isPending' | 'onClearFilter'> {
  rows: readonly AccessChangeRow[];
  totalCount: number;
  /** A customer narrows the list: an empty page offers to clear it. */
  filtered: boolean;
  /** `null` while the page is read. */
  pager: CursorPagerFooterProps | null;
  refresh: AutoRefreshControlProps;
}

/** The table itself, from the rows it is handed: no query, so it also draws in a loading scope. */
function AccessChangesRows({
  rows,
  totalCount,
  filtered,
  pager,
  refresh,
  isPending,
  onClearFilter,
}: AccessChangesRowsProps) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid('access-changes');
  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<AccessChangeRow>(ACCESS_CHANGES_PAGE_SIZE) : null),
    [loading],
  );
  const table = useDataTable<AccessChangeRow>({
    data: placeholderRows ?? (rows as AccessChangeRow[]),
    columns: accessChangesColumns(),
    getRowId: (row: AccessChangeRow) => row.id,
    enableSorting: false,
  });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={ACCESS_CHANGES_PAGE_SIZE}
      loadingCells={loading}
      itemName="result"
      totalCount={totalCount}
      isPending={isPending}
      emptyState={
        filtered
          ? {
              title: 'No access changes at this customer',
              buttonLabel: 'Show All Customers',
              onButtonClick: onClearFilter,
            }
          : oneLineEmptyState('No access changes yet')
      }
      rowHref={rowHref}
      pager={pager}
      refresh={refresh}
    />
  );
}
