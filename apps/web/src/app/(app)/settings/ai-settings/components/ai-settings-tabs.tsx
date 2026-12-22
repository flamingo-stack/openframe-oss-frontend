'use client';

import { AgentMark } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ChatsIcon,
  MonitorShieldIcon,
  ShieldCheckIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useMemo } from 'react';
import { useRemoteAccessApprovalGate } from '@/app/(app)/devices/hooks/use-remote-access-approval-gate';

export const AI_SETTINGS_TAB_IDS = ['mingo', 'customer', 'guardrails', 'device-guardrails'] as const;
export type AiSettingsTabId = (typeof AI_SETTINGS_TAB_IDS)[number];

/**
 * Mingo's tab is marked by Mingo's own identity icon, like every Mingo mark in the app. `currentColor`: the strip
 * colours its icons through `className` (the accent on the open tab, secondary on the rest), and the mark follows.
 */
function MingoTabIcon({ className }: { className?: string }) {
  return <AgentMark agent="mingo" className={className} color="currentColor" />;
}

export const AI_SETTINGS_TABS: TabItem[] = [
  { id: 'mingo', label: 'Mingo AI Chat', icon: MingoTabIcon },
  { id: 'customer', label: 'Default Customer AI Configuration', icon: ChatsIcon },
  { id: 'guardrails', label: 'Default Customer AI Guardrails', icon: ShieldCheckIcon },
  { id: 'device-guardrails', label: 'Device Guardrails', icon: MonitorShieldIcon },
];

/**
 * Mingo › Customization's tabs: the same two views as the Settings card's first two, named so that people see Fae can
 * be customised. Their ids are the views' own; the address names Fae's `fae` (`routes.mingo.customization`).
 */
export const MINGO_CUSTOMIZATION_TABS: TabItem[] = [
  { id: 'mingo', label: 'Mingo', icon: MingoTabIcon },
  { id: 'customer', label: 'Fae', icon: ChatsIcon },
];

/**
 * Tabs visible for the current feature-flag state (server-driven), or `null`
 * until `remote-access-approval`, the one flag that shapes the set, has answered.
 *
 * `null` rather than a partial set: the page picks its starting tab from this
 * once, so a set read before the flag answers (device-guardrails tab missing) would
 * send a `?tab=device-guardrails` link to the wrong tab for good.
 */
export function useVisibleAiSettingsTabs(): TabItem[] | null {
  // Dev builds bypass this flag; see the gate.
  const remoteAccessApproval = useRemoteAccessApprovalGate();

  return useMemo(() => {
    if (remoteAccessApproval === 'loading') return null;
    // Remote access policy ships dark with the approval flow flag.
    if (remoteAccessApproval === 'on') return AI_SETTINGS_TABS;
    return AI_SETTINGS_TABS.filter(tab => tab.id !== 'device-guardrails');
  }, [remoteAccessApproval]);
}

interface AiSettingsTabsProps {
  tabs: TabItem[];
  activeTab: AiSettingsTabId;
  onTabChange: (id: AiSettingsTabId) => void;
  children: (activeTab: AiSettingsTabId) => ReactNode;
}

export function AiSettingsTabs({ tabs, activeTab, onTabChange, children }: AiSettingsTabsProps) {
  return (
    <TabNavigation tabs={tabs} activeTab={activeTab} onTabChange={tabId => onTabChange(tabId as AiSettingsTabId)}>
      {activeId => <div className="pt-[var(--spacing-system-l)]">{children(activeId as AiSettingsTabId)}</div>}
    </TabNavigation>
  );
}
