import type { PolicyDevice } from './policy-device';
import { policyDeviceKey, type PolicyDeviceSelection } from './use-policy-device-selection';

interface PickerPage {
  /** The rows the server answered so far, under the picker's search and filters. */
  rows: readonly PolicyDevice[];
  /** How many devices the server counts under them. */
  filteredCount: number;
}

export interface PolicyPickerRows {
  /** The form's picks shown on the half the server does not list them in: dropped on Available, added on Selected. */
  shownDropped: PolicyDevice[];
  shownAdded: PolicyDevice[];
  available: PolicyDevice[];
  availableCount: number;
  selected: PolicyDevice[];
  selectedCount: number;
}

type Picks = Pick<PolicyDeviceSelection, 'machineIds' | 'added' | 'dropped'>;

/**
 * Both halves of the policy's picker from the server's two lists and the picks made since the form opened.
 *
 * The server lists a device by what is STORED: one the form added is still among the devices a policy can take, one it
 * dropped still among the policy's. Each is shown on the half it now belongs to as well: without a search or filter
 * all of them; with one, those the server answered under it on the other half, so nothing is matched in the browser.
 */
export function policyPickerRows(
  available: PickerPage,
  assigned: PickerPage,
  picks: Picks,
  narrowed: boolean,
): PolicyPickerRows {
  const inSet = (keys: readonly PolicyDevice[]) => {
    const set = new Set(keys.map(policyDeviceKey));
    return (device: PolicyDevice) => set.has(policyDeviceKey(device));
  };
  const dropped = narrowed ? assigned.rows.filter(inSet(picks.dropped)) : [...picks.dropped];
  const added = narrowed ? available.rows.filter(inSet(picks.added)) : [...picks.added];
  const stillPicked = assigned.rows.filter(device => picks.machineIds.has(policyDeviceKey(device)));
  const droppedLoaded = assigned.rows.length - stillPicked.length;

  return {
    shownDropped: dropped,
    shownAdded: added,
    available: [...dropped, ...available.rows],
    availableCount: available.filteredCount + dropped.length,
    selected: [...added, ...stillPicked],
    selectedCount: narrowed ? added.length + assigned.filteredCount - droppedLoaded : picks.machineIds.size,
  };
}
