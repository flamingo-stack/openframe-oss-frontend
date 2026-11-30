'use client';

import { readInlineData } from 'relay-runtime';
import type { deviceDirectoryFields_machine$key } from '@/__generated__/deviceDirectoryFields_machine.graphql';
import type { deviceFields_machine$key } from '@/__generated__/deviceFields_machine.graphql';
import { deviceDirectoryFieldsFragment } from '@/graphql/devices/device-directory-fields';
import type { Device } from '../types/device.types';
import { type ListedMachineFields, listedMachineToDevice } from './read-machine';

type DeviceDirectoryCells = Pick<
  Device,
  'directorySources' | 'directoryUserLink' | 'directoryUserName' | 'directoryUserCount'
>;

/** The USER and SOURCES cells of a Devices-list row (`deviceDirectoryFields_machine`). */
export function machineDirectoryToDevice(ref: deviceDirectoryFields_machine$key): DeviceDirectoryCells {
  const machine = readInlineData(deviceDirectoryFieldsFragment, ref);
  return {
    directorySources: machine.directorySources,
    directoryUserLink: machine.directoryUserLink,
    directoryUserName: machine.directoryUserName,
    directoryUserCount: machine.directoryUserIds.length,
  };
}

/**
 * A Devices-list row with its USER and SOURCES cells: {@link listedMachineToDevice}'s row, merged with this machine's
 * own cells.
 */
export function directoryListedMachineToDevice(
  ref: deviceFields_machine$key & deviceDirectoryFields_machine$key,
  listed: ListedMachineFields,
): Device {
  return { ...listedMachineToDevice(ref, listed), ...machineDirectoryToDevice(ref) };
}
