'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { graphql } from 'react-relay';
import type { useProfileDeliveryDevicesQuery } from '@/__generated__/useProfileDeliveryDevicesQuery.graphql';
import type { useProfileDeliveryIncidentsQuery } from '@/__generated__/useProfileDeliveryIncidentsQuery.graphql';
import type { useProfileDeliveryMachineQuery } from '@/__generated__/useProfileDeliveryMachineQuery.graphql';
import type { useProfileDeliveryRetryMutation } from '@/__generated__/useProfileDeliveryRetryMutation.graphql';
import { InsightStatus, MdmProfileStatus } from '@/generated/schema-enums';
import type { Instant } from '@/lib/graphql-scalars';
import { commitMutationPromise } from '@/lib/relay/commit-mutation';
import { devicesPageStatuses, profileKeys } from './profile-contract';
import { profileStatusPoll, readProfileQuery } from './read-profile-query';

export const PROFILE_DEVICES_PAGE_SIZE = 20;

const profileDevicesQuery = graphql`
  query useProfileDeliveryDevicesQuery($profileId: ID!, $statuses: [MdmProfileStatus!], $first: Int!, $after: String) {
    mdmProfileDevices(profileId: $profileId, statuses: $statuses, first: $first, after: $after) {
      edges {
        node {
          machine {
            machineId
            nickname
            hostname
            displayName
            organization {
              organizationId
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
      const { machineId, nickname, hostname, displayName, organization } = machine;
      return {
        node: {
          machine: {
            machineId,
            nickname,
            hostname,
            displayName,
            organization: organization ? { id: organization.organizationId, name: organization.name } : null,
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

export function useProfileDevices(
  profileId: string,
  statuses: MdmProfileStatus[],
  after: string | null,
  refetchInterval: false | (() => number | false),
) {
  return useQuery({
    queryKey: profileKeys.devicesPage(profileId, statuses, after),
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
    refetchInterval,
  });
}

/** Every status an incident can be in: a resolved or archived one still tells the row what became of it. */
const ALL_INCIDENT_STATUSES = Object.values(InsightStatus);
const INCIDENTS_PER_READ = 100;

const profileIncidentsQuery = graphql`
  query useProfileDeliveryIncidentsQuery($machineIds: [String!]!, $statuses: [InsightStatus!]!, $first: Int!) {
    insights(filter: { machineIds: $machineIds, kinds: [PROFILE_FAILED], statuses: $statuses }, first: $first) {
      edges {
        node {
          id
          insightId
          status
          detectedAt
        }
      }
    }
  }
`;

export type ProfileIncident = { status: string; detectedAt: Instant };

/**
 * The status and age of the Profile failed incidents of these devices, by incident id: a result row names its incident
 * by id only. The row is keyed by both of an incident's ids, as a result row may carry either.
 */
export function useProfileIncidents(machineIds: readonly string[]) {
  const ids = [...new Set(machineIds)].sort();
  return useQuery({
    queryKey: profileKeys.incidents(ids),
    queryFn: async () => {
      const { insights } = await readProfileQuery<useProfileDeliveryIncidentsQuery>(profileIncidentsQuery, {
        machineIds: ids,
        statuses: ALL_INCIDENT_STATUSES,
        first: INCIDENTS_PER_READ,
      });
      return new Map(
        insights.edges.flatMap(({ node }): [string, ProfileIncident][] => {
          const incident = { status: node.status, detectedAt: node.detectedAt };
          return [
            [node.id, incident],
            [node.insightId, incident],
          ];
        }),
      );
    },
    enabled: ids.length > 0,
  });
}

const machineProfilesQuery = graphql`
  query useProfileDeliveryMachineQuery($machineId: String!) {
    device(machineId: $machineId) {
      mdm {
        state
        status
        notSupportedReason
        otherMdmName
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
  const { state, status: mdmStatus, notSupportedReason, otherMdmName, enrolledAt, lastCheckInAt, profiles } = mdm;
  return {
    state,
    status: mdmStatus,
    notSupportedReason,
    otherMdmName,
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
    queryKey: profileKeys.machine(machineId),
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
      if (profile.profileId !== profileId || profile.status !== MdmProfileStatus.FAILED) return profile;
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
      const deviceResults = profileKeys.devices(profileId);
      const machineResults = profileKeys.machine(machineId);
      await Promise.all([
        client.cancelQueries({ queryKey: deviceResults }),
        client.cancelQueries({ queryKey: machineResults }),
      ]);
      for (const [key, data] of client.getQueriesData<ProfileDevices>({ queryKey: deviceResults })) {
        if (!data) continue;
        const statuses = devicesPageStatuses(key);
        const keepInFilter = !statuses.length || statuses.includes(status);
        client.setQueryData<ProfileDevices>(key, {
          ...data,
          edges: data.edges.flatMap(edge => {
            if (edge.node.machine.machineId !== machineId || edge.node.status !== MdmProfileStatus.FAILED)
              return [edge];
            return keepInFilter ? [{ ...edge, node: { ...edge.node, status, detail: null, updatedAt } }] : [];
          }),
        });
      }
      client.setQueryData<MachineProfiles>(machineResults, data =>
        updateMachineProfilesAfterRetry(data, profileId, { status, updatedAt }),
      );
      // The list's per-profile counts moved with the retry.
      void client.invalidateQueries({ queryKey: profileKeys.list });
    },
  });
}
