import { AccessPreset } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import type { GrantableAccess } from '../hooks/use-grantable-access';
import { BUILT_IN_ROLE_NAMES } from './access-words';

/** What new people get with one of the choices for the workspace's default access. */
interface PresetAccess {
  words: string;
  roleId: string;
  /** False: no customers, until an Admin adds some. */
  everyCustomer: boolean;
}

const presetOf = (roleId: keyof typeof BUILT_IN_ROLE_NAMES, everyCustomer: boolean): PresetAccess => ({
  words: `${BUILT_IN_ROLE_NAMES[roleId]}, ${everyCustomer ? 'every customer' : 'no customers'}`,
  roleId,
  everyCustomer,
});

const PRESET_ACCESS = {
  ADMIN_ALL_CUSTOMERS: presetOf('ADMIN', true),
  TECHNICIAN_ALL_CUSTOMERS: presetOf('TECHNICIAN', true),
  TECHNICIAN_NO_CUSTOMERS: presetOf('TECHNICIAN', false),
  READ_ONLY_ALL_CUSTOMERS: presetOf('READ_ONLY', true),
} satisfies Record<AccessPreset, PresetAccess>;

export const ACCESS_PRESETS: readonly AccessPreset[] = Object.values(AccessPreset);

/** The access behind a preset; undefined for one this build does not know. */
export function presetAccess(preset: string | null | undefined): PresetAccess | undefined {
  return presentationFor<string, PresetAccess>(PRESET_ACCESS, preset);
}

/** What new people get now: the saved preset, or Admin while it does not apply. */
export function newPeopleAccess({ preset, applies }: { preset: string; applies: boolean }): PresetAccess | undefined {
  return presetAccess(applies ? preset : AccessPreset.ADMIN_ALL_CUSTOMERS);
}

/** Whether a person may give it: the backend checks a default against the one who sets it or invites with it. */
export function mayGive(access: PresetAccess, own: GrantableAccess): boolean {
  return own.roles.some(({ id }) => id === access.roleId) && (own.everyCustomer || !access.everyCustomer);
}
