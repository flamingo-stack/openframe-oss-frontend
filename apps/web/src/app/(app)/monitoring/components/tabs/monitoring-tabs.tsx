'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import {
  BracketCurlyEllipsisVrIcon,
  FolderShieldIcon,
  LayersIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { useManhattanDock } from '@/app/components/manhattan-shell/manhattan-dock-context';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { isSaasTenantMode } from '@/lib/app-mode';
import { Policies } from './policies';
import { Queries } from './queries';

const WindowsProfiles = dynamic(() => import('../../profiles/profiles-list').then(module => module.WindowsProfiles));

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
  { id: 'profiles', label: 'Configuration Profiles', icon: LayersIcon, component: WindowsProfiles },
];

export function useMonitoringTabs() {
  const gate = useFeatureFlagGate('windows-mdm-profiles');
  const showProfiles = isSaasTenantMode() && gate === 'on';
  const tabs = showProfiles ? MONITORING_TABS : MONITORING_TABS.filter(tab => tab.id !== 'profiles');
  return { tabs, loadingProfiles: isSaasTenantMode() && gate === 'loading' };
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
