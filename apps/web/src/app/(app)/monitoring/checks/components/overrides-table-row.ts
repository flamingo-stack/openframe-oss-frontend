import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { Check, CheckOverride } from '../utils/check-transform';

/** What an exception row does where its edit and delete are shown; with roles off a reader's rows have none. */
export interface OverrideRowActions {
  /** Edit and Delete are drawn disabled with no reason: whether they may edit is not known yet. */
  busy: boolean;
  /** Manage on Monitoring (RBAC): unmet, Edit and Delete are drawn disabled with the reason. */
  requires: ActionRequirement;
  edit: () => void;
  delete: () => void;
}

/** The customer's devices or the device itself; none for a tag, which the device list cannot filter by alone. */
export interface OverrideDevicesTarget {
  label: string;
  href: string;
}

export interface OverrideTableRow {
  id: string;
  check: Check;
  override: CheckOverride;
  devices: OverrideDevicesTarget | null;
  actions: OverrideRowActions | null;
}
