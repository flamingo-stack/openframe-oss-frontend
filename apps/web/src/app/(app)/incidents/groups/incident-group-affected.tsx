'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { CheckCircleIcon, MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  ActionsMenuDropdown,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerVariables,
  useApiParams,
  useCursorPager,
  type UseCursorPagerReturn,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  incidentGroupAffectedQuery as AffectedQueryType,
  InsightFilter,
} from '@/__generated__/incidentGroupAffectedQuery.graphql';
import { oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { gridActionsTrigger } from '../components/grid-actions-trigger';
import { pendingRowActions } from '../components/pending-row-actions';
import { affectedColumns, COLUMNS_LAYOUT } from './incident-group-affected-columns';
import {
  isMemberStatusFilter,
  MEMBER_STATUS_FILTERS,
  type MemberStatusFilter,
  memberStatusOptions,
} from './incident-member-labels';
import { type IncidentGroupMember, isOpenMember, toIncidentGroupMember } from './insight-group-member-fields';

const PAGE_SIZE = 20;
/** The pager's and the funnel's URL prefix: the details page also carries `id`, `tab` and overlay params. */
const AFFECTED_PREFIX = 'affected';
const AFFECTED_TABLE_KEY = 'incident-affected';

/**
 * One page of an incident's devices, the device that opened it first. The facets ride the same operation: the Status
 * funnel's counts and the range's total.
 */
const incidentGroupAffectedQuery = graphql`
  query incidentGroupAffectedQuery($filter: InsightFilter!, $first: Int, $after: String, $last: Int, $before: String) {
    insights(
      filter: $filter
      sort: { field: DETECTED_AT, direction: ASC }
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          ...insightGroupMemberFields_insight
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    insightFilters(filter: $filter) {
      statuses {
        ...incidentMemberLabels_statusFacet
      }
      filteredCount
    }
  }
`;

const AFFECTED_PARAMS = defineParamSchema({ status: { type: 'array', default: [] } });

interface IncidentGroupAffectedProps {
  /** The raw group id: the insight filter takes it. */
  insightGroupId: string;
  /** The incident is still open: an open device's row offers Resolve. */
  open: boolean;
  /** Resolve one device: the caller's dialog, with that device chosen. */
  onResolveDevice: (member: IncidentGroupMember) => void;
}

/**
 * The Affected tab: the incident's devices, one page at a time, each with its own state (Open, Cleared, Resolved,
 * Archived), the threshold it was measured against and when it joined. Status narrows to Open or Resolved.
 */
export function IncidentGroupAffected(props: IncidentGroupAffectedProps) {
  return (
    <TableLayoutScope>
      <AffectedList {...props} />
    </TableLayoutScope>
  );
}

function AffectedList(props: IncidentGroupAffectedProps) {
  const { params, setParams } = useApiParams(AFFECTED_PARAMS, {
    prefix: AFFECTED_PREFIX,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const chosen = params.status.filter(isMemberStatusFilter);
  const pager = useCursorPager({
    prefix: AFFECTED_PREFIX,
    pageSize: PAGE_SIZE,
    ...PAGED_LISTS.insights,
    resetOn: JSON.stringify(chosen),
  });
  const chosenKey = chosen.join(',');
  const filter = useMemo<InsightFilter>(() => {
    const picked = chosenKey ? (chosenKey.split(',') as MemberStatusFilter[]) : [];
    const statuses = picked.flatMap(key => MEMBER_STATUS_FILTERS[key].statuses);
    return { insightGroupIds: [props.insightGroupId], ...(statuses.length > 0 && { statuses }) };
  }, [chosenKey, props.insightGroupId]);
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(filter, '', pager.variables);

  return (
    <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
      <AffectedTableLoading
        {...props}
        filter={deferredFilters}
        pageVariables={deferredPage}
        isPending={isPending}
        pager={pager}
        chosen={chosen}
        onChosenChange={status => setParams({ status })}
      />
    </StaleCursorBoundary>
  );
}

interface AffectedTableProps extends IncidentGroupAffectedProps {
  filter: InsightFilter;
  pageVariables: CursorPagerVariables;
  isPending: boolean;
  pager: UseCursorPagerReturn;
  chosen: MemberStatusFilter[];
  onChosenChange: (status: string[]) => void;
}

/** The rows' loading boundary, the whole output of its own component, under the stale-cursor boundary. */
function AffectedTableLoading(props: AffectedTableProps) {
  return (
    <LoadingSuspense bare label="Loading the incident's devices">
      <AffectedTableReader {...props} />
    </LoadingSuspense>
  );
}

function AffectedTableReader(props: AffectedTableProps) {
  const tableGrid = useTableGrid(AFFECTED_TABLE_KEY);
  const controls = useLoadingPagedTable(AFFECTED_PREFIX);
  if (useLoadingScope()) {
    return (
      <LiveTable
        {...tableGrid}
        columns={affectedColumns({
          statusOptions: null,
          renderActions: pendingRowActions('Device actions'),
        })}
        pageSize={PAGE_SIZE}
        stickyHeader={false}
        itemName="device"
        {...controls}
      />
    );
  }
  return <AffectedTableLive {...props} />;
}

function AffectedTableLive({
  filter,
  pageVariables,
  isPending,
  pager,
  chosen,
  onChosenChange,
  open,
  onResolveDevice,
}: AffectedTableProps) {
  const router = useRouter();
  const tableGrid = useTableGrid(AFFECTED_TABLE_KEY);
  const retryKey = useRetryKey();
  // A resolve on this page marks the incidents lists changed: the page is read again with them.
  const changed = useListRefreshEpoch('insights');
  const variables: AffectedQueryType['variables'] = { filter, ...pageVariables };
  const data = useLazyLoadQuery<AffectedQueryType>(incidentGroupAffectedQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<AffectedQueryType>(incidentGroupAffectedQuery, variables);
  const { edges, pageInfo } = data.insights;
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: AFFECTED_PREFIX, refetch, isPending });
  const rows = useMemo(() => edges.map(edge => toIncidentGroupMember(edge.node)), [edges]);

  const columns = affectedColumns({
    statusOptions: memberStatusOptions(data.insightFilters.statuses),
    renderActions: (member, grid) => (
      <ActionsMenuDropdown
        customTrigger={grid ? gridActionsTrigger('Device actions') : undefined}
        groups={[
          {
            items: [
              ...(open && isOpenMember(member)
                ? [
                    {
                      id: 'resolve',
                      label: 'Resolve This Device…',
                      icon: <CheckCircleIcon className="size-6 text-ods-text-secondary" />,
                      onClick: () => onResolveDevice(member),
                    },
                  ]
                : []),
              {
                id: 'open-device',
                label: 'Open Device',
                icon: <MonitorIcon className="size-6 text-ods-text-secondary" />,
                disabled: !member.hasDevice,
                onClick: () => router.push(routes.devices.details(member.machineId)),
              },
            ],
          },
        ]}
      />
    ),
  });
  const columnFilters = chosen.length > 0 ? [{ id: COLUMNS_LAYOUT.status.id, value: chosen }] : [];
  const table = useDataTable<IncidentGroupMember>({
    data: rows,
    columns,
    getRowId: member => member.id,
    enableSorting: false,
    manualPagination: true,
    manualFiltering: true,
    state: { columnFilters },
    onColumnFiltersChange: updater => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const value = next.find(entry => entry.id === COLUMNS_LAYOUT.status.id)?.value;
      onChosenChange(Array.isArray(value) ? value.map(String) : []);
    },
  });

  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={PAGE_SIZE}
      stickyHeader={false}
      itemName="device"
      totalCount={data.insightFilters.filteredCount ?? undefined}
      isPending={isPending}
      emptyState={oneLineEmptyState(
        chosen.length > 0 ? 'No device has this status. Clear the Status filter to see every device.' : 'No devices.',
      )}
      rowHref={member => (member.hasDevice ? routes.devices.details(member.machineId) : null)}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}
