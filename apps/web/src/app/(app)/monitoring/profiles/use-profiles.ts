'use client';

import { useQuery } from '@tanstack/react-query';
import { graphql } from 'react-relay';
import type { useProfilesCustomerDeviceCountsQuery } from '@/__generated__/useProfilesCustomerDeviceCountsQuery.graphql';
import type { useProfilesCustomersQuery } from '@/__generated__/useProfilesCustomersQuery.graphql';
import type { useProfilesDefaultsQuery } from '@/__generated__/useProfilesDefaultsQuery.graphql';
import type { useProfilesDetailQuery } from '@/__generated__/useProfilesDetailQuery.graphql';
import type { useProfilesListQuery } from '@/__generated__/useProfilesListQuery.graphql';
import type {
  useProfilesPageQuery,
  useProfilesPageQuery$variables,
} from '@/__generated__/useProfilesPageQuery.graphql';
import { getFullImageUrl } from '@/lib/image-url';
import { ensureGlobalIdForType } from '@/lib/relay-id';
import { profileKeys } from './profile-contract';
import { profileStatusPoll, readProfileQuery } from './read-profile-query';

const profilesListQuery = graphql`
  query useProfilesListQuery {
    mdmProfiles(platform: WINDOWS) {
      id
      name
      organizationIds
      verified
      verifying
      pending
      failed
      createdAt
      incidentRule {
        createIncident
        severity
      }
    }
  }
`;

function toProfileListItem(profile: useProfilesListQuery['response']['mdmProfiles'][number]) {
  const { id, name, organizationIds, verified, verifying, pending, failed, createdAt, incidentRule } = profile;
  const { createIncident, severity } = incidentRule;
  return {
    id,
    name,
    organizationIds,
    verified,
    verifying,
    pending,
    failed,
    createdAt,
    incidentRule: { createIncident, severity },
  };
}

export type ProfileListItem = ReturnType<typeof toProfileListItem>;

/** The Windows profiles. `refetchInterval` replaces the status poll where the page has its own refresh control. */
export function useProfiles(refetchInterval?: false | (() => number | false)) {
  return useQuery({
    queryKey: profileKeys.list,
    queryFn: async () =>
      (await readProfileQuery<useProfilesListQuery>(profilesListQuery, {})).mdmProfiles.map(toProfileListItem),
    ...profileStatusPoll,
    ...(refetchInterval === undefined ? {} : { refetchInterval }),
  });
}

const profilesPageQuery = graphql`
  query useProfilesPageQuery(
    $search: String
    $filter: MdmProfileFilterInput
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    mdmProfilesConnection(
      platform: WINDOWS
      search: $search
      filter: $filter
      first: $first
      after: $after
      last: $last
      before: $before
    ) {
      edges {
        node {
          id
          name
          organizationIds
          verified
          verifying
          pending
          failed
          createdAt
          incidentRule {
            createIncident
            severity
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
      filteredCount
      organizationIds
    }
  }
`;

export function useProfilesPage(
  variables: useProfilesPageQuery$variables,
  refetchInterval: false | (() => number | false),
) {
  return useQuery({
    queryKey: [...profileKeys.list, variables],
    queryFn: async () => {
      const { mdmProfilesConnection: page } = await readProfileQuery<useProfilesPageQuery>(
        profilesPageQuery,
        variables,
      );
      return {
        rows: page.edges.map(({ node }) => toProfileListItem(node)),
        pageInfo: page.pageInfo,
        filteredCount: page.filteredCount,
        organizationIds: page.organizationIds,
      };
    },
    ...profileStatusPoll,
    refetchInterval,
  });
}

const profileDetailQuery = graphql`
  query useProfilesDetailQuery($id: ID!) {
    mdmProfile(id: $id) {
      id
      name
      organizationIds
      payload
      locUris
      createdAt
      createdBy
      verified
      verifying
      pending
      failed
      incidentRule {
        createIncident
        severity
        createTicket
        ticketStatusId
        ticketAssigneeId
      }
    }
  }
`;

