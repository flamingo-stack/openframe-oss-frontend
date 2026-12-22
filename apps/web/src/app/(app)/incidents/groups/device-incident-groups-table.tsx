'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { AlertTriangleIcon, CheckCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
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
import { type ReactNode, useMemo, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  deviceIncidentGroupsTableQuery as DeviceQueryType,
  InsightFilter,
} from '@/__generated__/deviceIncidentGroupsTableQuery.graphql';
import { oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { routes } from '@/lib/routes';
import { gridActionsTrigger } from '../components/grid-actions-trigger';
import { pendingRowActions } from '../components/pending-row-actions';
import { type DeviceIncidentRow, DEVICE_COLUMNS, deviceIncidentColumns } from './device-incident-groups-columns';
import {
  isMemberStatusFilter,
  MEMBER_STATUS_FILTERS,
  type MemberStatusFilter,
  memberStatusOptions,
} from './incident-member-labels';
import { isOpenMember, toIncidentGroupMember } from './insight-group-member-fields';
import { insightGroupGlobalId } from './insight-group-route';
import { ResolveIncidentGroupDialog, type ResolveIncidentGroupTarget } from './resolve-incident-group-dialog';
import { useIncidentGroupActions } from './use-incident-group-actions';

const PAGE_SIZE = 20;
/** The device page's prefix for this tab's params, as the per-finding table has it: `incidentsStatus`, the pager's. */
const DEVICE_PREFIX = 'incidents';
const TABLE_KEY = 'device-incident-groups';
const DEVICE_PARAMS = defineParamSchema({ status: { type: 'array', default: [] } });
/** With nothing chosen the tab lists the incidents still open on the device. */
const ACTIVE: readonly MemberStatusFilter[] = ['OPEN'];
/** The row menu's accessible name, the loading row's trigger and the loaded one's. */
const ROW_ACTIONS_LABEL = 'Incident actions';

/**
 * One page of the device's findings, newest first, each the device's own part in an incident. The facets ride the
 * same operation: the Status funnel's counts, and whether the device has any incident at all.
 */
const deviceIncidentGroupsTableQuery = graphql`
  query deviceIncidentGroupsTableQuery(
    $filter: InsightFilter!
    $facetFilter: InsightFilter!
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    insights(
      filter: $filter
      sort: { field: DETECTED_AT, direction: DESC }
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          ...insightGroupMemberFields_insight
          title
          type
          severity
          insightGroupId
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
    insightFilters(filter: $facetFilter) {
      statuses {
        ...incidentMemberLabels_statusFacet
      }
    }
  }
`;

/** Where a row leads: the incident the finding is part of, or the finding itself when no incident took it in. */
function incidentHref(row: DeviceIncidentRow): string {
  return routes.incidents.details(row.insightGroupId ? insightGroupGlobalId(row.insightGroupId) : row.member.id);
}

interface DeviceIncidentGroupsTableProps {
  /** Raw `Machine.machineId`. */
  machineId: string;
  /** What a device that has never had an incident shows in place of the table. */
  emptyState: ReactNode;
  /**
   * `incident-groups` has not answered, so the tab may still be the per-finding list: the loading form leaves out the
   * Joined column, which only this one has.
   */
  unanswered: boolean;
}

/**
 * Device → Incidents with grouped incidents: each incident the device is part of, with the device's own state in it
 * (Open, Cleared, Resolved). The incidents still open on the device by default; Resolved lists the past ones.
 */
export function DeviceIncidentGroupsTable(props: DeviceIncidentGroupsTableProps) {
  return (
    <TableLayoutScope>
      <DeviceIncidentsList {...props} />
    </TableLayoutScope>
  );
}

function DeviceIncidentsList(props: DeviceIncidentGroupsTableProps) {
  const { params, setParams } = useApiParams(DEVICE_PARAMS, {
    prefix: DEVICE_PREFIX,
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const chosen = params.status.filter(isMemberStatusFilter);
  const pager = useCursorPager({
    prefix: DEVICE_PREFIX,
    pageSize: PAGE_SIZE,
    ...PAGED_LISTS.insights,
    resetOn: JSON.stringify(chosen),
  });
  const chosenKey = chosen.join(',');
  const filters = useMemo(() => {
    const picked = chosenKey ? (chosenKey.split(',') as MemberStatusFilter[]) : ACTIVE;
    const facetFilter: InsightFilter = { machineIds: [props.machineId] };
    return {
      facetFilter,
      filter: { ...facetFilter, statuses: picked.flatMap(key => MEMBER_STATUS_FILTERS[key].statuses) },
    };
  }, [chosenKey, props.machineId]);
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(filters, '', pager.variables);

  return (
    <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
      <DeviceTableLoading
        {...props}
        filters={deferredFilters}
        pageVariables={deferredPage}
        isPending={isPending}
        pager={pager}
        chosen={chosen}
        onChosenChange={status => setParams({ status })}
      />
    </StaleCursorBoundary>
  );
}

interface DeviceTableProps extends DeviceIncidentGroupsTableProps {
  filters: { filter: InsightFilter; facetFilter: InsightFilter };
  pageVariables: CursorPagerVariables;
  isPending: boolean;
  pager: UseCursorPagerReturn;
  chosen: MemberStatusFilter[];
  onChosenChange: (status: string[]) => void;
}

/** The rows' loading boundary, the whole output of its own component, under the stale-cursor boundary. */
function DeviceTableLoading(props: DeviceTableProps) {
  return (
    <LoadingSuspense bare label="Loading this device's incidents">
      <DeviceTableReader {...props} />
    </LoadingSuspense>
  );
}

function DeviceTableReader(props: DeviceTableProps) {
  const tableGrid = useTableGrid(TABLE_KEY);
  const controls = useLoadingPagedTable(DEVICE_PREFIX);
  if (useLoadingScope()) {
    const columns = deviceIncidentColumns({
      statusOptions: null,
      renderActions: pendingRowActions(ROW_ACTIONS_LABEL),
    });
    return (
      <LiveTable
        {...tableGrid}
        columns={props.unanswered ? columns.filter(column => column.id !== DEVICE_COLUMNS.joined.id) : columns}
        pageSize={PAGE_SIZE}
        stickyHeader={false}
        itemName="incident"
        {...controls}
      />
    );
  }
  return <DeviceTableLive {...props} />;
}

function DeviceTableLive({
  filters,
  pageVariables,
  isPending,
  pager,
  chosen,
  onChosenChange,
  emptyState,
}: DeviceTableProps) {
  const router = useRouter();
  const tableGrid = useTableGrid(TABLE_KEY);
  const retryKey = useRetryKey();
  const changed = useListRefreshEpoch('insights');
  const variables: DeviceQueryType['variables'] = { ...filters, ...pageVariables };
  const data = useLazyLoadQuery<DeviceQueryType>(deviceIncidentGroupsTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<DeviceQueryType>(deviceIncidentGroupsTableQuery, variables);
  const { edges, pageInfo } = data.insights;
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, prefix: DEVICE_PREFIX, refetch, isPending });
  const rows = useMemo<DeviceIncidentRow[]>(
    () =>
      edges.map(({ node }) => ({
        member: toIncidentGroupMember(node),
        title: node.title,
        type: node.type,
        severity: node.severity,
        insightGroupId: node.insightGroupId ?? null,
      })),
    [edges],
  );

  const actions = useIncidentGroupActions();
  const resolveRequires = usePermissionRequirement('INCIDENTS_MANAGE');
  const [resolveTarget, setResolveTarget] = useState<ResolveIncidentGroupTarget | null>(null);

  const statusOptions = memberStatusOptions(data.insightFilters.statuses);
  const columns = deviceIncidentColumns({
    statusOptions,
    renderActions: (row, grid) => (
      <ActionsMenuDropdown
        customTrigger={grid ? gridActionsTrigger(ROW_ACTIONS_LABEL) : undefined}
        groups={[
          {
            items: [
              ...(row.insightGroupId && isOpenMember(row.member)
                ? [
                    {
                      id: 'resolve',
                      label: 'Resolve on This Device…',
                      icon: <CheckCircleIcon className="size-6 text-ods-text-secondary" />,
                      requires: resolveRequires,
                      onClick: () =>
                        setResolveTarget({
                          id: insightGroupGlobalId(row.insightGroupId ?? ''),
                          title: row.title,
                          insightGroupId: row.insightGroupId ?? '',
                          insightIds: [row.member.id],
                        }),
                    },
                  ]
                : []),
              {
                id: 'open-incident',
                label: 'Open Incident',
                icon: <AlertTriangleIcon className="size-6 text-ods-text-secondary" />,
                onClick: () => router.push(incidentHref(row)),
              },
            ],
          },
        ]}
      />
    ),
  });
  const columnFilters = chosen.length > 0 ? [{ id: DEVICE_COLUMNS.status.id, value: chosen }] : [];
  const table = useDataTable<DeviceIncidentRow>({
    data: rows,
    columns,
    getRowId: row => row.member.id,
    enableSorting: false,
    manualPagination: true,
    manualFiltering: true,
    state: { columnFilters },
    onColumnFiltersChange: updater => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const value = next.find(entry => entry.id === DEVICE_COLUMNS.status.id)?.value;
      onChosenChange(Array.isArray(value) ? value.map(String) : []);
    },
  });

  // The facet counts every status: a device with none at all has never had an incident.
  if (!isPending && statusOptions.every(option => option.count === 0)) return emptyState;

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={PAGE_SIZE}
        stickyHeader={false}
        itemName="incident"
        isPending={isPending}
        emptyState={oneLineEmptyState(
          chosen.length > 0
            ? 'No incident has this status on this device.'
            : 'No incident is open on this device. Choose Resolved in the status filter to see past ones.',
        )}
        rowHref={incidentHref}
        pager={paged.pager}
        refresh={paged.refresh}
      />
      <ResolveIncidentGroupDialog
        key={resolveTarget ? `resolve:${resolveTarget.id}:${resolveTarget.insightIds?.join(',')}` : 'resolve-closed'}
        target={resolveTarget}
        onClose={() => setResolveTarget(null)}
        onResolve={(target, insightIds) => actions.resolve(target, insightIds, () => setResolveTarget(null))}
        isPending={actions.isResolving}
      />
    </>
  );
}
