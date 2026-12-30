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
import { type PermissionGate, useAdminRoleGate, usePermissionGate } from '@/app/hooks/use-permission-gate';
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
 * The tabs this person sees. With roles on (RBAC, CU-17tkuw6b73x) Policies and Queries need View on Monitoring and
 * Configuration Profiles View on Devices, the permissions the backend checks on each tab's reads. Policies and Queries
 * are Fleet's, read through the gateway's `/tools/**`, which the backend opens only to the Owner and Admins whatever the
 * permissions (`useAdminRoleGate`): `fleetDenied` says that is why they are missing. While the answer is read the tabs
 * are drawn, as most people keep them, and the page asks `accessTo` whether the open one may read yet: each tab waits
 * for its own permissions only.
 *
 * Configuration Profiles are not on everywhere, so while their gate is read (`loadingProfiles`, drawn the same way) only
 * a link to them (`requested`, the URL's tab) keeps the tab, or the strip would draw one that then goes; so does having
 * no other tab to draw.
 *
 * `refused` is the tab `requested` names when this person may not see it (CU-17tkuw6jczt): the page says so, or another
 * tab would open under its name. Null for no tab, an unknown one and one this tenant does not have.
 */
export function useMonitoringTabs(requested?: string) {
  const gate = useWindowsMdmProfilesGate();
  const monitoring = usePermissionGate('MONITORING_VIEW');
  const devices = usePermissionGate('DEVICES_VIEW');
  const fleet = useAdminRoleGate();
  const fleetTabs: PermissionGate =
    monitoring === 'denied' || fleet === 'denied'
      ? 'denied'
      : monitoring === 'loading' || fleet === 'loading'
        ? 'loading'
        : 'allowed';
  const hasFleetTabs = fleetTabs !== 'denied';
  const hasProfiles =
    devices !== 'denied' && (gate === 'on' || (gate === 'loading' && (requested === PROFILES_TAB_ID || !hasFleetTabs)));
  const accessTo = (tab: string): PermissionGate => (tab === PROFILES_TAB_ID ? devices : fleetTabs);
  const named = MONITORING_TABS.find(tab => tab.id === requested && (tab.id !== PROFILES_TAB_ID || gate !== 'off'))?.id;
  return {
    tabs: MONITORING_TABS.filter(tab => (tab.id === PROFILES_TAB_ID ? hasProfiles : hasFleetTabs)),
    loadingProfiles: gate === 'loading',
    accessTo,
    refused: named !== undefined && accessTo(named) === 'denied' ? named : null,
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
  const { tabs } = useMonitoringTabs(activeTab);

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
