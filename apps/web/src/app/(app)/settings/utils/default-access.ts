import { AccessPreset } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import type { GrantableAccess } from '../hooks/use-grantable-access';

/** What new people get with one of the choices for the workspace's default access. */
interface PresetAccess {
  words: string;
  roleId: string;
  /** False: no customers, until an Admin adds some. */
  everyCustomer: boolean;
}

const PRESET_ACCESS = {
  ADMIN_ALL_CUSTOMERS: { words: 'Admin, every customer', roleId: 'ADMIN', everyCustomer: true },
  TECHNICIAN_ALL_CUSTOMERS: { words: 'Technician, every customer', roleId: 'TECHNICIAN', everyCustomer: true },
  TECHNICIAN_NO_CUSTOMERS: { words: 'Technician, no customers', roleId: 'TECHNICIAN', everyCustomer: false },
  READ_ONLY_ALL_CUSTOMERS: { words: 'Read-only, every customer', roleId: 'READ_ONLY', everyCustomer: true },
} satisfies Record<AccessPreset, PresetAccess>;

export const ACCESS_PRESETS: readonly AccessPreset[] = Object.values(AccessPreset);

/** The access behind a preset; undefined for one this build does not know. */
export function presetAccess(preset: string | null | undefined): PresetAccess | undefined {
  return presentationFor<string, PresetAccess>(PRESET_ACCESS, preset);
}

/** What new people get now: the saved preset, or Admin while it does not apply. */
export function newPeopleAccess({ preset, applies }: { preset: string; applies: boolean }): PresetAccess | undefined {
  return presetAccess(applies ? preset : 'ADMIN_ALL_CUSTOMERS');
}

/** Whether a person may give it: the backend checks a default against the one who sets it or invites with it. */
export function mayGive(access: PresetAccess, own: GrantableAccess): boolean {
  return own.roles.some(({ id }) => id === access.roleId) && (own.everyCustomer || !access.everyCustomer);
}
