'use client';

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { API_GRAPHQL_PATH } from '@/lib/graphql-router';
import { rawIdOfType, toGlobalId } from '@/lib/relay-id';
import { extractGraphQlData, type GraphQlResponse } from '../../../tickets/utils/graphql';

const CUSTOMER_NAMES = `
  query MemoryCustomerNames($ids: [ID!]!) {
    nodes(ids: $ids) {
      ... on Organization { organizationId name }
    }
  }
`;

const EMPTY_NAMES: ReadonlyMap<string, string> = new Map();

export function useMemoryCustomerNames(
  organizationIds: readonly string[],
  enabled = true,
): ReadonlyMap<string, string> {
  const ids = [...new Set(organizationIds.map(id => rawIdOfType('Organization', id)))].sort();
  const query = useQuery({
    queryKey: ['memory-customer-names', ids],
    enabled: enabled && ids.length > 0,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const response = await apiClient.post<
        GraphQlResponse<{
          nodes: ({ organizationId: string; name: string } | null)[];
        }>
      >(
        API_GRAPHQL_PATH,
        { query: CUSTOMER_NAMES, variables: { ids: ids.map(id => toGlobalId('Organization', id)) } },
        { signal },
      );
      const { nodes } = extractGraphQlData(response);
      return new Map(nodes.flatMap(node => (node?.name ? [[node.organizationId, node.name]] : [])));
    },
  });
  return query.data ?? EMPTY_NAMES;
}
