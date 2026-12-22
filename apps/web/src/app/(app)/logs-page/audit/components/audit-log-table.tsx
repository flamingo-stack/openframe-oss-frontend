'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useDataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useMemo } from 'react';
import { graphql } from 'react-relay';
import type { auditLogTableQuery as AuditLogTableQueryType } from '@/__generated__/auditLogTableQuery.graphql';
import type { auditRow_event$key } from '@/__generated__/auditRow_event.graphql';
import { multiColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useStoreAndNetworkQuery } from '@/app/hooks/use-store-and-network-query';
import { routes } from '@/lib/routes';
import {
  AUDIT_PAGE_SIZE,
  AUDIT_PARAM_PREFIX,
  type AuditFilterColumn,
  type AuditSelections,
} from '../lib/audit-filters';
import type { AuditListPlace } from '../lib/audit-place';
import { type AuditRow, toAuditRow } from '../lib/audit-row';
import { AUDIT_LOG_TABLE_SETTINGS, type AuditColumnFilter, auditLogColumns } from './audit-log-columns';
import type { AuditListQuery } from './use-audit-log-query';

/**
 * One page of the audit log per request, newest first (the API's default order: `direction` is left out, the tenant
 * QA backend does not take it yet), its cursor in the URL. Forward only (`first` / `after`). The tenant's name comes
 * with it: the Customer column names the tenant's own organization for an event of no customer.
 */
const auditLogTableQuery = graphql`
  query auditLogTableQuery($filter: AuditEventFilterInput, $search: String, $first: Int!, $after: String) {
    auditEvents(filter: $filter, search: $search, first: $first, after: $after) {
      edges {
        node {
          ...auditRow_event
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    tenantInfo {
      name
    }
  }
`;

export interface AuditLogTableProps {
  /** In a loading scope the table draws its loading form and reads nothing. */
  scoped: boolean;
  /** Deferred: lags the URL while the next page is read. */
  query: AuditListQuery;
  isPending: boolean;
  pager: UseCursorPagerReturn;
  /** The funnels of the columns shown. */
  filters: Partial<Record<AuditFilterColumn, AuditColumnFilter>>;
  /** The funnels' ticks as the URL will hold them (live: a tick shows at once). */
  selections: AuditSelections;
  onSelectionsChange: (next: Record<AuditFilterColumn, string[]>) => void;
  onClearAll: () => void;
  /**
   * The rows of a page read: their names for the chips, and the tenant's own name. `empty`: the first page holds no
   * event and nothing narrows the list (a place may then leave the list out).
   */
  onRead: (nodes: readonly auditRow_event$key[], tenantName: string | null, empty: boolean) => void;
  /** A place's list (`AuditListPlace`): its columns only, its own height (no inner scroll), no gear, no auto-refresh. */
  place?: AuditListPlace;
}

/** The grid's props that differ on a place: the whole log fills the page and has the gear, a place's list neither. */
function tableFrame(place: AuditListPlace | undefined) {
  return place
    ? { maxHeight: undefined, settings: undefined }
    : { maxHeight: 'fill' as const, settings: AUDIT_LOG_TABLE_SETTINGS };
}

/**
 * The audit list's grid table, one page of 20 at a time (First · Prev · Next), each row opening its event page. A
 * cursor the server refuses drops to the first page (`StaleCursorBoundary`); any other error goes up unchanged.
 */
export function AuditLogTable(props: AuditLogTableProps) {
  return (
    <StaleCursorBoundary cursor={readCursor(props.query.variables)} onStaleCursor={props.pager.dropCursor}>
      <AuditLogLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** The rows' loading boundary, the whole output of its own component (the loading standard). */
function AuditLogLoading(props: AuditLogTableProps) {
  return (
    <LoadingSuspense bare gated={props.scoped} label="Loading the audit log">
      <AuditLogReader {...props} />
    </LoadingSuspense>
  );
}

function AuditLogReader(props: AuditLogTableProps) {
  const loading = useLoadingScope();
  const waiting = useLoadingPagedTable(AUDIT_PARAM_PREFIX);
  // In a loading scope it draws itself with no data and runs no read: the same table, its rows and range drawing
  // themselves, the funnels drawn (inert), the pager drawn, waiting, and the whole log's auto-refresh picker on the
  // URL's interval (a place's list has none).
  if (loading) {
    return (
      <LiveTable
        columns={auditLogColumns({ filters: null, columns: props.place?.columns })}
        pageSize={AUDIT_PAGE_SIZE}
        layout="grid"
        {...tableFrame(props.place)}
        itemName="result"
        pager={waiting.pager}
        refresh={props.place ? undefined : waiting.refresh}
      />
    );
  }
  return <AuditLogLive {...props} />;
}

function AuditLogLive({
  query,
  isPending,
  pager,
  filters,
  selections,
  onSelectionsChange,
  onClearAll,
  onRead,
  place,
}: AuditLogTableProps) {
  const retryKey = useRetryKey();
  const data = useStoreAndNetworkQuery<AuditLogTableQueryType>(auditLogTableQuery, query.variables, {
    fetchKey: `${retryKey}:${query.refresh}`,
  });
  const refetch = useRefetchPage<AuditLogTableQueryType>(auditLogTableQuery, query.variables);
  const { edges, pageInfo } = data.auditEvents;
  const tenantName = data.tenantInfo?.name ?? null;
  // Auto-refresh as on Logs (30 s by default, the interval at `auditRefresh`; design doc audit-trail, 8 Dec). Each read
  // of the first page is an "Audit log viewed" event, which BE keeps to one an hour per person. A place's list (a
  // device's Activity, a recording's section) has no auto-refresh and no picker: the prototype's 30 s is left out there.
  const paged = usePagedTable({
    pager,
    pageInfo,
    rowCount: edges.length,
    prefix: AUDIT_PARAM_PREFIX,
    refetch,
    autoRefresh: !place,
    isPending,
  });

  // A manual memo on purpose: TanStack compares `data` by identity.
  const rows = useMemo<AuditRow[]>(() => edges.map(({ node }) => toAuditRow(node, tenantName)), [edges, tenantName]);

  const empty = edges.length === 0 && !query.narrowed && !query.variables.after;
  useEffect(() => {
    onRead(
      edges.map(({ node }) => node),
      tenantName,
      empty,
    );
  }, [edges, tenantName, empty, onRead]);

  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(selections, onSelectionsChange);
  const table = useDataTable<AuditRow>({
    data: rows,
    columns: auditLogColumns({ filters, columns: place?.columns }),
    getRowId: (row: AuditRow) => row.id,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  return (
    <LiveTable
      table={table}
      pageSize={AUDIT_PAGE_SIZE}
      layout="grid"
      {...tableFrame(place)}
      itemName="result"
      isPending={isPending}
      emptyState={
        query.narrowed
          ? { buttonLabel: 'Clear filters', onButtonClick: onClearAll }
          : oneLineEmptyState('No events yet')
      }
      rowHref={(row: AuditRow) => (row.eventId ? routes.logs.auditEvent(row.eventId) : null)}
      pager={paged.pager}
      refresh={place ? undefined : paged.refresh}
    />
  );
}
