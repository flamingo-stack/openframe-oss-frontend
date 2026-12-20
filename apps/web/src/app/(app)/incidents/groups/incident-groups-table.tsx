'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Filter02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  ActionsMenuDropdown,
  Button,
  FilterModal,
  PageLayout,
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
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  incidentGroupsTableQuery as GroupsQueryType,
  InsightGroupFilter,
  InsightGroupSortInput,
} from '@/__generated__/incidentGroupsTableQuery.graphql';
import { EmptyState, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { readCursor, StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { InsightSeverity, InsightStatus, InsightType } from '@/generated/schema-enums';
import { knownValues } from '@/lib/exhaustive-map';
import type { FilterOption } from '@/lib/filter-utils';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { type IncidentsTab, routes } from '@/lib/routes';
import { gridActionsTrigger } from '../components/grid-actions-trigger';
import { INCIDENT_TAB_VIEWS } from '../components/incidents-tabs';
import { SnoozeIncidentModal } from '../components/snooze-incident-modal';
import { INCIDENT_STATUS_LABELS } from '../utils/incident-labels';
import { groupStatusMenuItems, incidentSettingsAction } from './incident-group-menu-items';
import { GROUP_COLUMNS, incidentGroupColumns, loadingGroupColumns } from './incident-groups-columns';
import {
  enumOptions,
  fromColumnFilters,
  GROUP_LIST_PARAMS,
  type GroupFilters,
  SEVERITY_OPTIONS,
  toColumnFilters,
  TYPE_OPTIONS,
} from './incident-groups-filters';
import { INCIDENT_GROUP_TAB_VIEWS } from './incident-groups-tab-views';
import { type IncidentGroupRow, toIncidentGroupRow } from './insight-group-row-fields';
import { ResolveIncidentGroupDialog, type ResolveIncidentGroupTarget } from './resolve-incident-group-dialog';
import { useIncidentGroupActions } from './use-incident-group-actions';

const PAGE_SIZE = 20;
const TABLE_KEY = 'incident-groups';

/**
 * One page of incidents, its cursor in the URL. The API has no facets and no count for groups: the funnels offer every
 * value the enum has, and the range shows no total.
 */
const incidentGroupsTableQuery = graphql`
  query incidentGroupsTableQuery(
    $filter: InsightGroupFilter!
    $sort: InsightGroupSortInput!
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    insightGroups(filter: $filter, sort: $sort, first: $first, after: $after, last: $last, before: $before) {
      edges {
        node {
          ...insightGroupRowFields_insightGroup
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

interface IncidentGroupsTableProps {
  tab: IncidentsTab;
  /**
   * `incident-groups` has not answered, so the page may still be the per-finding list. The loading form then draws only
   * what both lists have: no Settings button, no Detected column, and a bar where their titles differ.
   */
  unanswered: boolean;
}

/**
 * One tab of the grouped Incidents page: one row per incident (a problem at a customer, however many devices have it),
 * narrowed by category, severity and status, ordered by when it was detected.
 */
export function IncidentGroupsTable({ tab, unanswered }: IncidentGroupsTableProps) {
  const { title } = INCIDENT_GROUP_TAB_VIEWS[tab];
  const router = useRouter();
  return (
    <PageLayout
      title={title}
      loading={unanswered && title !== INCIDENT_TAB_VIEWS[tab].title}
      actions={unanswered ? undefined : [incidentSettingsAction(() => router.push(routes.incidents.settings))]}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      <TableLayoutScope fill>
        <IncidentGroupsList tab={tab} unanswered={unanswered} />
      </TableLayoutScope>
    </PageLayout>
  );
}

function IncidentGroupsList({ tab, unanswered }: IncidentGroupsTableProps) {
  const view = INCIDENT_GROUP_TAB_VIEWS[tab];
  const { params, setParams } = useApiParams(GROUP_LIST_PARAMS, {
    resetKeys: CURSOR_PAGER_KEYS,
    resetHistory: 'push',
  });
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const ascending = params.sortDir === 'asc';
  const { type, severity, status } = params;
  const pager = useCursorPager({
    pageSize: PAGE_SIZE,
    ...PAGED_LISTS.insightGroups,
    resetOn: JSON.stringify({ type, severity, status, ascending }),
  });
  // URL params are untyped strings: only real enum members reach the query and the funnels, and a status only when
  // the tab lists it.
  const { query, filters } = useMemo(() => {
    const types = knownValues(InsightType, type);
    const severities = knownValues(InsightSeverity, severity);
    const statuses =
      view.statuses.length > 1 ? knownValues(InsightStatus, status).filter(value => view.statuses.includes(value)) : [];
    const filter: InsightGroupFilter = {
      statuses: statuses.length > 0 ? statuses : [...view.statuses],
      ...(types.length > 0 && { types }),
      ...(severities.length > 0 && { severities }),
    };
    const sort: InsightGroupSortInput = { field: 'DETECTED_AT', direction: ascending ? 'ASC' : 'DESC' };
    return { query: { filter, sort }, filters: { type: types, severity: severities, status: statuses } };
  }, [type, severity, status, ascending, view.statuses]);
  const { deferredFilters, deferredPage, isPending } = useDeferredQuery(query, '', pager.variables);
  const statusOptions = enumOptions(view.statuses, INCIDENT_STATUS_LABELS);

  return (
    <div className="flex flex-col">
      <div className="flex justify-end pb-[var(--spacing-system-s)] content-md:hidden">
        <Button
          variant="outline"
          size="icon"
          onClick={() => setMobileFilterOpen(true)}
          aria-label="Open filters"
          leftIcon={<Filter02Icon className="text-ods-text-primary" />}
        />
      </div>
      <StaleCursorBoundary cursor={readCursor(deferredPage)} onStaleCursor={pager.dropCursor}>
        <GroupsTableLoading
          tab={tab}
          unanswered={unanswered}
          query={deferredFilters}
          pageVariables={deferredPage}
          isPending={isPending}
          pager={pager}
          filters={filters}
          statusOptions={statusOptions}
          onFiltersChange={next => setParams(next)}
          sort={{ ascending, onToggle: () => setParams({ sortDir: ascending ? 'desc' : 'asc' }) }}
        />
      </StaleCursorBoundary>
      <FilterModal
        isOpen={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        filterGroups={[
          { id: GROUP_COLUMNS.incident.id, title: 'Category', options: TYPE_OPTIONS },
          { id: GROUP_COLUMNS.severity.id, title: 'Severity', options: SEVERITY_OPTIONS },
          ...(statusOptions.length > 1
            ? [{ id: GROUP_COLUMNS.status.id, title: 'Status', options: statusOptions }]
            : []),
        ]}
        onFilterChange={next =>
          setParams(fromColumnFilters(Object.entries(next).map(([id, value]) => ({ id, value }))))
        }
        currentFilters={filters}
      />
    </div>
  );
}

interface GroupsTableProps extends IncidentGroupsTableProps {
  query: { filter: InsightGroupFilter; sort: InsightGroupSortInput };
  pageVariables: CursorPagerVariables;
  isPending: boolean;
  pager: UseCursorPagerReturn;
  filters: GroupFilters;
  /** The tab's statuses as the Status funnel offers them; none for a single-status tab. */
  statusOptions: FilterOption[];
  onFiltersChange: (filters: GroupFilters) => void;
  /** The Detected column's order and its header's click. */
  sort: { ascending: boolean; onToggle: () => void };
}

/** The rows' loading boundary, the whole output of its own component, under the stale-cursor boundary. */
function GroupsTableLoading(props: GroupsTableProps) {
  return (
    <LoadingSuspense bare label="Loading incidents">
      <GroupsTableReader {...props} />
    </LoadingSuspense>
  );
}

function GroupsTableReader(props: GroupsTableProps) {
  const tableGrid = useTableGrid(TABLE_KEY);
  const controls = useLoadingPagedTable();
  if (useLoadingScope()) {
    const { tab, unanswered, statusOptions } = props;
    return (
      <LiveTable
        {...tableGrid}
        columns={loadingGroupColumns({ tab, unanswered, statusLocked: statusOptions.length < 2 })}
        pageSize={PAGE_SIZE}
        {...controls}
      />
    );
  }
  return <GroupsTableLive {...props} />;
}

function GroupsTableLive({
  tab,
  query,
  pageVariables,
  isPending,
  pager,
  filters,
  statusOptions,
  onFiltersChange,
  sort,
}: GroupsTableProps) {
  const view = INCIDENT_GROUP_TAB_VIEWS[tab];
  const tableGrid = useTableGrid(TABLE_KEY);
  const retryKey = useRetryKey();
  // An action here or on an incident's page marks the incidents lists changed: the page is read again.
  const changed = useListRefreshEpoch('insights');
  const variables: GroupsQueryType['variables'] = { ...query, ...pageVariables };
  const data = useLazyLoadQuery<GroupsQueryType>(incidentGroupsTableQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${changed}`,
  });
  const refetch = useRefetchPage<GroupsQueryType>(incidentGroupsTableQuery, variables);
  const { edges, pageInfo } = data.insightGroups;
  const paged = usePagedTable({ pager, pageInfo, rowCount: edges.length, refetch, isPending });
  // TanStack keys its row model on `data`'s identity: the rows change only with the answer.
  const rows = useMemo(() => edges.map(edge => toIncidentGroupRow(edge.node)), [edges]);

  const actions = useIncidentGroupActions();
  const [resolveTarget, setResolveTarget] = useState<ResolveIncidentGroupTarget | null>(null);
  const columns = incidentGroupColumns({
    options: { type: TYPE_OPTIONS, severity: SEVERITY_OPTIONS, status: statusOptions },
    statusLocked: statusOptions.length < 2,
    renderRowActions: (row: IncidentGroupRow, grid: boolean) => {
      const items = groupStatusMenuItems(row, actions, () =>
        setResolveTarget({ id: row.id, title: row.title, insightGroupId: row.insightGroupId }),
      );
      if (items.length === 0) return null;
      return (
        <ActionsMenuDropdown
          groups={[{ items }]}
          customTrigger={grid ? gridActionsTrigger('Incident actions') : undefined}
        />
      );
    },
  });

  const columnFilters = toColumnFilters(filters);
  const table = useDataTable<IncidentGroupRow>({
    data: rows,
    columns,
    getRowId: row => row.id,
    enableSorting: false,
    manualPagination: true,
    manualFiltering: true,
    state: { columnFilters },
    onColumnFiltersChange: updater => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      onFiltersChange(fromColumnFilters(next));
    },
  });

  const hasActiveFilters = Object.values(filters).some(values => values.length > 0);
  if (!hasActiveFilters && !isPending && pager.isFirstPage && rows.length === 0) {
    const EmptyIcon = view.icon;
    return <EmptyState icon={<EmptyIcon />} title={view.empty.title} description={view.empty.description} />;
  }

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={PAGE_SIZE}
        isPending={isPending}
        sort={{ id: GROUP_COLUMNS.detected.id, desc: !sort.ascending }}
        onSortChange={sort.onToggle}
        emptyState={oneLineEmptyState('No incidents found. Try adjusting your filters.')}
        rowHref={(row: IncidentGroupRow) => routes.incidents.details(row.id)}
        pager={paged.pager}
        refresh={paged.refresh}
      />
      <ResolveIncidentGroupDialog
        key={resolveTarget ? `resolve:${resolveTarget.id}` : 'resolve-closed'}
        target={resolveTarget}
        onClose={() => setResolveTarget(null)}
        onResolve={(target, insightIds) => actions.resolve(target, insightIds, () => setResolveTarget(null))}
        isPending={actions.isResolving}
      />
      <SnoozeIncidentModal
        key={actions.snoozeTarget ? `snooze:${actions.snoozeTarget.id}` : 'snooze-closed'}
        open={actions.snoozeTarget !== null}
        onOpenChange={open => !open && actions.cancelSnooze()}
        onConfirm={actions.confirmSnooze}
        isPending={actions.isSnoozing}
      />
    </>
  );
}
