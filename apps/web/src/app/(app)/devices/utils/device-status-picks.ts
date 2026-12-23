import {
  DEFAULT_DEVICES_LIST_STATUSES,
  DEFAULT_VISIBLE_STATUSES,
  DEVICE_MDM_FILTER_OPTIONS,
  offersManagedStatus,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import type { MdmStatus } from '@/generated/schema-enums';
import { readAgentVersionParams } from './outdated-client-list';

/** A filter in the address the list does not apply: one stable empty value, so the memos over it hold. */
export const NOT_APPLIED: string[] = [];

// The library's MDM options restate values of the schema's MdmStatus, on purpose only some of them, so the check runs
// from the library's side: an option the schema does not have fails to type-check here. At run time
// `toRelayDeviceFilter` would drop it without an error.
type SchemaMdmStatus<Option extends MdmStatus> = Option;
export type MdmFilterOptionsInSchema = SchemaMdmStatus<(typeof DEVICE_MDM_FILTER_OPTIONS)[number]['value']>;

/**
 * A link from before the lifecycle / connectivity split (`?statuses=ONLINE`, from a bookmark, a dashboard card or a
 * notification) read in today's terms: ONLINE / OFFLINE are the status MANAGED plus that connectivity. Both of them
 * name every managed device, so connectivity stays open then. An explicit `connectivity` wins.
 */
export function translateLegacyDeviceStatuses(
  statuses: readonly string[],
  connectivity: readonly string[],
): { statuses: string[]; connectivity: string[] } {
  const legacy = statuses.filter(s => s === 'ONLINE' || s === 'OFFLINE');
  if (legacy.length === 0) return { statuses: [...statuses], connectivity: [...connectivity] };
  const rest = statuses.filter(s => s !== 'ONLINE' && s !== 'OFFLINE');
  return {
    statuses: rest.includes('MANAGED') ? rest : [...rest, 'MANAGED'],
    connectivity: connectivity.length > 0 || legacy.length === 2 ? [...connectivity] : legacy,
  };
}

/** What a list with this status scope lists while no status is picked: its scope, else the Devices list's Managed. */
export function defaultDeviceStatuses(statusOptions: readonly string[] | undefined): readonly string[] {
  return statusOptions ?? DEFAULT_DEVICES_LIST_STATUSES;
}

/** What a list with this status scope offers to pick: its scope, else the Devices list's Pending and Managed. */
export function offeredDeviceStatuses(statusOptions: readonly string[] | undefined): readonly string[] {
  return statusOptions ?? DEFAULT_VISIBLE_STATUSES;
}

/**
 * The picked statuses the list applies: a status it does not offer is dropped, and exactly its defaults read as no
 * pick, so `?statuses=` stays out of the URL and nothing looks checked.
 */
export function normalizeDeviceStatuses(
  picked: readonly string[],
  statusOptions: readonly string[] | undefined,
): string[] {
  const offered = offeredDeviceStatuses(statusOptions);
  const defaults = defaultDeviceStatuses(statusOptions);
  const statuses = picked.filter(s => offered.includes(s));
  const isDefault = statuses.length === defaults.length && defaults.every(s => statuses.includes(s));
  return isDefault ? [] : statuses;
}

/** The picks of a device list's status funnel, by group. */
export interface DeviceStatusPicks {
  statuses: string[];
  connectivity: string[];
  agentVersion: string[];
  mdmStatuses: string[];
}

/**
 * A device list's status, connectivity, agent version and MDM picks as it applies them, from what its address holds:
 * old links read in today's terms, statuses within its scope (`statusOptions`, omitted for the Devices list's), MDM
 * statuses the funnel offers. A list without Managed (the Trash) draws no Connectivity, Agent version or MDM group, so
 * nothing could show or clear those picks and they narrow nothing. The list's URL hooks and the page context Mingo is
 * sent both read the address through it.
 *
 * @param windowsMdm the `windows-mdm` gate is on: without it there is no MDM group, so its picks narrow nothing.
 */
export function readDeviceStatusPicks(
  statusOptions: readonly string[] | undefined,
  address: { [group in keyof DeviceStatusPicks]: readonly string[] },
  windowsMdm: boolean,
): DeviceStatusPicks {
  const legacy = translateLegacyDeviceStatuses(address.statuses, address.connectivity);
  const linked = readAgentVersionParams(legacy.statuses, address.agentVersion);
  const offersManaged = offersManagedStatus(statusOptions);
  return {
    statuses: normalizeDeviceStatuses(linked.statuses, statusOptions),
    connectivity: offersManaged ? legacy.connectivity : NOT_APPLIED,
    agentVersion: offersManaged ? linked.agentVersion : NOT_APPLIED,
    mdmStatuses:
      offersManaged && windowsMdm
        ? address.mdmStatuses.filter(value => DEVICE_MDM_FILTER_OPTIONS.some(option => option.value === value))
        : NOT_APPLIED,
  };
}
