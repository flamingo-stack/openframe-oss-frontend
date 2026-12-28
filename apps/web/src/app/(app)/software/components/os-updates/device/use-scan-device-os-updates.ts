'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useScanDeviceOsUpdatesMutation as ScanMutationType } from '@/__generated__/useScanDeviceOsUpdatesMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

const scanMutation = graphql`
  mutation useScanDeviceOsUpdatesMutation($machineId: String!) {
    scanDeviceOsUpdates(machineId: $machineId)
  }
`;

/** Scan Now: the device checks Windows Update at once; its Last scan moves once it reports. */
export function useScanDeviceOsUpdates(machineId: string, deviceName: string) {
  const { toast } = useToast();
  const [commit, scanning] = useMutation<ScanMutationType>(scanMutation);
  const scan = () => {
    commit({
      variables: { machineId },
      onCompleted: () => {
        toast({
          title: 'Scan requested',
          description: `${deviceName} checks Windows Update now. Last scan changes once it reports.`,
          variant: 'success',
        });
      },
      onError: error => {
        toast({
          title: "Couldn't start the scan",
          description: getRelayErrorMessage(error, 'Failed to start the scan'),
          variant: 'destructive',
        });
      },
    });
  };
  return { scan, scanning };
}
