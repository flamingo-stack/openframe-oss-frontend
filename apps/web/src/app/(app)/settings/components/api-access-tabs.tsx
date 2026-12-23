'use client';

import { type TabItem, TabNavigation } from '@flamingo-stack/openframe-frontend-core';
import { KeyIcon, Send01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useRouter } from 'next/navigation';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import { useWebhooksAccess } from '../webhooks/hooks/use-webhooks-access';

export type ApiAccessTab = 'api-keys' | 'webhooks';

const HREFS: Record<ApiAccessTab, string> = {
  'api-keys': routes.settings.apiKeys,
  webhooks: routes.settings.webhooks.list,
};

const TABS: TabItem[] = [
  { id: 'api-keys', label: 'API Keys', icon: KeyIcon },
  { id: 'webhooks', label: 'Webhooks', icon: Send01Icon },
];

/**
 * The switcher between API Keys and Webhooks: two routes, so a tab navigates. Drawn only once every answer is known
 * (the flag on, both pages allowed): the flag differs between environments, and one page alone needs no tabs.
 */
export function ApiAccessTabs({ activeTab }: { activeTab: ApiAccessTab }) {
  const router = useRouter();
  const gate = useFeatureFlagGate('webhooks-settings');
  const { view } = useWebhooksAccess();
  const apiKeys = usePermissionGate('API_KEYS_VIEW');
  if (gate !== 'on' || view !== 'allowed' || apiKeys !== 'allowed') return null;

  const handleTabChange = (tabId: string) => {
    if (tabId !== activeTab && (tabId === 'api-keys' || tabId === 'webhooks')) router.push(HREFS[tabId]);
  };

  return (
    <div className="px-[var(--spacing-system-l)]">
      <TabNavigation urlSync={false} activeTab={activeTab} tabs={TABS} onTabChange={handleTabChange} />
    </div>
  );
}
