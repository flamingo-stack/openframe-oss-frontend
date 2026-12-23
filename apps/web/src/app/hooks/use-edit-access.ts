'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { Permission } from '@/lib/access';
import { usePermissionOrAdminGate, usePermissionRequirement, useRolesGate } from './use-permission-gate';

/** What the edit controls of a thing draw for the signed-in person. */
export interface EditAccess {
  /** Drawn at all: hidden only from someone roles-off leaves out (not the Owner or an Admin). */
  shown: boolean;
  /** Whether they may edit is not known yet: the controls are drawn disabled, with no reason, until it is. */
  pending: boolean;
  /** The Manage permission: unmet, the controls are drawn disabled with its reason ("Needs Manage on Monitoring"). */
  requires: ActionRequirement;
}

/**
 * Who changes a thing that, before roles, only the Owner and Admins were offered to change (RBAC, CU-17tkuw6b73x): with
 * roles on, everyone sees the edit controls, disabled with the reason without `permission`; with roles off only the
 * Owner and Admins see them. `requires` alone does not say so while `/me` is read (it is unmet only on a definite no),
 * so that time is `pending`: never a live control.
 */
export function useEditAccess(permission: Permission): EditAccess {
  const roles = useRolesGate();
  const gate = usePermissionOrAdminGate(permission);
  const requires = usePermissionRequirement(permission);
  return { shown: roles === 'on' || gate !== 'denied', pending: gate === 'loading', requires };
}
