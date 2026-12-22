'use client';

import type { ActionRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePermissionOrAdminGate, usePermissionRequirement, useRolesGate } from '@/app/hooks/use-permission-gate';

/**
 * Who changes a check (RBAC, CU-17tkuw6b73x): with roles on, everyone sees the switch, Edit, Add Exception and Delete,
 * drawn disabled with "Needs Manage on Monitoring" without it; with roles off only the Owner and Admins see them, as
 * before. Shown while the answer is pending, as before: hidden only on a definite no.
 */
export function useCheckEditAccess(): { shown: boolean; requires: ActionRequirement } {
  const roles = useRolesGate();
  const admin = usePermissionOrAdminGate('MONITORING_MANAGE');
  const requires = usePermissionRequirement('MONITORING_MANAGE');
  return { shown: roles === 'on' || admin !== 'denied', requires };
}
