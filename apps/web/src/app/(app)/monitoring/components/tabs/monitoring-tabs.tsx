'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import {
  BracketCurlyEllipsisVrIcon,
  FolderShieldIcon,
  LayersIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { useManhattanDock } from '@/app/components/manhattan-shell/manhattan-dock-context';
import { useAdminRoleGate, usePermissionGate } from '@/app/hooks/use-permission-gate';
import type { MonitoringTab } from '@/lib/routes';
import { WindowsProfiles } from '../../profiles/profiles-list';
import { useWindowsMdmProfilesGate } from '../../profiles/use-windows-mdm-profiles-gate';
import { Policies } from './policies';
import { Queries } from './queries';

export const PROFILES_TAB_ID = 'profiles' satisfies MonitoringTab;

export const MONITORING_TABS: TabItem[] = [
  {
    id: 'policies',
    label: 'Policies',
    icon: FolderShieldIcon,
    component: Policies,
  },
  {
    id: 'queries',
    label: 'Queries',
    icon: BracketCurlyEllipsisVrIcon,
    component: Queries,
  },
  { id: PROFILES_TAB_ID, label: 'Configuration Profiles', icon: LayersIcon, component: WindowsProfiles },
];

/**
 * The tabs this person sees. Configuration Profiles behind its flag; with roles on (RBAC, CU-17tkuw6b73x) Policies and
 * Queries need View on Monitoring and Configuration Profiles View on Devices, the permissions the backend checks on
 * each tab's reads. Policies and Queries are Fleet's, read through the gateway's `/tools/**`, which the backend opens
 * only to the Owner and Admins whatever the permissions (`useAdminRoleGate`): `fleetDenied` says that is why they are
 * missing. `loadingAccess` until the roles answer: the page waits.
 */
export function useMonitoringTabs() {
  const gate = useWindowsMdmProfilesGate();
  const monitoring = usePermissionGate('MONITORING_VIEW');
  const devices = usePermissionGate('DEVICES_VIEW');
  const fleet = useAdminRoleGate();
  const tabs = MONITORING_TABS.filter(tab =>
    tab.id === PROFILES_TAB_ID
      ? gate === 'on' && devices === 'allowed'
      : monitoring === 'allowed' && fleet === 'allowed',
  );
  return {
    tabs,
    loadingProfiles: gate === 'loading',
    loadingAccess: monitoring === 'loading' || devices === 'loading' || fleet === 'loading',
    fleetDenied: monitoring === 'allowed' && fleet === 'denied',
  };
}

interface MonitoringTabNavigationProps {
  activeTab?: string;
  onTabChange?: (tab: string) => void;
}

/** Monitoring tabs for the classic shell. Manhattan lists them in its sidebar. */
export function MonitoringTabNavigation({ activeTab, onTabChange }: MonitoringTabNavigationProps) {
  const router = useRouter();
  const pathname = usePathname();
  const inNavigation = useManhattanDock();
  const { tabs } = useMonitoringTabs();

  const defaultHandleTabChange = useCallback(
    (tabId: string) => {
      router.replace(`${pathname}?tab=${tabId}`);
    },
    [router, pathname],
  );

  const handleTabChange = onTabChange || defaultHandleTabChange;

  if (inNavigation) return null;
  return (
    <div className="px-[var(--spacing-system-l)]">
      <TabNavigation urlSync={false} activeTab={activeTab || 'policies'} tabs={tabs} onTabChange={handleTabChange} />
    </div>
  );
}
