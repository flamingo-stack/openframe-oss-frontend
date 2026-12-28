'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { useClearPrimaryUser } from '@/app/(app)/devices/hooks/use-clear-primary-user';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { type DeviceOwner, useDeviceOwner } from './use-device-owner';
import { useRefreshProfile } from './use-refresh-profile';

export const REMOVE_DEVICE_LABEL = 'Remove Device';

const NOT_REMOVED = 'Device not removed';

/**
 * Takes a device from the person (Figma IAM, 6.2), at once. `clearMachinePrimaryUser` clears whoever the device's
 * primary user is, so it is asked whose the device is just before: one that went to someone else meanwhile stays
 * theirs, and the page is read again to show it.
 */
export function useRemoveDevice(person: { id: string }): {
  remove: (device: { machineId: string; name: string }) => void;
  /** The device being removed. */
  removing: string | null;
} {
  const { toast } = useToast();
  const readOwner = useDeviceOwner();
  const refreshProfile = useRefreshProfile();
  const { clear } = useClearPrimaryUser();
  const [removing, setRemoving] = useState<string | null>(null);

  const remove = ({ machineId, name }: { machineId: string; name: string }) => {
    const fail = (description: string) => {
      setRemoving(null);
      toast({ title: NOT_REMOVED, description, variant: 'destructive' });
    };
    const succeed = () => {
      setRemoving(null);
      toast({ title: 'Device removed', description: `${name} has no primary user now.`, variant: 'success' });
    };
    const refresh = () => {
      refreshProfile(person.id);
      markListChanged('directoryUsers');
    };
    const onOwner = (owner: DeviceOwner) => {
      if (!owner.gone && owner.person?.id === person.id) {
        clear({ machineId, personId: person.id, onCleared: succeed, onFailed: fail });
        return;
      }
      refresh();
      if (owner.gone) fail('This device no longer exists.');
      else if (owner.person) fail(`${name} already belongs to ${owner.person.name}.`);
      else succeed();
    };

    setRemoving(machineId);
    readOwner(machineId).then(onOwner, error => fail(getRelayErrorMessage(error, 'Try again in a moment.')));
  };

  return { remove, removing };
}
