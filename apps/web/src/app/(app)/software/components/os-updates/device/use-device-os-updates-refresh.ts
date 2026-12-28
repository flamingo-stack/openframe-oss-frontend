'use client';

import { useEffect } from 'react';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { OsRebootPending, OsUpdateOnDeviceStatus } from '@/generated/schema-enums';
import { sessionPollsAllowed } from '@/lib/session-poll';

/** How often the tab reads the device again while something is under way on it. */
export const DEVICE_OS_POLL_MS = 15_000;

/** How long after a command from this tab (Install Now, Restart Now) it keeps reading, whatever the statuses say. */
export const AFTER_COMMAND_MS = 10 * 60_000;

/** When the tab reads itself again: the device's own state, and the last command sent from it. */
export interface DeviceOsRefresh {
  /** Counts the changes made from the tab: a query's `fetchKey`, so each one reads again at once. */
  revision: number;
  /** Something on the device is under way (`deviceOsUnderWay`). */
  underWay: boolean;
  commandSentAt: number | null;
}

export const NO_REFRESH: DeviceOsRefresh = { revision: 0, underWay: false, commandSentAt: null };

interface DeviceOsActivity {
  statuses: readonly string[];
  rebootPending: string | null | undefined;
}

/**
 * Something on the device is under way: an install it wrote down and has not finished, or an update that waits for a
 * restart while the device's own "restart pending" has not caught up (the two come in different reports).
 */
export function deviceOsUnderWay({ statuses, rebootPending }: DeviceOsActivity): boolean {
  return statuses.some(
    status =>
      status === OsUpdateOnDeviceStatus.INSTALLING ||
      (status === OsUpdateOnDeviceStatus.RESTART_PENDING && rebootPending !== OsRebootPending.YES),
  );
}

/**
 * The device's OS updates are read again every `DEVICE_OS_POLL_MS` while something is under way on it, and for
 * `AFTER_COMMAND_MS` after a command sent from the tab (the device may not have written it down yet), so Windows
 * Update's "Restart pending" and the statuses follow the device without a reload. Each query of the tab hands its own
 * `refetch` (`useRefetchPage`): the answer lands in the store and what reads it updates. Only in a visible tab, a healthy session and an open subscription.
 */
export function useDeviceOsUpdatesRefresh(
  refetch: () => Promise<unknown>,
  { underWay, commandSentAt }: Pick<DeviceOsRefresh, 'underWay' | 'commandSentAt'>,
): void {
  const subscriptionOpen = useSubscriptionOpen();

  useEffect(() => {
    if (!subscriptionOpen || (!underWay && commandSentAt === null)) return undefined;
    const timer = setInterval(() => {
      if (!underWay && commandSentAt !== null && Date.now() - commandSentAt > AFTER_COMMAND_MS) {
        clearInterval(timer);
        return;
      }
      if (document.visibilityState !== 'visible' || !sessionPollsAllowed()) return;
      // A failed read leaves the tab as it is; the next one asks again.
      refetch().catch(() => undefined);
    }, DEVICE_OS_POLL_MS);
    return () => clearInterval(timer);
  }, [subscriptionOpen, underWay, commandSentAt, refetch]);
}
