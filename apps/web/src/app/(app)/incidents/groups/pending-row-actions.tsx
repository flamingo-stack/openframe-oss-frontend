import { RowMenuPending } from '@/app/components/shared/row-menu-pending';
import { gridActionsTrigger } from './incident-group-menu-items';

/** The columns' row-actions renderer while the rows are read: the loaded row's "…", inert, in either layout. */
export function pendingRowActions(ariaLabel: string) {
  return function renderPendingRowActions(_row: unknown, grid: boolean) {
    return <RowMenuPending trigger={grid ? gridActionsTrigger(ariaLabel) : undefined} />;
  };
}
