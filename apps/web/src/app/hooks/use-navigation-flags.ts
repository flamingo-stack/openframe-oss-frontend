'use client';

import { useMemo } from 'react';
import type { NavigationFlags } from '@/lib/navigation-config';
import { useFeatureFlag } from './use-feature-flag';
import { useHeldPermissions } from './use-permission-gate';

/**
 * The flags the sidebars gate their modules on, read reactively: each reads `false` until the flags answer, so a
 * gated entry appears when they do. One object per answer, because the navigation items are memoized on it.
 *
 * With roles on, also the permissions `/me` lists, so an entry the person has no View on is left out; absent with
 * roles off and while unanswered (the shell then draws its placeholder: `useNavigationPermissionsLoading`).
 */
export function useNavigationFlags(): NavigationFlags {
  const insights = useFeatureFlag('insights');
  const insightCheckSettings = useFeatureFlag('insight-check-settings');
  const windowsMdmProfiles = useFeatureFlag('windows-mdm-profiles');
  const softwareManagement = useFeatureFlag('software-management');
  const tenantManagement = useFeatureFlag('tenant-management');
  const tenantManagementV2 = useFeatureFlag('tenant-management-v2');
  const held = useHeldPermissions();
  const permissions = typeof held === 'string' ? undefined : held;
  return useMemo(
    () => ({
      insights,
      insightCheckSettings,
      windowsMdmProfiles,
      softwareManagement,
      tenantManagement,
      tenantManagementV2,
      ...(permissions ? { permissions } : {}),
    }),
    [
      insights,
      insightCheckSettings,
      windowsMdmProfiles,
      softwareManagement,
      tenantManagement,
      tenantManagementV2,
      permissions,
    ],
  );
}

/** Whether the navigation still waits on `/me` and the roles flag: the shell draws its placeholder until it does not. */
export function useNavigationPermissionsLoading(): boolean {
  return useHeldPermissions() === 'loading';
}
