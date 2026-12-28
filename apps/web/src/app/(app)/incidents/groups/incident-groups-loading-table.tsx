import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useLoadingPagedTable } from '@/app/hooks/use-paged-table';
import type { IncidentsTab } from '@/lib/routes';
import { GROUP_COLUMNS, incidentGroupColumns } from './incident-groups-columns';
import { pendingTabRowActions } from './incident-groups-tab-views';
import { GROUPS_PAGE_SIZE, GROUPS_TABLE_KEY } from './incident-groups-table-view';

/**
 * The grouped list's table while its rows are read, in the loading scope: {@link loadingGroupColumns} and the pager's
 * place.
 */
export function GroupsLoadingTable(input: LoadingGroupColumnsInput) {
  const tableGrid = useTableGrid(GROUPS_TABLE_KEY);
  const controls = useLoadingPagedTable();
  return <LiveTable {...tableGrid} columns={loadingGroupColumns(input)} pageSize={GROUPS_PAGE_SIZE} {...controls} />;
}

interface LoadingGroupColumnsInput {
  tab: IncidentsTab;
  statusLocked: boolean;
  affected: boolean;
  withSource: boolean;
  /** `incident-groups` has not answered: without Detected, the one column the per-finding list has no place for. */
  unanswered: boolean;
}

/** The columns while the rows are read: pending funnels, and the inert "…" on a tab whose rows have a menu. */
function loadingGroupColumns({ tab, statusLocked, affected, withSource, unanswered }: LoadingGroupColumnsInput) {
  const columns = incidentGroupColumns({
    options: null,
    statusLocked,
    affected,
    withSource,
    renderRowActions: pendingTabRowActions(tab),
  });
  return unanswered ? columns.filter(column => column.id !== GROUP_COLUMNS.detected.id) : columns;
}
