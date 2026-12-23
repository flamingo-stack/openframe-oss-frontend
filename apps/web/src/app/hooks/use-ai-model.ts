'use client';

import { useAdminAiConfig } from '@/app/(app)/settings/ai-settings/hooks/use-agent-ai-config';
import { getProviderModelLabel, useSupportedModels } from '@/app/(app)/settings/ai-settings/hooks/use-supported-models';
import { usePermissionGate } from './use-permission-gate';

export interface AiModel {
  provider: string;
  modelName: string;
  displayName: string;
}

/**
 * Tenant-wide ADMIN (Mingo) assistant model, from the GraphQL `adminAiConfig`
 * (the ADMIN agent has no per-organization override). Replaces the deprecated
 * REST `/chat/api/v1/ai-configuration` read. For CLIENT chats use the
 * model the newest answer names (the chat engine's `historyModelLabel`) or
 * `organizationClientAiConfig` instead: the effective client model is per-customer.
 *
 * The setting needs View on Settings (RBAC): without it nothing is asked, and the model is not known.
 */
export function useAiModelStatus() {
  const settings = usePermissionGate('SETTINGS_VIEW');
  const { config, isLoading: isConfigLoading } = useAdminAiConfig({ enabled: settings === 'allowed' });
  const { modelsByProvider, isLoading: isModelsLoading } = useSupportedModels();

  const aiModel: AiModel | null = config?.providerModel
    ? {
        provider: config.llmProvider,
        modelName: config.providerModel,
        displayName: getProviderModelLabel(modelsByProvider, config.llmProvider, config.providerModel),
      }
    : null;

  return { aiModel, isLoading: settings === 'loading' || isConfigLoading || isModelsLoading };
}

export function useAiModel() {
  return useAiModelStatus().aiModel;
}
