import { type DeviceNameSource, getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { MachineUse, PrimaryUserSource } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { linkedSystemName } from './profile-presentation';
import { ORGANIZATION_NOT_FOUND_MESSAGE, PROFILE_FOLDED_MESSAGE, PROFILE_NOT_FOUND_MESSAGE } from './refusal-messages';

/**
 * The words of the primary user of a device (17tkuw6e7w4, CONTRACT.md 0.15 t6): what a device is to people
 * (`Machine.use`), how it became a person's (`PrimaryUserSource`), and the refusals of its three mutations (Figma IAM,
 * 10.1).
 */

type TagVariant = NonNullable<TagProps['variant']>;

const MACHINE_USES = {
  [MachineUse.PRIMARY_USER]: { label: 'Primary user', variant: 'success' },
  [MachineUse.SPARE]: { label: 'Spare', variant: 'warning' },
  [MachineUse.SHARED]: { label: 'Shared', variant: 'grey' },
  [MachineUse.UNASSIGNED]: { label: 'Nobody decided', variant: 'grey' },
} satisfies Record<MachineUse, { label: string; variant: TagVariant }>;

/** The device's mark: who it is for, or that it waits for a person, or that it is shared on purpose. */
export function machineUseTag(use: string): { label: string; variant: TagVariant } {
  return presentationFor(MACHINE_USES, use) ?? { label: use, variant: 'grey' };
}

/** A technician as the dialogs name them: the full name, else the address. */
export interface Technician {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
}

export function technicianName(user: Technician | null | undefined): string | null {
  if (!user) return null;
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || null;
}

/** The short form, for the device card's Added By: "Set by a technician", "From the directory", "From a join". */
const SOURCE_LABELS = {
  [PrimaryUserSource.TECHNICIAN]: 'Set by a technician',
  [PrimaryUserSource.DIRECTORY]: 'From the directory',
  [PrimaryUserSource.JOIN]: 'From a join',
} satisfies Record<PrimaryUserSource, string>;

export function primaryUserSourceLabel(source: string): string {
  return presentationFor(SOURCE_LABELS, source) ?? source;
}

/**
 * Added By in the person's list of devices (Figma IAM, 3.2): the technician, also for a device that came with a join.
 * For one the directory named, that directory, when only one can be meant: the one the device is in, else the only
 * one the person is in.
 */
export function deviceAddedBy(
  device: { source: string; setBy: Technician | null | undefined; directorySources: readonly string[] },
  personSystems: readonly string[],
): string {
  const technician = technicianName(device.setBy);
  if (technician) return technician;
  if (device.source === PrimaryUserSource.DIRECTORY) {
    const [only] = [device.directorySources, [...new Set(personSystems)]].find(({ length }) => length === 1) ?? [];
    if (only) return linkedSystemName(only);
  }
  return primaryUserSourceLabel(device.source);
}

/** What a refusal is about, where the caller knows it: the person's page names the device, the person and its owner. */
export interface RefusalContext {
  device?: string;
  person?: string;
  /** Who has the device; null when it could not be read. */
  owner?: string | null;
}

const PRIMARY_USER_ERROR_MESSAGES: Record<string, (context: RefusalContext) => string> = {
  MACHINE_NOT_FOUND: () => 'This device no longer exists.',
  MACHINE_HAS_PRIMARY_USER: ({ device, owner }) =>
    device
      ? `${device} already belongs to ${owner ?? 'someone else'}. Pick another device.`
      : 'This device already belongs to someone else.',
  PRIMARY_USER_NOT_ELIGIBLE: ({ person }) => `${person ?? 'This person'} can't be the primary user of this device.`,
  PROFILE_NOT_FOUND: () => PROFILE_NOT_FOUND_MESSAGE,
  PROFILE_FOLDED: () => PROFILE_FOLDED_MESSAGE,
  ORGANIZATION_NOT_FOUND: () => ORGANIZATION_NOT_FOUND_MESSAGE,
};

/**
 * The words for one refusal (Figma IAM, 10.1): the design's message for its code, the API's own for a code this build
 * does not know.
 */
export function primaryUserErrorMessage(
  error: { code: string; message: string },
  context: RefusalContext = {},
): string {
  return (
    presentationFor(PRIMARY_USER_ERROR_MESSAGES, error.code)?.(context) ?? (error.message || 'Try again in a moment.')
  );
}

/** Every refusal's words, each once. */
export function primaryUserErrorsDescription(
  errors: readonly { code: string; message: string }[],
  context?: RefusalContext,
): string {
  return [...new Set(errors.map(error => primaryUserErrorMessage(error, context)))].join(' ');
}

/**
 * A device by the name every screen gives it (`getDeviceName`: nickname, then OpenFrame's name, then its host name),
 * else its id. `nickname` is required so that no selection can leave it out and show a name the device page does not.
 */
export function machineName(machine: DeviceNameSource & { machineId: string }): string {
  return getDeviceName(machine) || machine.machineId;
}

/** "Dell Latitude 5440": the maker is left out where the model already starts with it, and what is not known is too. */
export function deviceModel(machine: { manufacturer?: string | null; model?: string | null }): string | undefined {
  const maker = machine.manufacturer?.trim() ?? '';
  const model = machine.model?.trim() ?? '';
  if (maker && model.toLowerCase().startsWith(maker.toLowerCase())) return model;
  return [maker, model].filter(Boolean).join(' ') || undefined;
}
