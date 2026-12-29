import { authSessionQueryKey, type MeResponse } from '@/app/(auth)/auth/hooks/use-auth-session';
import type { Permission } from '@/lib/access';
import { featureFlags, featureFlagsAnswered } from '@/lib/feature-flags';
import { getQueryClient } from '@/lib/query-client';
import { permissionGateOf, rolesGateOf } from './permission-rule';

/**
 * `usePermissionGate(permission) === 'allowed'` outside React (a send's context snapshot), from the same `/me` answer
 * and the same rule; not answered yet reads as not allowed.
 */
export function permissionAllowed(permission: Permission): boolean {
  const me = getQueryClient().getQueryData<MeResponse | null>(authSessionQueryKey);
  const answer = featureFlags.roles.enabled() ? 'on' : 'off';
  const roles = rolesGateOf(me, featureFlagsAnswered() ? answer : 'loading');
  return permissionGateOf(me, roles, permission) === 'allowed';
}