function toProfileRule(rule: useProfilesDefaultsQuery['response']['mdmProfileIncidentDefaults']) {
  const { createIncident, severity, createTicket, ticketStatusId, ticketAssigneeId } = rule;
  return { createIncident, severity, createTicket, ticketStatusId, ticketAssigneeId };
}

function toProfile(profile: NonNullable<useProfilesDetailQuery['response']['mdmProfile']>) {
  const { id, name, organizationIds, payload, locUris, createdAt, createdBy, incidentRule } = profile;
  const { verified, verifying, pending, failed } = profile;
  return {
    id,
    name,
    organizationIds,
    payload,
    locUris,
    createdAt,
    createdBy,
    verified,
    verifying,
    pending,
    failed,
    incidentRule: toProfileRule(incidentRule),
  };
}

export type Profile = ReturnType<typeof toProfile>;

export function useProfile(id: string) {
  return useQuery({
    queryKey: profileKeys.profile(id),
    queryFn: async () => {
      const { mdmProfile } = await readProfileQuery<useProfilesDetailQuery>(profileDetailQuery, { id });
      return mdmProfile ? toProfile(mdmProfile) : null;
    },
  });
}

const profileCustomersQuery = graphql`
  query useProfilesCustomersQuery($ids: [ID!]!) {
    nodes(ids: $ids) {
      __typename
      ... on Organization {
        organizationId
        name
        image {
          imageUrl
          hash
        }
      }
    }
  }
`;

export function useProfileCustomers(organizationIds: readonly string[]) {
  const ids = [...new Set(organizationIds)].sort();
  return useQuery({
    queryKey: profileKeys.customers(ids),
    queryFn: async () => {
      const result = await readProfileQuery<useProfilesCustomersQuery>(profileCustomersQuery, {
        ids: ids.map(id => ensureGlobalIdForType('Organization', id)),
      });
      return result.nodes.flatMap(node =>
        node?.__typename === 'Organization'
          ? [
              {
                label: node.name,
                value: node.organizationId,
                imageUrl: getFullImageUrl(node.image?.imageUrl, node.image?.hash),
              },
            ]
          : [],
      );
    },
    enabled: ids.length > 0,
  });
}

const profileCustomerDeviceCountsQuery = graphql`
  query useProfilesCustomerDeviceCountsQuery($ids: [ID!]!) {
    nodes(ids: $ids) {
      __typename
      ... on Organization {
        organizationId
        windowsMdmEnrolledDeviceCount
      }
    }
  }
`;

export function useProfileCustomerDeviceCounts(organizationIds: readonly string[]) {
  const ids = [...new Set(organizationIds)].sort();
  return useQuery({
    queryKey: profileKeys.customerDeviceCounts(ids),
    queryFn: async () => {
      const { nodes } = await readProfileQuery<useProfilesCustomerDeviceCountsQuery>(profileCustomerDeviceCountsQuery, {
        ids: ids.map(id => ensureGlobalIdForType('Organization', id)),
      });
      return new Map(
        nodes.flatMap(node =>
          node?.__typename === 'Organization' && node.windowsMdmEnrolledDeviceCount != null
            ? [[node.organizationId, node.windowsMdmEnrolledDeviceCount] as const]
            : [],
        ),
      );
    },
    enabled: ids.length > 0,
  });
}

const profileDefaultsQuery = graphql`
  query useProfilesDefaultsQuery {
    mdmProfileIncidentDefaults {
      createIncident
      severity
      createTicket
      ticketStatusId
      ticketAssigneeId
    }
  }
`;

export function useProfileDefaults(enabled = true) {
  return useQuery({
    queryKey: profileKeys.defaults,
    queryFn: async () => {
      const { mdmProfileIncidentDefaults } = await readProfileQuery<useProfilesDefaultsQuery>(profileDefaultsQuery, {});
      return toProfileRule(mdmProfileIncidentDefaults);
    },
    enabled,
  });
}

export {
  PROFILE_DEVICES_PAGE_SIZE,
  type ProfileIncident,
  useMachineProfiles,
  useProfileDevices,
  useProfileIncidents,
  useRetryProfile,
} from './use-profile-delivery';
export { useCreateProfile, useDeleteProfile, useUpdateProfile } from './use-profile-mutations';
