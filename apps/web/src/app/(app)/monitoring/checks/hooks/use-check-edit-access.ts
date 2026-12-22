'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePermissionOrAdminGate, usePermissionRequirement, useRolesGate } from '@/app/hooks/use-permission-gate';

/** What a check's edit controls (the switch, Edit, Add Exception, Delete) draw for the signed-in person. */
export interface CheckEditAccess {
  /** Drawn at all: hidden only from someone roles-off leaves out (not the Owner or an Admin). */
  shown: boolean;
  /** Whether they may edit is not known yet: the controls are drawn disabled, with no reason, until it is. */
  pending: boolean;
  /** Manage on Monitoring: unmet, the controls are drawn disabled with "Needs Manage on Monitoring". */
  requires: ActionRequirement;
}

/**
 * Who changes a check (RBAC, CU-17tkuw6b73x): with roles on, everyone sees the edit controls, disabled with the reason
 * without Manage on Monitoring; with roles off only the Owner and Admins see them. `requires` alone does not say so
 * while `/me` is read (it is unmet only on a definite no), so that time is `pending`: never a live control.
 */
export function useCheckEditAccess(): CheckEditAccess {
  const roles = useRolesGate();
  const gate = usePermissionOrAdminGate('MONITORING_MANAGE');
  const requires = usePermissionRequirement('MONITORING_MANAGE');
  return { shown: roles === 'on' || gate !== 'denied', pending: gate === 'loading', requires };
}
