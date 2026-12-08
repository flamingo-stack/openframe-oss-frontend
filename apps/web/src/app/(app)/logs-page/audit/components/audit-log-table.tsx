'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useDataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { auditLogTableQuery as AuditLogTableQueryType } from '@/__generated__/auditLogTableQuery.graphql';
import { multiColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { routes } from '@/lib/routes';
import {
  AUDIT_PAGE_SIZE,
  AUDIT_PARAM_PREFIX,
  type AuditFilterColumn,
  type AuditSelections,
} from '../lib/audit-filters';
import { type AuditEventRowFields, type AuditRow, toAuditRow } from '../lib/audit-row';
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
          id
          eventId
          occurredAt
          action
          actionLabel
          outcome
          actorType
          actorName
          actorEmail
          onBehalfOfName
          sourceIp
          originTool
          correlationId
          parentEventId
          hasFailures
          organizationId
          organization {
            name
          }
          deviceId
          device {
            displayName
            hostname
          }
          targetType
          targetTypeLabel
          targetId
          targetName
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
  filters: Record<AuditFilterColumn, AuditColumnFilter>;
  /** The funnels' ticks as the URL will hold them (live: a tick shows at once). */
  selections: AuditSelections;
  onSelectionsChange: (next: Record<AuditFilterColumn, string[]>) => void;
  onClearAll: () => void;
  /** The rows of a page read: their names for the chips, and the tenant's own name. */
  onRead: (nodes: readonly AuditEventRowFields[], tenantName: string | null) => void;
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
  // In a loading scope it draws itself with no data and runs no read: the same table, its rows and range drawing
  // themselves, the funnels drawn (inert), the pager drawn, waiting.
  if (useLoadingScope()) {
    return (
      <LiveTable
        columns={auditLogColumns({ filters: null })}
        pageSize={AUDIT_PAGE_SIZE}
        layout="grid"
        maxHeight="fill"
        settings={AUDIT_LOG_TABLE_SETTINGS}
        itemName="result"
        pager={null}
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
}: AuditLogTableProps) {
  const retryKey = useRetryKey();
  const data = useLazyLoadQuery<AuditLogTableQueryType>(auditLogTableQuery, query.variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${query.refresh}`,
  });
  const refetch = useRefetchPage<AuditLogTableQueryType>(auditLogTableQuery, query.variables);
  const { edges, pageInfo } = data.auditEvents;
  const tenantName = data.tenantInfo?.name ?? null;
  // No auto-refresh on the audit log: Refresh is the way to the newest events.
  const paged = usePagedTable({
    pager,
    pageInfo,
    rowCount: edges.length,
    prefix: AUDIT_PARAM_PREFIX,
    refetch,
    autoRefresh: false,
    isPending,
  });

  // A manual memo on purpose: TanStack compares `data` by identity.
  const rows = useMemo<AuditRow[]>(() => edges.map(({ node }) => toAuditRow(node, tenantName)), [edges, tenantName]);

  useEffect(() => {
    onRead(
      edges.map(({ node }) => node),
      tenantName,
    );
  }, [edges, tenantName, onRead]);

  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(selections, onSelectionsChange);
  const table = useDataTable<AuditRow>({
    data: rows,
    columns: auditLogColumns({ filters }),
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
      maxHeight="fill"
      settings={AUDIT_LOG_TABLE_SETTINGS}
      itemName="result"
      isPending={isPending}
      emptyState={
        query.narrowed
          ? { buttonLabel: 'Clear filters', onButtonClick: onClearAll }
          : oneLineEmptyState('No events yet')
      }
      rowHref={(row: AuditRow) => (row.eventId ? routes.logs.auditEvent(row.eventId) : null)}
      pager={paged.pager}
    />
  );
}
