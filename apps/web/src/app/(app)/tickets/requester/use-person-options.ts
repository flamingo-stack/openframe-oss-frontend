'use client';

import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { fetchQuery, graphql } from 'react-relay';
import type { usePersonOptionsQuery as UsePersonOptionsQueryType } from '@/__generated__/usePersonOptionsQuery.graphql';
import { getErrorMessage } from '@/lib/handle-api-error';
import { getRelayEnvironment } from '@/lib/relay';

/** How many people one search offers. */
const PERSON_OPTIONS_LIMIT = 20;

/**
 * The people a requester may be (A7, A8): the Users list of the ticket's customer, or of every customer while the
 * ticket has none. `profiles` leaves out deprovisioned profiles and accounts marked Not a person, which is the backend's
 * default for who the picker offers.
 *
 * TODO(17tkuw64b10 open question "Who the picker offers", PM): default kept, everyone in the list but Deprovisioned
 * profiles and accounts marked Not a person.
 */
const usePersonOptionsQuery = graphql`
  query usePersonOptionsQuery($organizationId: ID, $search: String, $first: Int!) {
    profiles(organizationId: $organizationId, search: $search, first: $first) {
      edges {
        node {
          id
          displayName
          jobTitle
          email
          customers {
            organizationId
            name
          }
        }
      }
    }
  }
`;

/** A person the picker offers: the name, title or address under it, and the customers they are at. */
export interface PersonOption {
  value: string;
  label: string;
  description?: string;
  customers: Array<{ organizationId: string; name: string }>;
}

const NO_OPTIONS: PersonOption[] = [];

async function fetchPersonOptions(organizationId: string | null, search: string): Promise<PersonOption[]> {
  const data = await fetchQuery<UsePersonOptionsQueryType>(getRelayEnvironment(), usePersonOptionsQuery, {
    organizationId,
    search: search || null,
    first: PERSON_OPTIONS_LIMIT,
  }).toPromise();
  return (data?.profiles.edges ?? []).map(({ node }) => ({
    value: node.id,
    label: node.displayName,
    description: [node.jobTitle, node.email].filter(Boolean).join(' · ') || undefined,
    customers: node.customers.map(customer => ({ organizationId: customer.organizationId, name: customer.name })),
  }));
}

/**
 * The requester picker's options. Imperative `fetchQuery` behind react-query rather than a suspending read: it runs on
 * every keystroke, and a Suspense boundary would blank the open list between characters. `enabled` only while the
 * client identity gate is on: `profiles` exists only there.
 */
export function usePersonOptions(organizationId: string | null, { enabled }: { enabled: boolean }) {
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search, 300);
  const query = useQuery({
    queryKey: ['ticket-requester-options', organizationId, debounced] as const,
    queryFn: () => fetchPersonOptions(organizationId, debounced),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  return {
    options: enabled ? (query.data ?? NO_OPTIONS) : NO_OPTIONS,
    isLoading: enabled && query.isFetching,
    error: query.isError ? getErrorMessage(query.error) : undefined,
    onSearchChange: setSearch,
  };
}
