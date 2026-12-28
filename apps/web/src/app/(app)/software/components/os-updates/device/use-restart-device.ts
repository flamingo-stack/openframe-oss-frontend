'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useRestartDeviceMutation as RestartMutationType } from '@/__generated__/useRestartDeviceMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

const restartMutation = graphql`
  mutation useRestartDeviceMutation($machineId: String!) {
    restartDevice(machineId: $machineId)
  }
`;

/** Restart Now: the device restarts Windows at once (online devices only: the backend never keeps it for later). */
export function useRestartDevice(machineId: string, deviceName: string, onDone: () => void) {
  const { toast } = useToast();
  const [commit, restarting] = useMutation<RestartMutationType>(restartMutation);
  const restart = () => {
    commit({
      variables: { machineId },
      onCompleted: () => {
        toast({ title: 'Restart sent', description: `${deviceName} restarts now.`, variant: 'success' });
        onDone();
      },
      onError: error => {
        toast({
          title: "Couldn't restart the device",
          description: getRelayErrorMessage(error, 'Failed to restart the device'),
          variant: 'destructive',
        });
      },
    });
  };
  return { restart, restarting };
}
