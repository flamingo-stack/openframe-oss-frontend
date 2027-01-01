'use client';

/**
 * The IMPERATIVE half of the device data layer — the reads that can't be a hook.
 *
 * The list, the pickers and the filter facets are Relay hooks over
 * `src/graphql/devices/`. What lives here is what a hook can't serve: a
 * react-query `queryFn` (the ticket-form autocomplete), a singleton service (the
 * dashboard counters), a cursor walk (the whole-fleet lookup), and the detail
 * node that `useDeviceDetails` merges with Fleet and MeshCentral.
 *
 * Each function owns its document, variables, response unwrapping and
 * node → `Device` transform, so callers get `Device` objects or plain counts and
 * never see a GraphQL envelope.
 */

import type { DeviceFilterInput } from '@flamingo-stack/openframe-frontend-core/components/features';
import { fetchQuery } from 'relay-runtime';
import type { devicesPageRelayQuery as DevicesPageRelayQueryType } from '@/__generated__/devicesPageRelayQuery.graphql';
import { extractGraphQlData } from '@/app/(app)/tickets/utils/graphql';
import { devicesPageRelayQuery } from '@/graphql/devices/devices-page-relay';
import { toRelayDeviceFilter } from '@/graphql/devices/to-relay-device-filter';
import { apiClient } from '@/lib/api-client';
import { MissingRecordError } from '@/lib/missing-record';
import { getRelayEnvironment } from '@/lib/relay/environment';
import type { Device, DeviceGraphQlNode, GraphQlResponse } from '../types/device.types';
import { readMachineEdges } from '../utils/read-machine';
import {
  GET_DEVICE_ORGANIZATION_COUNTS_QUERY,
  GET_DEVICE_QUERY,
  GET_DEVICE_STATUS_COUNTS_QUERY,
} from './devices-queries';

/**
 * Page size of the Devices list (one page per read, First · Prev · Next). Lives here rather than in the panel because
 * the panel and this module are the two places that need it, and the data layer is the one both can import without a
 * cycle.
 */
export const DEVICES_PAGE_SIZE = 20;

/** Page size used when a caller needs the whole fleet, to cut round-trips. */
export const DEVICES_BULK_PAGE_SIZE = 100;

export interface DevicesPageInfo {
  hasNextPage: boolean;
  hasPreviousPage?: boolean;
  startCursor?: string;
  endCursor?: string;
}

export interface DevicesPage {
  devices: Device[];
  pageInfo: DevicesPageInfo;
  filteredCount: number;
}

export interface DevicesQueryVariables {
  filter?: DeviceFilterInput;
  search?: string;
  first?: number;
  after?: string | null;
}

/** Status value → device count, plus the total matching the same filter. */
export interface DeviceStatusCounts {
  filteredCount: number;
  byStatus: ReadonlyMap<string, number>;
  /** ONLINE / OFFLINE counts of the same devices. */
  byConnectivity: ReadonlyMap<string, number>;
}

/** Organization id → device count. */
export type DeviceOrganizationCounts = ReadonlyMap<string, number>;

interface DeviceStatusCountsResponse {
  deviceFilters: {
    filteredCount: number;
    statuses?: Array<{ value: string; count: number }>;
    connectivity?: Array<{ value: string; count: number }>;
  };
}

interface DeviceOrganizationCountsResponse {
  deviceFilters: {
    organizationIds?: Array<{ value: string; count: number }>;
  };
}

/**
 * Turns any device request failure — transport, empty body, GraphQL `errors` —
 * into a single thrown `Error`, so every device hook surfaces failures the same
 * way instead of each re-deriving its own message. The error keeps the backend's
 * code, so a refused read is not asked again.
 */
async function postDeviceQuery<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  // oxlint-disable-next-line eslint-js/no-restricted-syntax -- lint reports the address below; older than the rule, moves to Relay when the feature is reworked
  return extractGraphQlData(await apiClient.post<GraphQlResponse<T>>('/api/graphql', { query, variables }));
}

/**
 * One page of devices, already transformed into `Device` list items.
 *
 * Imperative (`fetchQuery`) rather than a hook, for the callers that need
 * devices outside React's render — a react-query `queryFn`, or the cursor walk
 * below. It runs the SAME document the suspending pickers use, so the rows land
 * in the Relay store as normalized `Machine` records either way.
 */
