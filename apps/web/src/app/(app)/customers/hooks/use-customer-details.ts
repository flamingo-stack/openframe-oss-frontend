'use client';

import { skipToken, useQuery } from '@tanstack/react-query';
import { extractGraphQlData, type GraphQlResponse } from '@/app/(app)/tickets/utils/graphql';
import { CUSTOMER_RECORD } from '@/app/components/shared/page-records';
import { useIsRecordMissing } from '@/app/hooks/use-is-record-missing';
import { apiClient } from '@/lib/api-client';
import { MissingRecordError } from '@/lib/missing-record';
import { queryState } from '@/lib/query-state';
import { GET_ORGANIZATION_BY_ORGANIZATION_ID_QUERY } from '../queries/customers-queries';
import { type CustomerDetails, mapOrganization, type OrganizationNode } from '../utils/map-organization';

export type { CustomerDetails } from '../utils/map-organization';

export const customerDetailsQueryKeys = {
  all: ['organization-detail'] as const,
  detail: (id: string) => ['organization-detail', id] as const,
};

type OrganizationDetailsResponse = GraphQlResponse<{ organizationByOrganizationId?: OrganizationNode | null }>;

async function fetchCustomer(id: string): Promise<CustomerDetails> {
  // oxlint-disable-next-line eslint-js/no-restricted-syntax -- lint reports the address below; older than the rule, moves to Relay when the feature is reworked
  const response = await apiClient.post<OrganizationDetailsResponse>('/api/graphql', {
    query: GET_ORGANIZATION_BY_ORGANIZATION_ID_QUERY,
    variables: { organizationId: id },
  });

  // A GraphQL error can arrive next to a partial record (a non-null field nulled
  // out along with its parent). Seeding the edit form from that partial record
  // and saving would overwrite the real customer with blanks — so an error is a
  // load failure, never a record (`extractGraphQlData` throws on any). The error
  // keeps the backend's code, so a customer outside the person's scope is refused
  // once and said at once, not asked for three more times.
  const org = extractGraphQlData(response).organizationByOrganizationId;
  if (!org) {
    throw new MissingRecordError('Customer not found');
  }

  return mapOrganization(org);
}

export function useCustomerDetails(id?: string | null) {
  const query = useQuery({
    queryKey: customerDetailsQueryKeys.detail(id || ''),
    queryFn: id ? () => fetchCustomer(id) : skipToken,
  });

  // `gate: 'closed'` when there is no id: the query will never run, so it must
  // report idle rather than "loading forever".
  const state = queryState(query, id ? 'open' : 'closed');

  return {
    organization: query.data ?? null,
    ...state,
    /** `error` is a customer out of a limited person's reach: the pages say it is not there. */
    missing: useIsRecordMissing()(state.error && query.error, CUSTOMER_RECORD),
    refetch: query.refetch,
  };
}
