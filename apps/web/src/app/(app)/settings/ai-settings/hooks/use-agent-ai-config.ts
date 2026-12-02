'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DIALOG_MODEL_QUERY_PREFIX } from '@/app/(app)/mingo/models/dialog-model-api';
import type { AIProvider } from '@/generated/schema-enums';
import { apiClient } from '@/lib/api-client';
import { queryState } from '@/lib/query-state';
import {
  GET_ADMIN_AI_CONFIG_QUERY,
  GET_CLIENT_AI_CONFIG_QUERY,
  UPDATE_ADMIN_AI_CONFIG_MUTATION,
  UPDATE_CLIENT_AI_CONFIG_MUTATION,
} from '../queries/ai-settings-queries';
import type { AgentAiConfig, AgentAiConfigInput, AgentType, AnswerStyle } from '../types/ai-settings';
import type { GraphqlResponse, MutationPayloadGql } from './chat-graphql';
import { organizationAiConfigQueryKeys } from './use-organization-ai-config';

export const agentAiConfigQueryKeys = {
  detail: (agentType: AgentType) => ['agent-ai-config', agentType] as const,
};

interface QuickActionGql {
  id: string;
  name: string;
  instructions: string;
  iconName?: string | null;
  iconUrl?: string | null;
  /** `JSON` scalar - arrives as the stored object (e.g. `{ color }`). */
  iconProps?: Record<string, unknown> | null;
}

interface AgentAiConfigGql {
  id: string;
  agentType: AgentType;
  llmProvider: AIProvider;
  providerModel: string;
  answerStyle: AnswerStyle | null;
  customPrompt: string | null;
  quickActionsIsDefault: boolean | null;
  quickActions: QuickActionGql[] | null;
  createdAt: string;
  updatedAt: string | null;
}

function toAgentAiConfig(raw: AgentAiConfigGql): AgentAiConfig {
  return {
    id: raw.id,
    agentType: raw.agentType,
    llmProvider: raw.llmProvider,
    providerModel: raw.providerModel,
    answerStyle: raw.answerStyle ?? null,
    customPrompt: raw.customPrompt ?? null,
    // BE default is true (defaults come from Product Hub until customized).
    quickActionsIsDefault: raw.quickActionsIsDefault ?? true,
    quickActions: (raw.quickActions ?? []).map(q => ({
      id: q.id,
      name: q.name,
      instructions: q.instructions,
      iconName: q.iconName ?? null,
      iconUrl: q.iconUrl ?? null,
      iconProps: q.iconProps ?? null,
    })),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt ?? null,
  };
}

async function fetchAiConfig(query: string, responseKey: string): Promise<AgentAiConfig | null> {
  const response = await apiClient.post<GraphqlResponse<Record<string, AgentAiConfigGql | null>>>('/chat/graphql', {
    query,
  });

  if (!response.ok || !response.data) {
    throw new Error(response.error || 'Failed to load AI config');
  }
  if (response.data.errors?.length) {
    throw new Error(response.data.errors.map(e => e.message).join(', '));
  }

  const raw = response.data.data?.[responseKey];
  return raw ? toAgentAiConfig(raw) : null;
}

interface UseAiConfigOptions {
  enabled?: boolean;
}

function useAiConfigQuery(
  agentType: AgentType,
  query: string,
  responseKey: string,
  { enabled = true }: UseAiConfigOptions,
) {
  const result = useQuery({
    queryKey: agentAiConfigQueryKeys.detail(agentType),
    queryFn: () => fetchAiConfig(query, responseKey),
    enabled,
  });

  return {
    config: result.data ?? null,
    // `gate` reflects the tab: an inactive tab's query never runs, so it must
    // report idle rather than loading.
    ...queryState(result, enabled ? 'open' : 'closed'),
    refetch: result.refetch,
  };
}

/** CLIENT (Fae) AI logic config, tenant-wide. `config` is null when not yet configured. */
export function useClientAiConfig(options: UseAiConfigOptions = {}) {
  return useAiConfigQuery('CLIENT', GET_CLIENT_AI_CONFIG_QUERY, 'clientAiConfig', options);
}

/** ADMIN (Mingo) AI logic config, tenant-wide. `config` is null when not yet configured. */
export function useAdminAiConfig(options: UseAiConfigOptions = {}) {
  return useAiConfigQuery('ADMIN', GET_ADMIN_AI_CONFIG_QUERY, 'adminAiConfig', options);
}

async function postUpdateAiConfig(
  mutation: string,
  responseKey: string,
  input: AgentAiConfigInput,
): Promise<AgentAiConfig | null> {
  const response = await apiClient.post<
    GraphqlResponse<Record<string, MutationPayloadGql & { aiConfig: AgentAiConfigGql | null }>>
  >('/chat/graphql', { query: mutation, variables: { input } });

  if (!response.ok || !response.data) {
    throw new Error(response.error || 'Failed to save AI config');
  }
  if (response.data.errors?.length) {
    throw new Error(response.data.errors.map(e => e.message).join(', '));
  }

  const payload = response.data.data?.[responseKey];
  const userErrors = payload?.userErrors ?? [];
  if (userErrors.length > 0) {
    throw new Error(userErrors.map(e => e.message).join(', '));
  }
  return payload?.aiConfig ? toAgentAiConfig(payload.aiConfig) : null;
}

/**
 * Mutation hooks return `mutateAsync` so the CLIENT screen can save the AI
 * config and the client view together and surface a single combined toast.
 * Feedback (toasts) is owned by the caller, not these hooks.
 */
function useUpdateAiConfig(agentType: AgentType, mutation: string, responseKey: string) {
  const queryClient = useQueryClient();

  const result = useMutation({
    mutationFn: (input: AgentAiConfigInput) => postUpdateAiConfig(mutation, responseKey, input),
    onSuccess: async (config, input) => {
      const configQueries = { queryKey: agentAiConfigQueryKeys.detail(agentType) };
      if (agentType === 'ADMIN' && input.llmProvider && input.providerModel) {
        const dialogQueries = { queryKey: DIALOG_MODEL_QUERY_PREFIX };
        await Promise.all([queryClient.cancelQueries(configQueries), queryClient.cancelQueries(dialogQueries)]);
        if (config) queryClient.setQueryData(configQueries.queryKey, config);
        await Promise.all([queryClient.invalidateQueries(configQueries), queryClient.invalidateQueries(dialogQueries)]);
        return;
      }

      void queryClient.invalidateQueries(configQueries);
      // The tenant CLIENT config is the EFFECTIVE config for every org still on
      // `inheritDefault` — drop all org-scoped caches so mounted customer pages
      // pick up the new values without a reload.
      if (agentType === 'CLIENT') {
        void queryClient.invalidateQueries({ queryKey: organizationAiConfigQueryKeys.all });
      }
    },
  });

  return { update: result.mutateAsync, isPending: result.isPending };
}

export function useUpdateClientAiConfig() {
  return useUpdateAiConfig('CLIENT', UPDATE_CLIENT_AI_CONFIG_MUTATION, 'updateClientAiConfig');
}

export function useUpdateAdminAiConfig() {
  return useUpdateAiConfig('ADMIN', UPDATE_ADMIN_AI_CONFIG_MUTATION, 'updateAdminAiConfig');
}
