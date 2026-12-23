import { authSessionQueryKey, backendRunsRoles, type MeResponse } from '@/app/(auth)/auth/hooks/use-auth-session';
import type { Permission } from '@/lib/access';
import { getQueryClient } from '@/lib/query-client';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

/**
 * `usePermissionGate(permission) === 'allowed'` outside React (a send's context snapshot), from the same `/me` answer;
 * not answered yet reads as not allowed.
 */
export function permissionAllowed(permission: Permission): boolean {
  const me = getQueryClient().getQueryData<MeResponse | null>(authSessionQueryKey);
  if (!me) return false;
  if (!backendRunsRoles(me) || me.permissions?.includes(permission)) return true;
  const { isLoaded, flags } = useFeatureFlagsStore.getState();
  return isLoaded && !flags.roles;
}
