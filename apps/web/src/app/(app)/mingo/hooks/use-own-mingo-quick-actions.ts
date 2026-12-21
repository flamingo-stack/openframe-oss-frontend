'use client';

import { useAdminAiConfig } from '../../settings/ai-settings/hooks/use-agent-ai-config';
import type { AiQuickAction } from '../../settings/ai-settings/types/ai-settings';

/**
 * The quick actions the organization wrote itself (AI Settings → "Mingo AI Chat"), or none while it uses OpenFrame's:
 * those the chat reads on its own, with the page's playbooks. `loading` while the setting is still read.
 */
export function useOwnMingoQuickActions(): { actions: AiQuickAction[] | undefined; loading: boolean } {
  const { config, isLoading } = useAdminAiConfig();
  const usesDefaults = config?.quickActionsIsDefault ?? true;
  return { actions: usesDefaults ? undefined : (config?.quickActions ?? []), loading: isLoading };
}
