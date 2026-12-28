'use client';

import { usePermissionGate } from '@/app/hooks/use-permission-gate';
import { useAdminAiConfig } from '../../settings/ai-settings/hooks/use-agent-ai-config';
import type { AiQuickAction } from '../../settings/ai-settings/types/ai-settings';

/**
 * The quick actions the organization wrote itself (AI Settings → "Mingo AI Chat"), or none while it uses OpenFrame's:
 * those the chat reads on its own, with the page's playbooks. `loading` while the setting is still read. The setting
 * needs View on Settings (RBAC): without it nothing is asked, and the chat offers OpenFrame's.
 */
export function useOwnMingoQuickActions(): { actions: AiQuickAction[] | undefined; loading: boolean } {
  const settings = usePermissionGate('SETTINGS_VIEW');
  const { config, isLoading } = useAdminAiConfig({ enabled: settings === 'allowed' });
  const usesDefaults = config?.quickActionsIsDefault ?? true;
  return {
    actions: usesDefaults ? undefined : (config?.quickActions ?? []),
    loading: settings === 'loading' || isLoading,
  };
}
