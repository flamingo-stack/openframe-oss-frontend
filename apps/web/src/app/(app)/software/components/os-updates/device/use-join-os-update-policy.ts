'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useJoinOsUpdatePolicyMutation as JoinMutationType } from '@/__generated__/useJoinOsUpdatePolicyMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

const joinMutation = graphql`
  mutation useJoinOsUpdatePolicyMutation($id: ID!, $machineIds: [String!]!) {
    addDevicesToOsUpdatePolicy(id: $id, machineIds: $machineIds) {
      id
      machineIds
      deviceCount
    }
  }
`;

/** Turn On on a device with no policy: adds the device to the policy, whose settings and other devices stay as they are. */
export function useJoinOsUpdatePolicy(machineId: string, deviceName: string, onDone: () => void) {
  const { toast } = useToast();
  const [commit, joining] = useMutation<JoinMutationType>(joinMutation);

  const join = (policy: { readonly id: string; readonly name: string }) => {
    commit({
      variables: { id: policy.id, machineIds: [machineId] },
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
