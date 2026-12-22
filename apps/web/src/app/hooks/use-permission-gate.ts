'use client';

import { backendRunsRoles, useAuthSession } from '@/app/(auth)/auth/hooks/use-auth-session';
import { needsPermissionReason, type Permission } from '@/lib/access';
import type { FeatureFlagGate } from '@/lib/feature-flags';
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
