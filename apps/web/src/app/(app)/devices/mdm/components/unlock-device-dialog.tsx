'use client';

import { useState } from 'react';
import { MdmDialog } from './mdm-dialog';
import { MdmDialogText } from './mdm-dialog-text';
import { type RecoveryKey, RecoveryKeyDialog, useRevealRecoveryKey } from './recovery-key-dialog';

/**
 * How to unlock (Figma 6158:251467): no command reaches a locked PC, so unlocking is reading its recovery key to the
 * person at it. Show Recovery Key asks for the key and puts the key's dialog in this one's place. While the key is on
 * its way the dialog can't be closed: the audit log records the key as viewed once it is sent, so it is always shown.
 */
export function UnlockDeviceDialog({
  open,
  onClose,
  machineId,
  name,
}: {
  open: boolean;
  onClose: () => void;
  machineId: string;
  name: string;
}) {
  const { reveal, isRevealing } = useRevealRecoveryKey();
  const [recoveryKey, setRecoveryKey] = useState<RecoveryKey | null>(null);

  const showKey = () => reveal(machineId, setRecoveryKey);

  // The dialog forgets the key when it closes: the next open asks again, and is recorded again.
  const close = () => {
    setRecoveryKey(null);
    onClose();
  };

  return (
    <>
      <MdmDialog
        open={open && recoveryKey === null}
        onClose={close}
        title={`How to unlock ${name}`}
        primary={{
          label: 'Show Recovery Key',
          variant: 'accent',
          onClick: showKey,
        }}
        pending={isRevealing}
      >
        <MdmDialogText>
          Commands can&apos;t reach a locked device. To unlock it, read the recovery key to the person at {name}: they
          type it on the blue BitLocker screen and Windows starts.
        </MdmDialogText>
        <MdmDialogText>
          When the device checks in again, its MDM status goes back to Enrolled and OpenFrame replaces the key. Viewing
          the key is recorded in the Audit log.
        </MdmDialogText>
      </MdmDialog>
      <RecoveryKeyDialog open={open} onClose={close} recoveryKey={recoveryKey} />
    </>
  );
}
