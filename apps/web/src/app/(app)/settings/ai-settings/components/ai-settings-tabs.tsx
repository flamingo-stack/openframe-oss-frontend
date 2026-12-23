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
import { useFeatureWithView } from '@/app/hooks/use-permission-gate';
import { drawsNewForm } from '@/lib/feature-flags';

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

interface VisibleAiSettingsTabs {
  tabs: TabItem[];
  /** What shapes the set (`remote-access-approval`, the person's access) has not answered: the set is drawn, nothing reads yet. */
  loading: boolean;
}

/**
 * Tabs visible for the current feature-flag state (server-driven). Before the flag answers it is the set the loaded page
 * keeps (`drawsNewForm`): all of them on SaaS, the set without Device Guardrails on a self-hosted tenant. Device
 * Guardrails is the remote access policy, so it also needs View on Remote sessions.
 */
export function useVisibleAiSettingsTabs(): VisibleAiSettingsTabs {
  const remoteAccessApproval = useFeatureWithView(useRemoteAccessApprovalGate(), 'REMOTE_SESSIONS_VIEW');
  // Remote access policy ships dark with the approval flow flag.
  const withDeviceGuardrails = drawsNewForm(remoteAccessApproval);

  const tabs = useMemo(
    () => (withDeviceGuardrails ? AI_SETTINGS_TABS : AI_SETTINGS_TABS.filter(tab => tab.id !== 'device-guardrails')),
    [withDeviceGuardrails],
  );
  return { tabs, loading: remoteAccessApproval === 'loading' };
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
