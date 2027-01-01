import { extractGraphQlData, type GraphQlResponse } from '@/app/(app)/tickets/utils/graphql';
import { apiClient } from '@/lib/api-client';

export async function postGraphQl<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  // oxlint-disable-next-line eslint-js/no-restricted-syntax -- older than the rule: moves to Relay when the feature is reworked
  return extractGraphQlData(await apiClient.post<GraphQlResponse<T>>('/api/graphql', { query, variables }));
}
