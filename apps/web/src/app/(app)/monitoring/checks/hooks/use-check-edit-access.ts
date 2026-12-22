'use client';

import { type EditAccess, useEditAccess } from '@/app/hooks/use-edit-access';

/** What a check's edit controls (the switch, Edit, Add Exception, Delete) draw for the signed-in person. */
export type CheckEditAccess = EditAccess;

/** Who changes a check (RBAC, CU-17tkuw6b73x): Manage on Monitoring; with roles off, the Owner and Admins. */
export function useCheckEditAccess(): CheckEditAccess {
  return useEditAccess('MONITORING_MANAGE');
}
