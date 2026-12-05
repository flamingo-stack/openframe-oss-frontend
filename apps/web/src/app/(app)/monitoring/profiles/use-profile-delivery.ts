'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphql } from 'react-relay';
import type { useProfileDeliveryDevicesQuery } from '@/__generated__/useProfileDeliveryDevicesQuery.graphql';
import type { useProfileDeliveryMachineQuery } from '@/__generated__/useProfileDeliveryMachineQuery.graphql';
import type { useProfileDeliveryRetryMutation } from '@/__generated__/useProfileDeliveryRetryMutation.graphql';
import { commitMutationPromise } from '@/lib/relay/commit-mutation';
import { MDM_PROFILES_QUERY_KEY, type ProfileStatus } from './profile-contract';
import { profileStatusPoll, readProfileQuery } from './read-profile-query';

const PROFILE_DEVICES_PAGE_SIZE = 20;

const profileDevicesQuery = graphql`
  query useProfileDeliveryDevicesQuery($profileId: ID!, $statuses: [MdmProfileStatus!], $first: Int!, $after: String) {
    mdmProfileDevices(profileId: $profileId, statuses: $statuses, first: $first, after: $after) {
      edges {
        node {
          machine {
            machineId
            hostname
            displayName
            organization {
              name
            }
          }
          status
          detail
          updatedAt
          incidentId
        }
      }
      pageInfo {
        endCursor
        hasNextPage
      }
    }
  }
`;

function toProfileDevicePage(result: useProfileDeliveryDevicesQuery['response']['mdmProfileDevices']) {
  const { edges, pageInfo } = result;
  return {
    edges: edges.map(({ node }) => {
      const { machine, status, detail, updatedAt, incidentId } = node;
      const { machineId, hostname, displayName, organization } = machine;
      return {
        node: {
          machine: {
            machineId,
            hostname,
            displayName,
            organization: organization ? { name: organization.name } : null,
          },
          status,
          detail,
          updatedAt,
          incidentId,
        },
      };
    }),
    pageInfo,
  };
}

export function useProfileDevices(profileId: string, statuses: ProfileStatus[], after: string | null) {
  return useQuery({
    queryKey: [...MDM_PROFILES_QUERY_KEY, 'devices', profileId, statuses, after],
    queryFn: async () => {
      const { mdmProfileDevices } = await readProfileQuery<useProfileDeliveryDevicesQuery>(profileDevicesQuery, {
        profileId,
        statuses: statuses.length ? statuses : null,
        first: PROFILE_DEVICES_PAGE_SIZE,
        after,
      });
      return toProfileDevicePage(mdmProfileDevices);
    },
    placeholderData: keepPreviousData,
    ...profileStatusPoll,
  });
}

const machineProfilesQuery = graphql`
  query useProfileDeliveryMachineQuery($machineId: String!) {
    device(machineId: $machineId) {
      mdm {
        state
        enrolledAt
        lastCheckInAt
        profiles {
          profileId
          name
          status
          detail
          updatedAt
          incidentId
        }
      }
    }
  }
`;

function toMachineProfiles(mdm: NonNullable<NonNullable<useProfileDeliveryMachineQuery['response']['device']>['mdm']>) {
  const { state, enrolledAt, lastCheckInAt, profiles } = mdm;
  return {
    state,
    enrolledAt,
    lastCheckInAt,
    profiles: profiles.map(({ profileId, name, status, detail, updatedAt, incidentId }) => ({
      profileId,
      name,
      status,
      detail,
      updatedAt,
      incidentId,
    })),
  };
}

export function useMachineProfiles(machineId: string) {
  return useQuery({
    queryKey: [...MDM_PROFILES_QUERY_KEY, 'machine', machineId],
    queryFn: async () => {
      const { device } = await readProfileQuery<useProfileDeliveryMachineQuery>(machineProfilesQuery, { machineId });
      return device?.mdm ? toMachineProfiles(device.mdm) : null;
    },
    enabled: Boolean(machineId),
    ...profileStatusPoll,
  });
}

type ProfileDevices = ReturnType<typeof toProfileDevicePage>;
type MachineProfiles = ReturnType<typeof toMachineProfiles> | null;

function updateMachineProfilesAfterRetry(
  data: MachineProfiles | undefined,
  profileId: string,
  { status, updatedAt }: Pick<useProfileDeliveryRetryMutation['response']['retryMdmProfile'], 'status' | 'updatedAt'>,
): MachineProfiles | undefined {
  if (!data) return data;
  return {
    ...data,
    profiles: data.profiles.map(profile => {
      if (profile.profileId !== profileId || profile.status !== 'FAILED') return profile;
      return { ...profile, status, detail: null, updatedAt };
    }),
  };
}

const retryProfileMutation = graphql`
  mutation useProfileDeliveryRetryMutation($profileId: ID!, $machineId: String!) {
    retryMdmProfile(profileId: $profileId, machineId: $machineId) {
      updatedAt
      status
    }
  }
`;

export function useRetryProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (variables: useProfileDeliveryRetryMutation['variables']) => {
      const result = await commitMutationPromise<useProfileDeliveryRetryMutation>(retryProfileMutation, variables);
      return result.retryMdmProfile;
    },
    onSuccess: async ({ status, updatedAt }, { profileId, machineId }) => {
      const deviceResults = [...MDM_PROFILES_QUERY_KEY, 'devices', profileId];
      const machineResults = [...MDM_PROFILES_QUERY_KEY, 'machine', machineId];
      await Promise.all([
        client.cancelQueries({ queryKey: deviceResults }),
        client.cancelQueries({ queryKey: machineResults }),
      ]);
      for (const [key, data] of client.getQueriesData<ProfileDevices>({ queryKey: deviceResults })) {
        if (!data) continue;
        const statusFilter = key[deviceResults.length];
        const statuses = Array.isArray(statusFilter) ? statusFilter : [];
        const keepInFilter = !statuses.length || statuses.includes(status);
        client.setQueryData<ProfileDevices>(key, {
          ...data,
          edges: data.edges.flatMap(edge => {
            if (edge.node.machine.machineId !== machineId || edge.node.status !== 'FAILED') return [edge];
            return keepInFilter ? [{ ...edge, node: { ...edge.node, status, detail: null, updatedAt } }] : [];
          }),
        });
      }
      client.setQueryData<MachineProfiles>(machineResults, data =>
        updateMachineProfilesAfterRetry(data, profileId, { status, updatedAt }),
      );
    },
  });
}
