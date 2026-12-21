import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useLoadingPagedTable } from '@/app/hooks/use-paged-table';
import { type LoadingGroupColumnsInput, loadingGroupColumns } from './incident-groups-columns';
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
