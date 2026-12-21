'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { fetchQuery, graphql, useMutation, useRelayEnvironment } from 'react-relay';
import type { useJoinOsUpdatePolicyMutation as JoinMutationType } from '@/__generated__/useJoinOsUpdatePolicyMutation.graphql';
import type { useJoinOsUpdatePolicyQuery as JoinQueryType } from '@/__generated__/useJoinOsUpdatePolicyQuery.graphql';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { readStoredPolicy, type StoredOsPolicy, storedPolicyInput } from '../policy/os-policy-stored-fields';

/** The policy as the server holds it now, read right before it is restated. */
const joinQuery = graphql`
  query useJoinOsUpdatePolicyQuery($id: ID!) {
    osUpdatePolicy(id: $id) {
      ...osPolicyStoredFields_policy
    }
  }
`;

const joinMutation = graphql`
  mutation useJoinOsUpdatePolicyMutation($id: ID!, $input: OsUpdatePolicyInput!) {
    updateOsUpdatePolicy(id: $id, input: $input) {
      id
      machineIds
      deviceCount
    }
  }
`;

const JOIN_FAILED = "Couldn't turn on auto-update";

/**
 * Turn On on a device with no policy: the policy is restated whole with the device added to its devices (the API has
 * no call that adds one device). It is read from the server first, not from the page's copy, so a device another admin
 * added in the meantime stays in it.
 */
export function useJoinOsUpdatePolicy(machineId: string, deviceName: string, onDone: () => void) {
  const { toast } = useToast();
  const environment = useRelayEnvironment();
  const incidentsGrouped = useFeatureFlag(INCIDENT_GROUPS_FLAG);
  const [commit, committing] = useMutation<JoinMutationType>(joinMutation);
  const [reading, setReading] = useState(false);

  const fail = (error: unknown, fallback: string) => {
    setReading(false);
    toast({ title: JOIN_FAILED, description: getRelayErrorMessage(error, fallback), variant: 'destructive' });
  };

  const write = (policy: StoredOsPolicy) => {
    const machineIds = policy.machineIds.includes(machineId) ? policy.machineIds : [...policy.machineIds, machineId];
    commit({
      variables: { id: policy.id, input: storedPolicyInput(policy, machineIds, incidentsGrouped) },
      updater: store => store.invalidateStore(),
      onCompleted: () => {
        toast({
          title: 'Auto-update is on',
          description: `${deviceName} is in the ${policy.name} policy.`,
          variant: 'success',
        });
        onDone();
      },
      onError: error => fail(error, 'Failed to add the device to the policy'),
    });
  };

  const join = (policy: StoredOsPolicy) => {
    setReading(true);
    fetchQuery<JoinQueryType>(environment, joinQuery, { id: policy.id }, { fetchPolicy: 'network-only' }).subscribe({
      next: data => {
        setReading(false);
        if (!data.osUpdatePolicy) {
          fail(null, `The ${policy.name} policy no longer exists`);
          return;
        }
        write(readStoredPolicy(data.osUpdatePolicy));
      },
      error: (error: unknown) => fail(error, 'Failed to read the policy'),
    });
  };

  return { join, joining: reading || committing };
}
