'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { useAdminRoleGate, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { ADMIN_ROLE_REASON } from '@/lib/access';

/** Someone else's entry, for a role outside the Owner and Admins: the backend opens it to those roles only. */
const ADMIN_ROLE_REQUIREMENT: ActionRequirement = { met: false, reason: ADMIN_ROLE_REASON };

export interface TimeEntryRequirements {
  /** Logging one's own time: Add Work Time, the header time tracker. */
  own: ActionRequirement | undefined;
  /** Changing or deleting the entry `userId` (a raw user id) logged. */
  entryOf: (userId: string | null | undefined) => ActionRequirement | undefined;
  /**
   * May log time for, or move an entry to, someone else (the entry form's Employee field): the Owner and Admins, or
   * anyone with roles off. False while the role is read, so the field never shows and then goes.
   */
  forEveryone: boolean;
}

/**
 * The backend's `TimeEntryAccess` (RBAC, CU-17tkuw6b73x), the one place the UI reads it: nothing for the Owner and
 * Admins, Time entries Manage for one's own entry, the Owner's or an Admin's role for anyone else's. Entry actions
 * are drawn disabled with the reason rather than left out.
 *
 * Met until the role is a definite no, so nothing flashes disabled while `/me` is read; with roles off, met.
 */
export function useTimeEntryRequirements(): TimeEntryRequirements {
  const { me } = useAuthSession();
  const role = useAdminRoleGate();
  const manage = usePermissionRequirement('TIME_ENTRIES_MANAGE');
  if (role !== 'denied') return { own: undefined, entryOf: () => undefined, forEveryone: role === 'allowed' };
  const self = me?.user?.id ?? me?.user?.userId ?? null;
  return {
    own: manage,
    entryOf: userId => (self != null && userId === self ? manage : ADMIN_ROLE_REQUIREMENT),
    forEveryone: false,
  };
}
