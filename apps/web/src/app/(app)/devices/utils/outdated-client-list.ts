import {
  agentVersionStatuses,
  clientOutdatedFilter,
  DEVICE_AGENT_VERSION,
  DEVICE_AGENT_VERSION_OPTIONS,
  DEVICE_FILTER_OUTDATED,
  type DeviceStatusDisplay,
} from '@flamingo-stack/openframe-frontend-core/components/features';

/**
 * The device list's `?sort=` value that puts devices with an outdated OpenFrame client first: where the
 * outdated-client bar's Manage Devices button lands. The only sort the list takes from its address.
 */
export const OUTDATED_FIRST_SORT_PARAM = 'clientOutdated';

export interface DeviceListSort {
  field: string;
  direction: 'ASC' | 'DESC';
}

/**
 * Online first: the order every device list has unless the address asks for outdated first. By `connectivity`, not
 * `status`: on a backend that writes MANAGED every managed device has the same status, and whether it is online is
 * its connectivity.
 */
export const DEFAULT_DEVICE_LIST_SORT: DeviceListSort = { field: 'connectivity', direction: 'DESC' };

const OUTDATED_FIRST_SORT: DeviceListSort = { field: 'clientOutdated', direction: 'DESC' };

/** The list order for a `?sort=` value. Anything but {@link OUTDATED_FIRST_SORT_PARAM} is the default order. */
export function parseDeviceListSort(sort: string | null | undefined): DeviceListSort {
  return sort === OUTDATED_FIRST_SORT_PARAM ? OUTDATED_FIRST_SORT : DEFAULT_DEVICE_LIST_SORT;
}

/**
 * The Agent version picks an address holds: its own `agentVersion`, plus the OUTDATED that addresses from before the
 * Agent version group carry in `statuses` (`?statuses=OUTDATED`, the Status funnel's option then). That one leaves
 * the statuses: it is not a `DeviceStatus`, and the next filter change writes the address without it. A value that is
 * no option is dropped: it would narrow nothing, yet show as an applied filter with nothing ticked.
 */
export function readAgentVersionParams(
  statuses: readonly string[],
  agentVersion: readonly string[],
): { statuses: string[]; agentVersion: string[] } {
  const known = agentVersion.filter(value => DEVICE_AGENT_VERSION_OPTIONS.some(option => option.value === value));
  const lifecycle = statuses.filter(status => status !== DEVICE_FILTER_OUTDATED);
  const linkedOutdated = lifecycle.length !== statuses.length && !known.includes(DEVICE_AGENT_VERSION.OUTDATED);
  return { statuses: lifecycle, agentVersion: linkedOutdated ? [...known, DEVICE_AGENT_VERSION.OUTDATED] : known };
}

/** What a device list asks the server for its statuses and agent version (`agentVersionNarrowing`). */
export interface AgentVersionNarrowing {
  /**
   * The list's statuses: the picks, else the defaults; while an Agent version option is ticked, less those that never
   * show the outdated mark (`agentVersionStatuses`).
   */
  statuses: string[];
  /** The server's `clientOutdated` input: present when one side alone is ticked. */
  clientOutdated?: boolean;
  /** The statuses the Outdated / Up to date counts are taken under: what either pick would list. */
  facetStatuses: string[];
}

/**
 * The statuses a list asks for, and the `clientOutdated` it sends, for the picks in its address. With nothing picked the
 * defaults apply, so Outdated alone lists the outdated devices of the default view, never archived or deleted ones. An
 * Agent version pick, one side or both, also leaves out what can never show the outdated mark (`agentVersionStatuses`),
 * so every device it lists shows the mark (Outdated) or runs a supported client (Up to date), the list is what the
 * ticked counts add up to, and the counts are taken under the same statuses whether a side is picked yet or not.
 *
 * @param selectedAgentVersion the picks as `readAgentVersionParams` reads them.
 */
export function agentVersionNarrowing(
  selectedStatuses: readonly string[],
  selectedAgentVersion: readonly string[],
  defaultStatuses: readonly string[],
  display: DeviceStatusDisplay,
): AgentVersionNarrowing {
  const base = selectedStatuses.length > 0 ? selectedStatuses : defaultStatuses;
  const facetStatuses = agentVersionStatuses(base, display);
  if (selectedAgentVersion.length === 0) return { statuses: [...base], facetStatuses };
  const clientOutdated = clientOutdatedFilter(selectedAgentVersion);
  return { statuses: facetStatuses, ...(clientOutdated !== undefined && { clientOutdated }), facetStatuses };
}
