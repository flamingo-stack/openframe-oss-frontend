'use client';

import { type ReactNode, useState } from 'react';
import { type RecoveryKey, RecoveryKeyDialog, useRevealRecoveryKey } from '../components/recovery-key-dialog';

/**
 * The recovery key dialog of one device, for the Security tab's Show and the device menu: `show` asks for the key, and
 * the dialog opens with it. Every call is an audit record, so nothing asks before a click, and a caller greys its
 * control while `isRevealing`. `onRevealed` runs once the key is on screen.
 */
export function useRecoveryKeyDialog(
  machineId: string,
  onRevealed?: () => void,
): { show: () => void; isRevealing: boolean; dialog: ReactNode } {
  const { reveal, isRevealing } = useRevealRecoveryKey();
  const [shownKey, setShownKey] = useState<{ machineId: string; key: RecoveryKey } | null>(null);

  // A key belongs to the device it was asked for: the page moving to another device drops it, and a late answer for
  // the previous one is never shown on this one.
  if (shownKey && shownKey.machineId !== machineId) setShownKey(null);
  const recoveryKey = shownKey?.machineId === machineId ? shownKey.key : null;

  return {
    show: () =>
      reveal(machineId, key => {
        setShownKey({ machineId, key });
        onRevealed?.();
      }),
    isRevealing,
    dialog: (
      <RecoveryKeyDialog open={recoveryKey !== null} onClose={() => setShownKey(null)} recoveryKey={recoveryKey} />
    ),
  };
}
