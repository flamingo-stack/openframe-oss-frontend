'use client';

import type { DataTableFilterOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { fetchQuery, graphql, useRelayEnvironment } from 'react-relay';
import type { useCustomerFunnelQuery as UseCustomerFunnelQueryType } from '@/__generated__/useCustomerFunnelQuery.graphql';
import { getErrorMessage } from '@/lib/handle-api-error';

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
 * The customers a Customer funnel offers. An MSP's customers run to a few hundred; the funnel searches them by name in
 * the list it holds, so it reads them whole, once, on its first opening.
 */
const CUSTOMER_FUNNEL_LIMIT = 500;

const NO_OPTIONS: DataTableFilterOption[] = [];

/** A Customer column's `meta.filter`: the tenant's customers by name, read when the funnel first opens. */
export function useCustomerFunnel() {
  const environment = useRelayEnvironment();
  const { toast } = useToast();
  const [options, setOptions] = useState<DataTableFilterOption[] | null>(null);
  const [loading, setLoading] = useState(false);

  const onOpenChange = (open: boolean) => {
    if (!open || options !== null || loading) return;
    setLoading(true);
    fetchQuery<UseCustomerFunnelQueryType>(environment, useCustomerFunnelQuery, { first: CUSTOMER_FUNNEL_LIMIT })
      .toPromise()
      .then(data => {
        const rows = (data?.organizations.edges ?? []).map(({ node }) => ({
          id: node.organizationId,
          value: node.organizationId,
          label: node.name,
        }));
        setOptions(rows.sort((a, b) => a.label.localeCompare(b.label)));
      })
      .catch((error: unknown) => {
        toast({ title: "Couldn't load customers", description: getErrorMessage(error), variant: 'destructive' });
      })
      .finally(() => setLoading(false));
  };

  return {
    options: options ?? NO_OPTIONS,
    loadOnOpen: true,
    loading,
    onOpenChange,
    search: { placeholder: 'Search for Customer' },
  };
}

export type CustomerFunnel = ReturnType<typeof useCustomerFunnel>;
