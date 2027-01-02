import { backendRunsRoles, type MeResponse } from '@/app/(auth)/auth/hooks/use-auth-session';
import type { Permission } from '@/lib/access';
import type { FeatureFlagGate } from '@/lib/feature-flags';

/** Three states, like the flag gates: "not answered yet" is not "no". */
export type PermissionGate = 'loading' | 'allowed' | 'denied';

type Me = MeResponse | null | undefined;

/**
 * Whether roles (RBAC) run for this person: the `roles` flag AND the backend's word in `/me`. A backend that does not
 * run them answers off without waiting for the flag. The one rule under `useRolesGate` and `permissionAllowed`.
 */
export function rolesGateOf(me: Me, flag: FeatureFlagGate): FeatureFlagGate {
  if (!me) return 'loading';
  return backendRunsRoles(me) ? flag : 'off';
}

/**
 * Whether `/me` allows what `permission` guards: everything with roles off, else what it lists, so nobody who holds the
 * permission waits for the flag. The one rule under `usePermissionLookup` and `permissionAllowed`.
 */
export function permissionGateOf(me: Me, roles: FeatureFlagGate, permission: Permission): PermissionGate {
  if (!me) return 'loading';
  if (roles === 'off' || me.permissions?.includes(permission)) return 'allowed';
  return roles === 'loading' ? 'loading' : 'denied';
}
