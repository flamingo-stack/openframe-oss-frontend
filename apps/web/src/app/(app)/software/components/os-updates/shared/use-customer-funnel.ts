'use client';

import type { DataTableFilterOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { fetchQuery, graphql } from 'react-relay';
import type { useCustomerFunnelQuery as UseCustomerFunnelQueryType } from '@/__generated__/useCustomerFunnelQuery.graphql';
import { getErrorMessage } from '@/lib/handle-api-error';
import { getRelayEnvironment } from '@/lib/relay';

const useCustomerFunnelQuery = graphql`
  query useCustomerFunnelQuery($first: Int!) {
    organizations(first: $first) {
      edges {
        node {
          organizationId
          name
        }
      }
    }
  }
`;

/**
 * The customers a Customer funnel offers. The lib's funnel search filters the options it holds (it has no server search
 * hook), so the funnel reads them whole; an MSP's customers run to a few hundred.
 */
const CUSTOMER_FUNNEL_LIMIT = 500;

const customerFunnelQueryKeys = { options: ['os-updates', 'customer-funnel', CUSTOMER_FUNNEL_LIMIT] as const };

const NO_OPTIONS: DataTableFilterOption[] = [];

async function fetchCustomerOptions(): Promise<DataTableFilterOption[]> {
  const data = await fetchQuery<UseCustomerFunnelQueryType>(getRelayEnvironment(), useCustomerFunnelQuery, {
    first: CUSTOMER_FUNNEL_LIMIT,
  }).toPromise();
  return (data?.organizations.edges ?? [])
    .map(({ node }) => ({ id: node.organizationId, value: node.organizationId, label: node.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * A Customer column's `meta.filter`: the tenant's customers by name, read when the funnel first opens. Imperative
 * `fetchQuery` behind react-query rather than a suspending read: the options feed the column meta of a table rendered by
 * the same component, and a Suspense boundary there would blank the table while the funnel loads.
 */
export function useCustomerFunnel() {
  const { toast } = useToast();
  const [opened, setOpened] = useState(false);
  const query = useQuery({
    queryKey: customerFunnelQueryKeys.options,
    queryFn: fetchCustomerOptions,
    enabled: opened,
    staleTime: Infinity,
  });

  // Once per failed read: a reopening after a failure reads again, and its own failure toasts again.
  const failedAt = query.isError ? query.errorUpdatedAt : 0;
  const failure = query.isError ? getErrorMessage(query.error) : null;
  useEffect(() => {
    if (failedAt && failure) toast({ title: "Couldn't load customers", description: failure, variant: 'destructive' });
  }, [failedAt, failure, toast]);

  return {
    options: query.data ?? NO_OPTIONS,
    loadOnOpen: true,
    loading: query.isFetching,
    onOpenChange: (open: boolean) => {
      if (open) setOpened(true);
      if (open && query.isError) void query.refetch();
    },
    search: { placeholder: 'Search for Customer' },
  };
}

export type CustomerFunnel = ReturnType<typeof useCustomerFunnel>;