export async function fetchDevicesPage({
  filter,
  search = '',
  first = DEVICES_PAGE_SIZE,
  after = null,
}: DevicesQueryVariables = {}): Promise<DevicesPage> {
  const data = await fetchQuery<DevicesPageRelayQueryType>(getRelayEnvironment(), devicesPageRelayQuery, {
    filter: toRelayDeviceFilter(filter),
    search: search || null,
    first,
    after,
  }).toPromise();

  // `toPromise()` resolves undefined if the observable completes without
  // emitting. Falling through to an empty page would let `fetchAllDevices`
  // cache "the fleet is empty" as a SUCCESS, and the monitoring tables would
  // render every Fleet host unenriched instead of showing an error.
  if (!data?.devices) {
    throw new Error('No device data received from server');
  }

  return {
    devices: readMachineEdges(data.devices.edges),
    pageInfo: {
      hasNextPage: data.devices.pageInfo?.hasNextPage ?? false,
      endCursor: data.devices.pageInfo?.endCursor ?? undefined,
    },
    filteredCount: data.devices.filteredCount ?? 0,
  };
}

/**
 * Every device matching `filter`, following the cursor to exhaustion.
 *
 * For callers that need the fleet as a lookup table (monitoring tables mapping
 * Fleet hosts back to devices), not for anything the user scrolls.
 */
export async function fetchAllDevices({
  filter,
  search = '',
  first = DEVICES_BULK_PAGE_SIZE,
}: Omit<DevicesQueryVariables, 'after'> = {}): Promise<Device[]> {
  const all: Device[] = [];
  let after: string | null = null;

  for (;;) {
    const page = await fetchDevicesPage({ filter, search, first, after });
    all.push(...page.devices);

    const { hasNextPage, endCursor } = page.pageInfo;
    // Four ways to stop, because only the first is the server behaving: no
    // successor, a null cursor, a cursor that did not move, or a page that came
    // back empty while still claiming more. The walk is unbounded, so any of the
    // last three would otherwise spin forever.
    if (!hasNextPage || !endCursor || endCursor === after || page.devices.length === 0) return all;
    after = endCursor;
  }
}

/** Status breakdown + total — the dashboard stat cards. One backend facet query each. */
export async function fetchDeviceStatusCounts(filter: DeviceFilterInput = {}): Promise<DeviceStatusCounts> {
  const data = await postDeviceQuery<DeviceStatusCountsResponse>(GET_DEVICE_STATUS_COUNTS_QUERY, {
    filter: toRelayDeviceFilter(filter),
  });

  return {
    filteredCount: data.deviceFilters.filteredCount ?? 0,
    byStatus: new Map((data.deviceFilters.statuses ?? []).map(entry => [entry.value, entry.count])),
    byConnectivity: new Map((data.deviceFilters.connectivity ?? []).map(entry => [entry.value, entry.count])),
  };
}

/**
 * Per-organization device counts.
 *
 * NOTE: the backend's organization facet EXCLUDES the `organizationIds` filter from its own
 * WHERE clause (self-exclusion faceting — see `PinotClientDeviceRepository.getOrganizationFilterOptions`),
 * so passing one narrows nothing: the map always covers every organization in the tenant.
 * Callers key their cache on it and read the ids they care about; extra entries are harmless.
 */
export async function fetchDeviceOrganizationCounts(filter: DeviceFilterInput = {}): Promise<DeviceOrganizationCounts> {
  const data = await postDeviceQuery<DeviceOrganizationCountsResponse>(GET_DEVICE_ORGANIZATION_COUNTS_QUERY, {
    filter: toRelayDeviceFilter(filter),
  });

  return new Map((data.deviceFilters.organizationIds ?? []).map(entry => [entry.value, entry.count]));
}

/**
 * The raw GraphQL node for one device. Detail-only fields (`installedAgents`)
 * come with it; `useDeviceDetails` merges it with Fleet and MeshCentral.
 */
export async function fetchDeviceNode(machineId: string): Promise<DeviceGraphQlNode> {
  const data = await postDeviceQuery<{ device: DeviceGraphQlNode | null }>(GET_DEVICE_QUERY, { machineId });
  if (!data.device) {
    throw new MissingRecordError('Device not found');
  }
  return data.device;
}
