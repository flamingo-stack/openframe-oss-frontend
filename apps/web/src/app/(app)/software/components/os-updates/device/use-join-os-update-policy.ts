'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useJoinOsUpdatePolicyMutation as JoinMutationType } from '@/__generated__/useJoinOsUpdatePolicyMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { type StoredOsPolicy, storedPolicyInput } from '../policy/os-policy-stored-fields';

const joinMutation = graphql`
  mutation useJoinOsUpdatePolicyMutation($id: ID!, $input: OsUpdatePolicyInput!) {
    updateOsUpdatePolicy(id: $id, input: $input) {
      id
      machineIds
      deviceCount
    }
  }
`;

/**
 * Turn On on a device with no policy: the policy is restated whole with the device added to its devices (the API has
 * no call that adds one device).
 */
export function useJoinOsUpdatePolicy(machineId: string, deviceName: string, onDone: () => void) {
  const { toast } = useToast();
  const [commit, joining] = useMutation<JoinMutationType>(joinMutation);
  const join = (policy: StoredOsPolicy) => {
    commit({
      variables: { id: policy.id, input: storedPolicyInput(policy, [...policy.machineIds, machineId]) },
      updater: store => store.invalidateStore(),
      onCompleted: () => {
        toast({
          title: 'Auto-update is on',
          description: `${deviceName} is in the ${policy.name} policy.`,
          variant: 'success',
        });
        onDone();
      },
      onError: error => {
        toast({
          title: "Couldn't turn on auto-update",
          description: getRelayErrorMessage(error, 'Failed to add the device to the policy'),
          variant: 'destructive',
        });
      },
    });
  };
  return { join, joining };
}
