'use client';

import { useRef, useState } from 'react';
import { MdmDialog, MdmDialogText } from './mdm-dialog';
import { type RecoveryKey, RecoveryKeyDialog, useRevealRecoveryKey } from './recovery-key-dialog';

/**
 * How to unlock (Figma 6158:251467): no command reaches a locked PC, so unlocking is reading its recovery key to the
 * person at it. Show Recovery Key asks for the key and puts the key's dialog in this one's place.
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

  /** Which ask an answer belongs to: one that lands after the dialog closed is dropped. */
  const ask = useRef(0);

  const showKey = () => {
    const current = ++ask.current;
    reveal(machineId, key => {
      if (ask.current === current) setRecoveryKey(key);
    });
  };

  // The dialog forgets the key when it closes: the next open asks again, and is recorded again.
  const close = () => {
    ask.current += 1;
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
