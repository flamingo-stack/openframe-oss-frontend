import { MachineUse } from '@/generated/schema-enums';
import type { PersonOption } from './requester-form';

/**
 * New ticket's suggestions from the primary user of a device (17tkuw6e7w4; CONTRACT.md 0.15 t6, "Suggestion on New
 * ticket"; prototype tab 9, Requester rules): picking a person suggests their devices, picking a device suggests its
 * primary user, a mismatch warns and never blocks (F81), and a shared device suggests nobody (F128). No operation of
 * its own: `Profile.devices` for the person, `Machine.primaryUser` for the device.
 */

/** One of the person's devices, as New ticket's Device field takes it (`deviceId` is `Machine.machineId`). */
export interface SuggestedDevice {
  machineId: string;
  name: string;
  /** The device's customer; null when the device has none. */
  organizationId: string | null;
}

/** The device picked on New ticket, with what it is to people. */
export interface PickedDeviceUse {
  name: string;
  /** Null for a value this build does not know yet. */
  use: MachineUse | null;
  /** Its primary user; null when nobody is. */
  primaryUser: PersonOption | null;
}

/**
 * The devices to suggest for the picked person: theirs at the ticket's customer (the Device field offers only that
 * customer's devices), while no device is picked. None while the ticket has no customer.
 */
export function devicesToSuggest(
  devices: readonly SuggestedDevice[],
  organizationId: string | null | undefined,
  deviceId: string | null | undefined,
): SuggestedDevice[] {
  if (deviceId || !organizationId) return [];
  return devices.filter(device => device.organizationId === organizationId);
}

/** The person to suggest for the picked device: its primary user, while no requester is picked. A shared one: nobody. */
export function personToSuggest(
  device: PickedDeviceUse | null,
  requesterId: string | null | undefined,
): PersonOption | null {
  if (!device || requesterId || device.use === MachineUse.SHARED) return null;
  return device.primaryUser;
}

/**
 * The warning when the picked person is not the picked device's primary user (F81). Only a warning: the ticket is
 * created either way. None for a shared device or a device with no primary user (nobody to disagree with).
 */
export function mismatchWarning(
  device: PickedDeviceUse | null,
  requester: { value: string; label: string } | null,
): string | null {
  if (!device || !requester || device.use === MachineUse.SHARED || !device.primaryUser) return null;
  if (device.primaryUser.value === requester.value) return null;
  return `${device.name}'s primary user is ${device.primaryUser.label}, not ${requester.label}. You can still create the ticket.`;
}

/** "Suggested because NW-LT-0455 is Priya's only device." (prototype tab 9), or the list of several. */
export function devicesSuggestionLine(personName: string, devices: readonly SuggestedDevice[]): string | null {
  if (devices.length === 0) return null;
  if (devices.length === 1) return `${devices[0].name} is ${personName}'s only device here.`;
  return `${personName} is the primary user of ${devices.length} devices here.`;
}
