import { memoryGraphql } from './memory-api';

const LOADED_RULES_QUERY = `
  query MingoMemoryLoadedRules($organizationId: ID) {
    mingoMemoryLoadedSummary(organizationId: $organizationId) {
      workspaceRuleCount
      customerRuleCount
      estimatedTokens
      maxTokens
    }
  }
`;

export interface LoadedRulesSummary {
  workspaceRuleCount: number;
  customerRuleCount: number;
  estimatedTokens: number;
  maxTokens: number;
}

export async function fetchLoadedRulesSummary(
  organizationId: string | null,
  signal?: AbortSignal,
): Promise<LoadedRulesSummary | null> {
  const data = await memoryGraphql<{ mingoMemoryLoadedSummary: LoadedRulesSummary | null }>(
    LOADED_RULES_QUERY,
    { organizationId },
    signal,
  );
  return data.mingoMemoryLoadedSummary;
}
