'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Fragment, type ReactNode, useState } from 'react';
import { MdmDeviceAction } from '@/generated/schema-enums';
import type { Device } from '../../types/device.types';
import { LockDeviceDialog } from '../components/lock-device-dialog';
import { UnlockDeviceDialog } from '../components/unlock-device-dialog';
import { WipeDeviceDialog } from '../components/wipe-device-dialog';
import type { MdmMenuItem } from '../utils/mdm-presentation';

export type MdmDialogKind = MdmMenuItem['action'];

/**
 * A device's Lock, How to Unlock and Wipe dialogs, the call that opens one, and the name they call the device by: for
 * the device menu and the MDM tab's banner. Nothing is drawn without a device.
 */
export function useMdmDialogs(device: Device | null | undefined): {
  open: (kind: MdmDialogKind) => void;
  dialogs: ReactNode;
  name: string;
} {
  const [openDialog, setOpenDialog] = useState<{ kind: MdmDialogKind; machineId: string } | null>(null);

  const machineId = device?.machineId ?? '';
  // A dialog belongs to the device it was opened on: the page moving to another one (back/forward with it open) drops
  // it, or it would come back by itself on that device once its answer lands.
  if (openDialog && openDialog.machineId !== machineId) setOpenDialog(null);
  const name = (device && getDeviceName(device)) || 'this device';
  /** Closes `kind` on this device only: a Lock answer landing after its dialog was dismissed must not close a dialog of another kind, or on another device, opened since. */
  const closeOf = (kind: MdmDialogKind) => () =>
    setOpenDialog(open => (open?.kind === kind && open.machineId === machineId ? null : open));

  return {
    open: kind => setOpenDialog({ kind, machineId }),
    // Keyed by device: a dialog's own state (a revealed recovery key, a typed name, a send in flight) never carries
    // over to the next device the page moves to.
    dialogs: device ? (
      <Fragment key={machineId}>
        <LockDeviceDialog
          open={openDialog?.kind === MdmDeviceAction.LOCK}
          onClose={closeOf(MdmDeviceAction.LOCK)}
          device={device}
          name={name}
        />
        <UnlockDeviceDialog
          open={openDialog?.kind === MdmDeviceAction.UNLOCK}
          onClose={closeOf(MdmDeviceAction.UNLOCK)}
          machineId={machineId}
          name={name}
        />
        <WipeDeviceDialog
          open={openDialog?.kind === MdmDeviceAction.WIPE}
          onClose={closeOf(MdmDeviceAction.WIPE)}
          machineId={machineId}
          name={name}
        />
      </Fragment>
    ) : null,
    name,
  };
}
