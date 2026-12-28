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
 * With roles off (`useRolesGate`) every permission is allowed: today's UI, where the backend keeps its own checks. So a
 * permission `/me` lists is allowed whichever way the flag goes, and nobody who holds it waits for the flag.
 *
 * Without View on an area, hide its nav entry and page; without Manage, draw the action disabled with
 * `usePermissionRequirement`'s reason. The backend still decides every request.
 */
export function usePermissionGate(permission: Permission): PermissionGate {
  return usePermissionLookup()(permission);
}

/** `usePermissionGate` for a place that asks about several permissions, such as a page's tabs: the same answers. */
export function usePermissionLookup(): (permission: Permission) => PermissionGate {
  const { me } = useAuthSession();
  const roles = useRolesGate();
  return permission => {
    if (!me) return 'loading';
    if (roles === 'off' || me.permissions?.includes(permission)) return 'allowed';
    return roles === 'loading' ? 'loading' : 'denied';
  };
}

/**
 * A module's feature gate for this person: without the View its requests need, the module is `'off'` for them, as where
 * the tenant does not have it, so its tabs and sections on other pages are not drawn. While the permission is read it is
 * `'loading'`, which draws the loading form and asks for nothing.
 *
 * Not for a module's own page: that one shows an access message (`AreaGate`, above the page that reads this).
 */
export function useFeatureWithView(feature: FeatureFlagGate, permission: Permission): FeatureFlagGate {
  const view = usePermissionGate(permission);
  if (feature === 'off' || view === 'denied') return 'off';
  return view === 'loading' ? 'loading' : feature;
}

/**
 * Whether `/me` has answered. A page gate still `'loading'` after that waits only for the `roles` flag, for a person who
 * does not hold what the page needs (`AreaGate`).
 */
export function useAccessAnswered(): boolean {
  return useAuthSession().me !== null;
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
 * - creating, changing and deleting other people's time entries (`useTimeEntryRequirements`);
 * - other people's Mingo chats: the chat list's My / All Chats switch.
 *
 * The one gate that reads `/me` `role.id`, so it is easy to replace once the backend gates these on permissions.
 * With roles off it allows: today's UI, so the Owner and Admins never wait for the flag.
 */
export function useAdminRoleGate(): PermissionGate {
  const { me } = useAuthSession();
  const roles = useRolesGate();
  if (!me) return 'loading';
  if (roles === 'off' || isAdminOrOwnerRole(me.role)) return 'allowed';
  return roles === 'loading' ? 'loading' : 'denied';
}

/**
 * The id of the role the signed-in person holds; null until `/me` answers, or without a role. For the Roles page only,
 * where nobody edits the role they hold themselves. Never a gate: what a person may do is asked of the permissions.
 */
export function useOwnRoleId(): string | null {
  return useAuthSession().me?.role?.id ?? null;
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
