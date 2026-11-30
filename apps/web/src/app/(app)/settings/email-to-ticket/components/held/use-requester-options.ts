'use client';

import type { AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { fetchQuery, graphql } from 'react-relay';
import type { useRequesterOptionsQuery as UseRequesterOptionsQueryType } from '@/__generated__/useRequesterOptionsQuery.graphql';
import { getRelayEnvironment } from '@/lib/relay';

const REQUESTER_OPTIONS_LIMIT = 50;

/**
 * The people a customer's directory rules claim, by name (contract part D: the requester is a directory user, recorded
 * by its `org_users` id). A person with several accounts is offered once, by its first account.
 */
const useRequesterOptionsQuery = graphql`
  query useRequesterOptionsQuery($organizationId: ID!, $search: String, $first: Int!) {
    directoryUsers(organizationId: $organizationId, search: $search, first: $first) {
      edges {
        node {
          displayName
          email
          accounts {
            id
          }
        }
      }
    }
  }
`;

/** A person: the name, their address under it (`description`). */
export type RequesterOption = AutocompleteOption;

const NO_OPTIONS: RequesterOption[] = [];

async function fetchRequesterOptions(organizationId: string, search: string): Promise<RequesterOption[]> {
  const data = await fetchQuery<UseRequesterOptionsQueryType>(getRelayEnvironment(), useRequesterOptionsQuery, {
    organizationId,
    search: search || null,
    first: REQUESTER_OPTIONS_LIMIT,
  }).toPromise();
  return (data?.directoryUsers.edges ?? []).flatMap(({ node }) => {
    const account = node.accounts[0];
    return account ? [{ value: account.id, label: node.displayName, description: node.email ?? undefined }] : [];
  });
}

/**
 * The requester picker's options for one customer. Imperative `fetchQuery` behind react-query rather than a suspending
 * read: it runs on every keystroke, and a Suspense boundary would blank the open list between characters.
 */
export function useRequesterOptions(organizationId: string | null, search: string) {
  const query = useQuery({
    queryKey: ['held-email-requesters', organizationId, search],
    queryFn: () => fetchRequesterOptions(organizationId ?? '', search),
    enabled: !!organizationId,
    placeholderData: keepPreviousData,
  });
  return { options: organizationId ? (query.data ?? NO_OPTIONS) : NO_OPTIONS, isLoading: query.isLoading };
}
