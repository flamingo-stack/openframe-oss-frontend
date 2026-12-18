'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { graphql, useMutation } from 'react-relay';
import type { lockDeviceDialogMutation as LockDeviceDialogMutationType } from '@/__generated__/lockDeviceDialogMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import type { Device } from '../../types/device.types';
import { isDeviceOnline } from '../../utils/device-action-utils';
import { MdmDialog } from './mdm-dialog';
import { MdmDialogText } from './mdm-dialog-text';

const lockDeviceDialogMutation = graphql`
  mutation lockDeviceDialogMutation($input: LockWindowsDeviceInput!) {
    lockWindowsDevice(input: $input) {
      ...deviceMdmMenuFields_machine
      ...mdmTabBannerFields_machine
    }
  }
`;

/** Lock Device (Figma 6158:251382): BitLocker locks the drive and the PC restarts on the recovery screen. */
export function LockDeviceDialog({
  open,
  onClose,
  device,
  name,
}: {
  open: boolean;
  onClose: () => void;
  device: Pick<Device, 'machineId' | 'connectivity' | 'lastSeen'>;
  name: string;
}) {
  const { toast } = useToast();
  const [commit, isLocking] = useMutation<LockDeviceDialogMutationType>(lockDeviceDialogMutation);

  const lock = () =>
    commit({
      variables: { input: { machineId: device.machineId } },
      onCompleted: () => {
        toast({
          title: 'Lock sent',
          description: `${name} locks when it's online. Its MDM status changes to Locked then.`,
          variant: 'success',
        });
        onClose();
      },
      onError: error => {
        toast({
          title: "Couldn't lock the device",
          description: getRelayErrorMessage(error, 'The lock was not sent.'),
          variant: 'destructive',
        });
      },
    });

  const offline = !isDeviceOnline(device.connectivity);
  const lastSeen = device.lastSeen ? ` · last seen ${formatRelativeTime(device.lastSeen)}` : '';

  return (
    <MdmDialog
      open={open}
      onClose={onClose}
      title={`Lock ${name}?`}
      primary={{ label: 'Lock Device', variant: 'accent', onClick: lock }}
      pending={isLocking}
    >
      <MdmDialogText>
        OpenFrame locks the drive of {name} with BitLocker and restarts the device. It starts again only with the
        BitLocker recovery key. Open apps close without asking; unsaved work is lost. Nothing is erased. While the
        device is locked, commands can&apos;t reach it, Wipe included.
      </MdmDialogText>
      {offline && <MdmDialogText>Offline{lastSeen}. The lock runs the next time the device is online.</MdmDialogText>}
    </MdmDialog>
  );
}
