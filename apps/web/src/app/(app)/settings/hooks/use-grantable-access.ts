'use client';

import { useMemo, useState } from 'react';
import { graphql } from 'react-relay';
import type { useGrantableAccessQuery } from '@/__generated__/useGrantableAccessQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { rawIdOfType } from '@/lib/relay-id';

const grantableAccessQuery = graphql`
  query useGrantableAccessQuery($list: Boolean!) {
    grantableRoles @include(if: $list) {
      id
      name
      description
      locked
    }
    grantableCustomers @include(if: $list) {
      all
      items {
        id
        name
      }
    }
  }
`;

/** A role the signed-in person may give. Owner and Admin are `locked`: always every customer. */
export type GrantableRole = NonNullable<useGrantableAccessQuery['response']['grantableRoles']>[number];

/** A customer as the pickers take it: `value` is the raw organization id. */
export interface CustomerOption {
  value: string;
  label: string;
}

/** A customer of someone's access (`CustomerRef`, by global id) as the pickers take it. */
export function toCustomerOption({ id, name }: { readonly id: string; readonly name: string }): CustomerOption {
  return { value: rawIdOfType('Organization', id), label: name };
}

/** What the signed-in person may give to a key, an invitation or a person (RBAC): never more than they have. */
export interface GrantableAccess {
  roles: readonly GrantableRole[];
  /** They have every customer, so they may give any; `customers` is then empty. */
  everyCustomer: boolean;
  customers: CustomerOption[];
}

/**
 * Reads what the signed-in person may give. `access` is null until it is answered; with `isLoading` false that is a
 * failed read, never "nothing to give". `network-only` asks on every mount: for a form that opens.
 */
export function useGrantableAccess(enabled: boolean, fetchPolicy: 'network-only' | 'store-or-network') {
  const { data, isLoading, refetch } = useNonSuspendingQuery<useGrantableAccessQuery>(
    grantableAccessQuery,
    { list: true },
    enabled,
    fetchPolicy,
  );
  const [isRefetching, setIsRefetching] = useState(false);
  const { grantableRoles, grantableCustomers } = data;

  // Memoized for its identity: the names of the keys' roles are built on it (`useKeyAccess`).
  const access = useMemo<GrantableAccess | null>(
    () =>
      grantableRoles && grantableCustomers
        ? {
            roles: grantableRoles,
            everyCustomer: grantableCustomers.all,
            customers: grantableCustomers.items.map(toCustomerOption),
          }
        : null,
    [grantableRoles, grantableCustomers],
  );

  return {
    access,
    isLoading,
    isRefetching,
    /** Asks again. A failure leaves what was read before, or the failed state. */
    refetch: () => {
      setIsRefetching(true);
      return refetch()
        .catch(() => undefined)
        .finally(() => setIsRefetching(false));
    },
  };
}
