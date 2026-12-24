import { extractGraphQlData, type GraphQlResponse } from '@/app/(app)/tickets/utils/graphql';
import { apiClient } from '@/lib/api-client';

export async function postGraphQl<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  return extractGraphQlData(await apiClient.post<GraphQlResponse<T>>('/api/graphql', { query, variables }));
}
