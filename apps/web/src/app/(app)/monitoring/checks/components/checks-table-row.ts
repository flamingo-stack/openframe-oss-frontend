import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { Check } from '../utils/check-transform';

/** What a row does where its switch and menu are shown; with roles off a reader's rows have none. */
export interface CheckRowActions {
  /** The switch and the menu are drawn disabled with no reason: a write is running, or the access is not known yet. */
  busy: boolean;
  /** Manage on Monitoring (RBAC): unmet, the switch and the menu are drawn disabled with the reason. */
  requires: ActionRequirement;
  toggle: (enabled: boolean) => void;
  editDefault: () => void;
  addOverride: () => void;
}

/**
 * A row and everything its cells draw. It rides IN the row data, not in the column closures: the table
 * memoizes a row on its object, so a cell reading the columns' closure would keep what it saw first.
 * `check` is absent on a loading row, whose cells draw their loading forms.
 */
export interface CheckTableRow {
  id: string;
  check?: Check;
  actions?: CheckRowActions | null;
  open?: () => void;
}
