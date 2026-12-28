'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { needsPermissionReason } from '@/lib/access';
import { signedInName } from '@/lib/signed-in-person';
import { type PermissionGate, usePermissionGate } from './use-permission-gate';

/** Whether the signed-in person may read the tenant's people, and what a place that lists them says when not. */
export interface PeopleAccess {
  gate: PermissionGate;
  /** Unmet only once the answer is no, as in `usePermissionRequirement`. */
  requires: ActionRequirement;
}

/**
 * Reading people (`users`, a user's `node`) needs View on Users and roles (RBAC, CU-17tkuw6b73x): without it the backend
 * refuses both, so nothing is asked and the place says why instead of drawing an empty tenant.
 *
 * One read per surface: a place that draws many pickers (the board) reads it once and hands it to each.
 */
export function usePeopleAccess(): PeopleAccess {
  const gate = usePermissionGate('USERS_AND_ROLES_VIEW');
  return { gate, requires: { met: gate !== 'denied', reason: needsPermissionReason('USERS_AND_ROLES_VIEW') } };
}

/** A person the signed-in one may not read, where only the id is known: never the id, never "Unassigned". */
const HIDDEN_PERSON = 'Hidden';

/** What to call a person known by a raw id alone, without access to people: oneself by name, anyone else "Hidden". */
export function nameWithoutAccess(rawId: string, signedIn: Parameters<typeof signedInName>[0]): string {
  if (signedIn?.id !== rawId) return HIDDEN_PERSON;
  return signedInName(signedIn) || signedIn.email || HIDDEN_PERSON;
}
