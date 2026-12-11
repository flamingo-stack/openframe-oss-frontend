'use client';

import type { AutocompleteOption } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useQuery } from '@tanstack/react-query';
import { fetchQuery, graphql } from 'react-relay';
import type { useRequesterOptionsOrgUsersQuery as UseRequesterOptionsOrgUsersQueryType } from '@/__generated__/useRequesterOptionsOrgUsersQuery.graphql';
import type { useRequesterOptionsQuery as UseRequesterOptionsQueryType } from '@/__generated__/useRequesterOptionsQuery.graphql';
import { useTenantManagementV2Gate } from '@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate';
import { OrgUserSource } from '@/generated/schema-enums';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { getRelayEnvironment } from '@/lib/relay';
import { mailboxRequestErrorMessage } from '../../utils/mailbox-errors';

const REQUESTER_OPTIONS_LIMIT = 50;
/** The sources of the accounts a release takes as the requester. */
const SYNCED_SOURCES: readonly string[] = [OrgUserSource.MICROSOFT_365, OrgUserSource.GOOGLE_WORKSPACE];
const heldEmailRequesterQueryKeys = {
  options: (organizationId: string | null, directoryGate: FeatureFlagGate, search: string) =>
    ['held-email-requesters', organizationId, directoryGate, search] as const,
};

/**
 * The people a customer's directory rules claim, by name (contract part D: the requester is a directory user, recorded
 * by its `org_users` id). A person with several accounts is offered once, by its first synced account; the API refuses
 * one added by hand.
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
            source
          }
        }
      }
    }
  }
`;

const useRequesterOptionsOrgUsersQuery = graphql`
  query useRequesterOptionsOrgUsersQuery($organizationId: ID!, $search: String, $first: Int!) {
    microsoft: orgUsers(
      organizationId: $organizationId
      search: $search
      source: MICROSOFT_365
      pagination: { limit: $first }
    ) {
      edges {
        node {
          id
          displayName
          email
        }
      }
    }
    google: orgUsers(
      organizationId: $organizationId
      search: $search
      source: GOOGLE_WORKSPACE
      pagination: { limit: $first }
    ) {
      edges {
        node {
          id
          displayName
          email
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
    const account = node.accounts.find(({ source }) => SYNCED_SOURCES.includes(source));
    return account ? [{ value: account.id, label: node.displayName, description: node.email ?? undefined }] : [];
  });
}

async function fetchSyncedRequesterOptions(organizationId: string, search: string): Promise<RequesterOption[]> {
  const data = await fetchQuery<UseRequesterOptionsOrgUsersQueryType>(
    getRelayEnvironment(),
    useRequesterOptionsOrgUsersQuery,
    { organizationId, search: search || null, first: REQUESTER_OPTIONS_LIMIT },
  ).toPromise();
  if (!data) return NO_OPTIONS;

  return [...data.microsoft.edges, ...data.google.edges]
    .map(({ node }) => ({ value: node.id, label: node.displayName, description: node.email ?? undefined }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/**
 * The requester picker's options for one customer. Imperative `fetchQuery` behind react-query rather than a suspending
 * read: it runs on every keystroke, and a Suspense boundary would blank the open list between characters.
 */
export function useRequesterOptions(organizationId: string | null, search: string) {
  const directoryGate = useTenantManagementV2Gate();
  const fetchOptions = directoryGate === 'on' ? fetchRequesterOptions : fetchSyncedRequesterOptions;
  const query = useQuery({
    queryKey: heldEmailRequesterQueryKeys.options(organizationId, directoryGate, search),
    queryFn: () => fetchOptions(organizationId ?? '', search),
    enabled: !!organizationId && directoryGate !== 'loading',
    placeholderData: (previous, previousQuery) => {
      const [, previousOrganizationId, previousGate] = previousQuery?.queryKey ?? [];
      return previousOrganizationId === organizationId && previousGate === directoryGate ? previous : undefined;
    },
  });
  return {
    options: organizationId ? (query.data ?? NO_OPTIONS) : NO_OPTIONS,
    isLoading: !!organizationId && (directoryGate === 'loading' || query.isLoading),
    error: query.isError ? mailboxRequestErrorMessage(query.error) : undefined,
  };
}
