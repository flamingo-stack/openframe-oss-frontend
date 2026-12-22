'use client';

import { backendRunsRoles, useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { isAdminOrOwnerRole, needsPermissionReason, type Permission } from '@/lib/access';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { useAdminGate } from './use-admin-gate';
import { useFeatureFlagGate } from './use-feature-flag';

/** Three states, like the flag gates: "not answered yet" is not "no". */
export type PermissionGate = 'loading' | 'allowed' | 'denied';

/**
 * Whether the UI draws roles (RBAC): the `roles` feature flag AND the backend running them (`/me` `features.roles`).
 * Off is today's UI: every gate allows, no Roles page, no role picker. A backend that does not run roles answers off
 * without waiting for the flag.
 */
export function useRolesGate(): FeatureFlagGate {
  const { isReady, isAuthenticated, me } = useAuthSession();
  const flag = useFeatureFlagGate('roles');
  if (!isReady || !isAuthenticated || !me) return 'loading';
  if (!backendRunsRoles(me)) return 'off';
  return flag;
}

/**
 * Whether the UI draws the customer scope (empty states "for your customers", Monitoring hidden for a scoped person):
 * the `roles-customer-scope` flag, read from the flags only (`/me` has no scope switch), and only with roles on.
 */
export function useCustomerScopeGate(): FeatureFlagGate {
  const roles = useRolesGate();
  const scope = useFeatureFlagGate('roles-customer-scope');
  if (roles === 'off' || scope === 'off') return 'off';
  if (roles === 'loading' || scope === 'loading') return 'loading';
  return 'on';
}

/**
 * May the signed-in person do what `permission` guards? Read from `/me` `permissions` (Manage includes View), straight
 * from the session query, never from the persisted auth store: nothing is derived from levels or role names.
 *
 * With roles off (`useRolesGate`) every permission is allowed: today's UI, where the backend keeps its own checks.
 *
 * Without View on an area, hide its nav entry and page; without Manage, draw the action disabled with
 * `usePermissionRequirement`'s reason. The backend still decides every request.
 */
export function usePermissionGate(permission: Permission): PermissionGate {
  const { me } = useAuthSession();
  const roles = useRolesGate();
  if (roles === 'loading' || !me) return 'loading';
  if (roles === 'off') return 'allowed';
  return me.permissions?.includes(permission) ? 'allowed' : 'denied';
}

/**
 * What the signed-in person holds, for a place that checks many permissions at once (the navigation): `'all'` with
 * roles off, `'loading'` until `/me` and the roles gate answer, else the permissions `/me` lists.
 */
export type HeldPermissions = 'loading' | 'all' | ReadonlySet<string>;

export function useHeldPermissions(): HeldPermissions {
  const { me } = useAuthSession();
  const roles = useRolesGate();
  if (roles === 'loading' || !me) return 'loading';
  if (roles === 'off') return 'all';
  return new Set(me.permissions ?? []);
}

/**
 * The requirement for an action `permission` guards, in the shape the core lib's `requires` takes
 * (`ActionsMenuGroup`, `ActionsMenuItem`, `PageActionButton`): unmet only once the answer is a definite no, so an
 * action never flashes disabled while `/me` is read; the reason is "Needs Manage on Devices".
 */
export function usePermissionRequirement(permission: Permission): { met: boolean; reason: string } {
  const gate = usePermissionGate(permission);
  return { met: gate !== 'denied', reason: needsPermissionReason(permission) };
}

/**
 * May the signed-in person use what the backend opens only to the Owner and Admin roles, whatever the permissions
 * (frontend spec, sections 6 and 10; Aliaska's answer of 22 Dec):
 * - MeshCentral, the gateway's `/ws/tools/**`: remote desktop, terminal, files, watching a live session, reboot
 *   (`useRemoteToolsAccess` adds the Remote sessions Manage it also needs);
 * - the Fleet proxy, the gateway's `/tools/**`: Monitoring's policies and queries with their live runs;
 * - creating, changing and deleting other people's time entries (`useTimeEntryAccess`).
 *
 * The one place the UI reads `/me` `role.id`, so it is easy to replace once the backend gates these on permissions.
 * With roles off it allows: today's UI.
 */
export function useAdminRoleGate(): PermissionGate {
  const { me } = useAuthSession();
  const roles = useRolesGate();
  if (roles === 'loading' || !me) return 'loading';
  if (roles === 'off') return 'allowed';
  return isAdminOrOwnerRole(me.role) ? 'allowed' : 'denied';
}

/** Whether MeshCentral is open to the signed-in person, or what closes it: the role first, then the permission. */
export type RemoteToolsAccess = 'loading' | 'open' | 'role' | 'permission';

/** MeshCentral (remote desktop, terminal, files, watch live, reboot): the Owner or an Admin, with Remote sessions Manage. */
export function useRemoteToolsAccess(): RemoteToolsAccess {
  const role = useAdminRoleGate();
  const remote = usePermissionGate('REMOTE_SESSIONS_MANAGE');
  if (role === 'denied') return 'role';
  if (role === 'loading' || remote === 'loading') return 'loading';
  return remote === 'allowed' ? 'open' : 'permission';
}

/**
 * An action the backend guards with `permission` that, before roles, only the Owner and Admins were offered (the
 * admin gate): with roles on, the permission; with roles off, today's rule.
 */
export function usePermissionOrAdminGate(permission: Permission): PermissionGate {
  const roles = useRolesGate();
  const allowed = usePermissionGate(permission);
  const admin = useAdminGate();
  if (roles === 'loading') return 'loading';
  if (roles === 'on') return allowed;
  if (admin === 'loading') return 'loading';
  return admin === 'admin' ? 'allowed' : 'denied';
}

/**
 * Whose time entries the signed-in person may add, change and delete (the backend's `TimeEntryAccess`): everyone's
 * for the Owner and Admins, otherwise their own with Time entries Manage. Reading other people's entries needs only
 * Time entries View, which the Worktime page already asks. Nothing is allowed while the answer is pending.
 */
export interface TimeEntryAccess {
  /** May add an entry for, or change (edit, reassign within the rule, delete) an entry of, `userId` (a raw user id). */
  canChange: (userId: string | null | undefined) => boolean;
  /** May log time of their own: the Add Work Time button where the entry is the signed-in person's. */
  canAddOwn: boolean;
  /** May log time for, or move an entry to, someone else: the Employee field of the entry form. */
  forEveryone: boolean;
}

export function useTimeEntryAccess(): TimeEntryAccess {
  const { me } = useAuthSession();
  const admin = useAdminRoleGate();
  const manage = usePermissionGate('TIME_ENTRIES_MANAGE');
  const forEveryone = admin === 'allowed';
  const self = me?.user?.id ?? me?.user?.userId ?? null;
  return {
    forEveryone,
    canAddOwn: forEveryone || manage === 'allowed',
    canChange: userId => forEveryone || (manage === 'allowed' && self != null && userId === self),
  };
}
