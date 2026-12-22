'use client';

import { GRID_ACTION_BUTTON_CLASS } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Ellipsis01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  ActionsMenuDropdown,
  type ActionsMenuGroup,
  Button,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { RowMenuPending } from '@/app/components/shared/row-menu-pending';

type RowMenuCellProps = { grid?: boolean } & (
  | { groups: ActionsMenuGroup[]; loading?: never }
  /** The row is still read: its "…", inert, as every list draws it then (`RowMenuPending`). */
  | { loading: true; groups?: never }
);

/**
 * A row's "…" menu. In card rows the menu's own outlined trigger; in a grid table's action column the bare 40px
 * button (the column is the box), as the grid's other row actions are.
 */
export function RowMenuCell({ groups, grid = false, loading }: RowMenuCellProps) {
  const trigger = grid ? (
    <Button
      variant="transparent"
      size="icon"
      className={GRID_ACTION_BUTTON_CLASS}
      aria-label="More actions"
      leftIcon={<Ellipsis01Icon className="size-5" />}
    />
  ) : undefined;
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      {loading ? <RowMenuPending trigger={trigger} /> : <ActionsMenuDropdown groups={groups} customTrigger={trigger} />}
    </div>
  );
}
