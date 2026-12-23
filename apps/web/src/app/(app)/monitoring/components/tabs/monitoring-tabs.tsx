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
 * The module's tabs. Configuration Profiles are not on everywhere, so while their gate is read only a link to them
 * (`requested`, the URL's tab) keeps the tab, or the strip would draw one that then goes: the page draws it in a
 * loading scope (`loadingProfiles`), which reads nothing.
 */
export function useMonitoringTabs(requested?: string) {
  const gate = useWindowsMdmProfilesGate();
  const hasProfiles = gate === 'on' || (gate === 'loading' && requested === PROFILES_TAB_ID);
  const tabs = hasProfiles ? MONITORING_TABS : MONITORING_TABS.filter(tab => tab.id !== PROFILES_TAB_ID);
  return { tabs, loadingProfiles: gate === 'loading' };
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
