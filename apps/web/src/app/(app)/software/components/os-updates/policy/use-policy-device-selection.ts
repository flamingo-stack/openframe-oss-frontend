'use client';

import { useState } from 'react';
import type { Device } from '@/app/(app)/devices/types/device.types';

/** The policy names devices by `machineId`; a loading row (`loadingPlaceholderRows`) holds its id only. */
export const policyDeviceKey = (device: Device) => device.machineId || device.id;

export interface PolicyDeviceSelection {
  /** Every device the policy will name on Save: the stored ones still picked, and the ones picked here. */
  machineIds: ReadonlySet<string>;
  /** Picked here and not stored yet: the server lists them among the devices a policy can take, not the policy's. */
  added: readonly Device[];
  /** Stored and dropped here: the server still lists them as the policy's, not among the devices it can take. */
  dropped: readonly Device[];
  add: (devices: readonly Device[]) => void;
  remove: (devices: readonly Device[]) => void;
}

/**
 * The policy's devices until Save. The API writes a policy's `machineIds` whole, so the picks are the form's, while
 * the lists they are made from are the server's (search, filters, paging). The devices touched here are kept, so the
 * picker can show a pick on the half the server does not list it in yet.
 */
export function usePolicyDeviceSelection(storedMachineIds: readonly string[]): PolicyDeviceSelection {
  const [stored] = useState(() => new Set(storedMachineIds));
  const [machineIds, setMachineIds] = useState<ReadonlySet<string>>(() => new Set(storedMachineIds));
  const [touched, setTouched] = useState<ReadonlyMap<string, Device>>(() => new Map());

  const touch = (devices: readonly Device[]) =>
    setTouched(current => new Map([...current, ...devices.map(device => [policyDeviceKey(device), device] as const)]));
  const add = (devices: readonly Device[]) => {
    setMachineIds(current => new Set([...current, ...devices.map(policyDeviceKey)]));
    touch(devices);
  };
  const remove = (devices: readonly Device[]) => {
    const gone = new Set(devices.map(policyDeviceKey));
    setMachineIds(current => new Set([...current].filter(id => !gone.has(id))));
    touch(devices);
  };

  const touchedDevices = [...touched.values()];
  return {
    machineIds,
    added: touchedDevices.filter(
      device => machineIds.has(policyDeviceKey(device)) && !stored.has(policyDeviceKey(device)),
    ),
    dropped: touchedDevices.filter(
      device => stored.has(policyDeviceKey(device)) && !machineIds.has(policyDeviceKey(device)),
    ),
    add,
    remove,
  };
}
