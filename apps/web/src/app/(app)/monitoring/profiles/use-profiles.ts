'use client';

import { useQuery } from '@tanstack/react-query';
import { graphql } from 'react-relay';
import type { useProfilesCustomerDeviceCountsQuery } from '@/__generated__/useProfilesCustomerDeviceCountsQuery.graphql';
import type { useProfilesCustomersQuery } from '@/__generated__/useProfilesCustomersQuery.graphql';
import type { useProfilesDefaultsQuery } from '@/__generated__/useProfilesDefaultsQuery.graphql';
import type { useProfilesDetailQuery } from '@/__generated__/useProfilesDetailQuery.graphql';
import type { useProfilesListQuery } from '@/__generated__/useProfilesListQuery.graphql';
import { getFullImageUrl } from '@/lib/image-url';
import { ensureGlobalIdForType } from '@/lib/relay-id';
import { MDM_PROFILES_QUERY_KEY } from './profile-contract';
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
        createTicket
      }
    }
  }
`;

function toProfileListItem(profile: useProfilesListQuery['response']['mdmProfiles'][number]) {
  const { id, name, organizationIds, verified, verifying, pending, failed, createdAt, incidentRule } = profile;
  const { createIncident, severity, createTicket } = incidentRule;
  return {
    id,
    name,
    organizationIds,
    verified,
    verifying,
    pending,
    failed,
    createdAt,
    incidentRule: { createIncident, severity, createTicket },
  };
}

export type ProfileListItem = ReturnType<typeof toProfileListItem>;

export function useProfiles() {
  return useQuery({
    queryKey: [...MDM_PROFILES_QUERY_KEY, 'list'],
    queryFn: async () =>
      (await readProfileQuery<useProfilesListQuery>(profilesListQuery, {})).mdmProfiles.map(toProfileListItem),
    ...profileStatusPoll,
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
  const { id, name, organizationIds, payload, locUris, createdAt, incidentRule } = profile;
  return { id, name, organizationIds, payload, locUris, createdAt, incidentRule: toProfileRule(incidentRule) };
}

export type Profile = ReturnType<typeof toProfile>;

export function useProfile(id: string) {
  return useQuery({
    queryKey: [...MDM_PROFILES_QUERY_KEY, 'profile', id],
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
    queryKey: ['mdm-profile-customers', ids],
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
    queryKey: ['mdm-profile-customer-device-counts', ids],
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
    queryKey: [...MDM_PROFILES_QUERY_KEY, 'defaults'],
    queryFn: async () => {
      const { mdmProfileIncidentDefaults } = await readProfileQuery<useProfilesDefaultsQuery>(profileDefaultsQuery, {});
      return toProfileRule(mdmProfileIncidentDefaults);
    },
    enabled,
  });
}

export { useMachineProfiles, useProfileDevices, useRetryProfile } from './use-profile-delivery';
export {
  useCreateProfile,
  useDeleteProfile,
  useUpdateProfile,
  useUpdateProfileDefaults,
} from './use-profile-mutations';
