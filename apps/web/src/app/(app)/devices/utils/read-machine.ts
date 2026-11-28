'use client';

import type { deviceFields_machine$key } from '@/__generated__/deviceFields_machine.graphql';
import type { Device } from '../types/device.types';
import { machineToDevice } from './device-transform';

/** Maps a device connection's edges to `Device` rows, skipping null edges. */
export function readMachineEdges(
  edges: ReadonlyArray<{ readonly node?: deviceFields_machine$key | null } | null | undefined> | null | undefined,
): Device[] {
  return (edges ?? []).flatMap(edge => (edge?.node ? [machineToDevice(edge.node)] : []));
}

/** What only the Devices list selects beside the shared fragment: its query's hook reads them and passes them in. */
export type ListedMachineFields = Required<Pick<Device, 'unreadNotificationCount' | 'clientOutdated'>>;

/**
 * A Devices-list row: the machine, with the viewer's unread notifications about it and the server's outdated-client
 * flag, which only that list selects. They sit beside the fragment, not in it, so the list's hook reads them off the
 * node and hands them over explicitly ("not selected" stays apart from "none").
 */
export function listedMachineToDevice(ref: deviceFields_machine$key, listed: ListedMachineFields): Device {
  return { ...machineToDevice(ref), ...listed };
}
