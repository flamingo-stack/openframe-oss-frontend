import { type DeviceNameSource, getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { MachineUse, PrimaryUserSource } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate } from '@/lib/format-date';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';

/**
 * The words of the primary user of a device (17tkuw6e7w4, CONTRACT.md 0.15 t6): what a device is to people
 * (`Machine.use`), how it became a person's (`PrimaryUserSource`), and the refusals of its three mutations. The copy is
 * the prototype's (tab 2, "How it became her"; the Change dialog) and the contract's working messages, until design's
 * (FE question #8).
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

/** Spare and Shared are offered only on a device with no primary user (`MACHINE_HAS_PRIMARY_USER` otherwise). */
export function canSetMachineUse(use: string): boolean {
  return use !== MachineUse.PRIMARY_USER;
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

/** "by Kai Novak on 3 Oct 2026": the parts that are known. */
function byAndWhen(setBy: Technician | null | undefined, setAt: Instant | null | undefined): string {
  const name = technicianName(setBy);
  const at = setAt ? parseInstant(setAt) : null;
  return [name && `by ${name}`, at && `on ${formatDate(at)}`].filter(Boolean).join(' ');
}

const HOW_IT_BECAME_THEIRS = {
  [PrimaryUserSource.TECHNICIAN]: (by: string) =>
    `Set by a technician${by ? ` ${by}` : ''}. The directory sync does not change it.`,
  [PrimaryUserSource.DIRECTORY]: () => 'The directory names this person as the primary user.',
  [PrimaryUserSource.JOIN]: (by: string) => `Came with a join of two profiles${by ? ` ${by}` : ''}.`,
} satisfies Record<PrimaryUserSource, (by: string) => string>;

/** How a device became the person's (prototype tab 2, the WHY column; F23, F137). */
export function howItBecameTheirs(
  source: string,
  setBy: Technician | null | undefined,
  setAt: Instant | null | undefined,
): string {
  return presentationFor(HOW_IT_BECAME_THEIRS, source)?.(byAndWhen(setBy, setAt)) ?? source;
}

/** The short form, for a row's second line: "Set by a technician", "From the directory", "From a join". */
const SOURCE_LABELS = {
  [PrimaryUserSource.TECHNICIAN]: 'Set by a technician',
  [PrimaryUserSource.DIRECTORY]: 'From the directory',
  [PrimaryUserSource.JOIN]: 'From a join',
} satisfies Record<PrimaryUserSource, string>;

export function primaryUserSourceLabel(source: string): string {
  return presentationFor(SOURCE_LABELS, source) ?? source;
}

/**
 * The line under a device the Change dialog offers (prototype: "spare since 3 Oct at Northwind Logistics"): a spare
 * says since when, a device nobody decided on says so.
 */
export function spareLine(use: string, spareSince: Instant | null | undefined, customerName: string | null): string {
  const at = spareSince ? parseInstant(spareSince) : null;
  const where = customerName ? ` at ${customerName}` : '';
  if (use === MachineUse.SPARE) return at ? `Spare since ${formatDate(at)}${where}` : `Spare${where}`;
  return `Nobody decided${where}`;
}

const PRIMARY_USER_ERROR_MESSAGES = {
  MACHINE_NOT_FOUND: 'This device no longer exists.',
  MACHINE_HAS_PRIMARY_USER: 'This device already belongs to someone else.',
  PRIMARY_USER_NOT_ELIGIBLE: 'This person cannot be the primary user of this device.',
  PROFILE_NOT_FOUND: 'This person no longer exists.',
  PROFILE_FOLDED: 'This person was joined with another. Open the other profile.',
} as const;

/** The words for one refusal: the contract's message for its code, the API's own for a code this build does not know. */
export function primaryUserErrorMessage(error: { code: string; message: string }): string {
  return presentationFor(PRIMARY_USER_ERROR_MESSAGES, error.code) ?? (error.message || 'Try again in a moment.');
}

/** Every refusal's words, each once. */
export function primaryUserErrorsDescription(errors: readonly { code: string; message: string }[]): string {
  return [...new Set(errors.map(primaryUserErrorMessage))].join(' ');
}

/**
 * A device by the name every screen gives it (`getDeviceName`: nickname, then OpenFrame's name, then its host name),
 * else its id. `nickname` is required so that no selection can leave it out and show a name the device page does not.
 */
export function machineName(machine: DeviceNameSource & { machineId: string }): string {
  return getDeviceName(machine) || machine.machineId;
}
