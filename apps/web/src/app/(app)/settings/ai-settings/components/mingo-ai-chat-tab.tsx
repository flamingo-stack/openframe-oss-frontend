'use client';

import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useHubDefaultQuickActions } from '../hooks/use-hub-default-quick-actions';
import { getProviderModelLabel, useSupportedModels } from '../hooks/use-supported-models';
import type { AgentAiConfig, AgentAiConfigInput, AiQuickAction } from '../types/ai-settings';
import { AiSettingsAdminCard } from './ai-settings-admin-card';
import { AiSettingsQuickActionsSection, MINGO_QUICK_ACTIONS_CONFIG } from './ai-settings-quick-actions';
import { MingoAiChatEditor } from './mingo-ai-chat-editor';

export { MINGO_AI_CHAT_FORM_ID } from '../types/mingo-ai-chat.types';

interface MingoAiChatTabProps {
  /** `null` while the configuration loads: the tab draws its own skeleton. */
  aiConfig: AgentAiConfig | null;
  isEditMode: boolean;
  onSubmit: (input: AgentAiConfigInput) => void;
}

/**
 * The read-only tab: the summary card and the quick actions. With no configuration (the loading form) every part
 * draws its own loading state in the scope.
 */
function MingoAiChatOverview({
  aiConfig,
  providerModelLabel,
  actions,
}: {
  aiConfig?: AgentAiConfig;
  providerModelLabel?: string;
  actions?: AiQuickAction[];
}) {
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <AiSettingsAdminCard aiConfig={aiConfig} providerModelLabel={providerModelLabel} />
      <AiSettingsQuickActionsSection
        title="Mingo Quick Actions"
        actions={actions}
        isDefault={aiConfig?.quickActionsIsDefault}
        agentConfig={MINGO_QUICK_ACTIONS_CONFIG}
      />
    </div>
  );
}

export function MingoAiChatTab({ aiConfig, ...props }: MingoAiChatTabProps) {
  if (useLoadingScope() || aiConfig == null) {
    return <LoadingWhen loading>{props.isEditMode ? <MingoAiChatEditor /> : <MingoAiChatOverview />}</LoadingWhen>;
  }
  return <MingoAiChatTabContent aiConfig={aiConfig} {...props} />;
}

function MingoAiChatTabContent({ aiConfig, isEditMode, onSubmit }: MingoAiChatTabProps & { aiConfig: AgentAiConfig }) {
  const { modelsByProvider } = useSupportedModels();

  // OpenFrame defaults come straight from the Product Hub (the BE stores only
  // customs); shown in view mode and as the editor's dimmed preview/seed.
  const hubDefaults = useHubDefaultQuickActions(MINGO_QUICK_ACTIONS_CONFIG.agentSlug);
  // `undefined` until the hub answers: the lists draw their own loading state, never an empty list.
  const defaultActions = hubDefaults.loaded ? hubDefaults.actions : undefined;

  if (!isEditMode) {
    const modelLabel = getProviderModelLabel(modelsByProvider, aiConfig.llmProvider, aiConfig.providerModel);
    return (
      <MingoAiChatOverview
        aiConfig={aiConfig}
        providerModelLabel={modelLabel}
        actions={aiConfig.quickActionsIsDefault ? defaultActions : aiConfig.quickActions}
      />
    );
  }

  return (
    <MingoAiChatEditor
      aiConfig={aiConfig}
      modelsByProvider={modelsByProvider}
      defaultActions={defaultActions}
      onSubmit={onSubmit}
    />
  );
}
