'use client';

import { ActionsMenuDropdown, useDataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPageInfo, UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { EmptyState, oneLineEmptyState } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import type { FilterOption } from '@/lib/filter-utils';
import { type IncidentsTab, routes } from '@/lib/routes';
import { gridActionsTrigger } from '../components/grid-actions-trigger';
import { SnoozeIncidentModal } from '../components/snooze-incident-modal';
import { groupStatusMenuItems } from './incident-group-menu-items';
import {
  GROUP_COLUMNS,
  incidentGroupColumns,
  type LoadingGroupColumnsInput,
  loadingGroupColumns,
} from './incident-groups-columns';
import {
  AFFECTED_TYPE_OPTIONS,
  fromColumnFilters,
  type GroupFilters,
  groupSortClick,
  type GroupSortField,
  type GroupSortParams,
  SEVERITY_OPTIONS,
  toColumnFilters,
  TYPE_OPTIONS,
} from './incident-groups-filters';
import { INCIDENT_GROUP_TAB_VIEWS } from './incident-groups-tab-views';
import type { IncidentGroupRow } from './insight-group-row-fields';
import { ResolveIncidentGroupDialog, type ResolveIncidentGroupTarget } from './resolve-incident-group-dialog';
import { useIncidentGroupActions } from './use-incident-group-actions';

export const GROUPS_PAGE_SIZE = 20;
export const GROUPS_TABLE_KEY = 'incident-groups';

/** The funnels' state, their options and the change a funnel makes. */
interface GroupFunnels {
  filters: GroupFilters;
  /** The tab's statuses as the Status funnel offers them; none for a single-status tab. */
  statusOptions: FilterOption[];
  /** The Affected funnel's Customer section; none until they are read. */
  customerOptions: FilterOption[];
  onChange: (filters: GroupFilters) => void;
}

/** One answer of the list's operation, whichever operation it was. */
interface GroupsPageAnswer {
  rows: IncidentGroupRow[];
  pageInfo: CursorPageInfo;
  refetch: () => Promise<void>;
}

export interface GroupsTableViewProps {
  tab: IncidentsTab;
  /** `incident-affected`: the rows name what each incident affects. */
  affected: boolean;
  /** The search the page was read with; empty for none. */
  search: string;
  isPending: boolean;
  pager: UseCursorPagerReturn;
  funnels: GroupFunnels;
  /** The field the list is ordered by, its order, and the params a sortable header's click writes. */
  sort: { field: GroupSortField; ascending: boolean; onChange: (next: GroupSortParams) => void };
  page: GroupsPageAnswer;
}

/** The table while its rows are read, in the loading scope: {@link loadingGroupColumns} and the pager's place. */
export function GroupsLoadingTable(input: LoadingGroupColumnsInput) {
  const tableGrid = useTableGrid(GROUPS_TABLE_KEY);
  const controls = useLoadingPagedTable();
  return <LiveTable {...tableGrid} columns={loadingGroupColumns(input)} pageSize={GROUPS_PAGE_SIZE} {...controls} />;
}

/** The grouped list's table over one page: its funnels, its sort, each row's ⋯ menu and the dialogs those open. */
export function GroupsTableView({
  tab,
  affected,
  search,
  isPending,
  pager,
  funnels,
  sort,
  page,
}: GroupsTableViewProps) {
  const view = INCIDENT_GROUP_TAB_VIEWS[tab];
  const tableGrid = useTableGrid(GROUPS_TABLE_KEY);
  const { rows, pageInfo, refetch } = page;
  const paged = usePagedTable({ pager, pageInfo, rowCount: rows.length, refetch, isPending });

  const actions = useIncidentGroupActions();
  const [resolveTarget, setResolveTarget] = useState<ResolveIncidentGroupTarget | null>(null);
  const columns = incidentGroupColumns({
    options: {
      type: TYPE_OPTIONS,
      severity: SEVERITY_OPTIONS,
      status: funnels.statusOptions,
      affectedType: AFFECTED_TYPE_OPTIONS,
      customer: funnels.customerOptions,
    },
    statusLocked: funnels.statusOptions.length < 2,
    affected,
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

  const sortedColumnId = sort.field === 'AFFECTED_COUNT' ? GROUP_COLUMNS.affected.id : GROUP_COLUMNS.detected.id;
  const columnFilters = toColumnFilters(funnels.filters);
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
      funnels.onChange(fromColumnFilters(next));
    },
  });

  const term = search.trim();
  const hasActiveFilters = Object.values(funnels.filters).some(values => values.length > 0);
  if (!term && !hasActiveFilters && !isPending && pager.isFirstPage && rows.length === 0) {
    const EmptyIcon = view.icon;
    return <EmptyState icon={<EmptyIcon />} title={view.empty.title} description={view.empty.description} />;
  }

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={GROUPS_PAGE_SIZE}
        isPending={isPending}
        sort={{ id: sortedColumnId, desc: !sort.ascending }}
        onSortChange={columnId => sort.onChange(groupSortClick(sortedColumnId, sort.ascending, columnId))}
        emptyState={oneLineEmptyState(
          term
            ? `No incidents found matching "${term}". Try adjusting your search.`
            : 'No incidents found. Try adjusting your filters.',
        )}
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
