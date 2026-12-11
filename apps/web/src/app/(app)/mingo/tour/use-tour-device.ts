'use client';

import { useEffect, useState } from 'react';
import { useRelayEnvironment } from 'react-relay';
import { fetchFirstDevice } from '@/app/(app)/setup/hooks/use-first-device-enrollment';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { sessionPollsAllowed } from '@/lib/session-poll';
import type { TourDevice } from './tour-steps';

/** How often an open step with device chips asks again for a device still enrolling (the wizard's pace). */
export const TOUR_DEVICE_POLL_MS = 5_000;

/**
 * The first device as the tour's chips need it: `loading` until the first answer, `none` while the workspace has
 * no device to name (or the read failed), `ready` once it resolves to its record link.
 */
export type TourDeviceState = { status: 'loading' } | { status: 'none' } | { status: 'ready'; device: TourDevice };

function stateOf(device: { mentionId: string | null; name: string } | null): TourDeviceState {
  return device?.mentionId
    ? { status: 'ready', device: { mentionId: device.mentionId, name: device.name } }
    : { status: 'none' };
}

/**
 * The workspace's first device, for the Getting Started chips whose prompt names it (`needsDevice`): they wait for
 * it, so Mingo is never asked about a device it is not told by name.
 *
 * Read imperatively (`fetchFirstDevice`), never by suspending: the block sits in the composer on every page. Read
 * once the subscription answers open (`useSubscriptionOpen`: nothing automatic goes out before that or while the
 * workspace is locked); while `active` (a step with device chips is open) and not resolved, read again every
 * `TOUR_DEVICE_POLL_MS` and when the tab comes back to the front, only in a visible tab and a healthy session
 * (`sessionPollsAllowed`). Once it resolves it is not read again: the tour's first device does not go away.
 */
export function useTourDevice(active: boolean): TourDeviceState {
  const environment = useRelayEnvironment();
  const subscriptionOpen = useSubscriptionOpen();
  const [state, setState] = useState<TourDeviceState>({ status: 'loading' });
  const resolved = state.status === 'ready';

  useEffect(() => {
    if (!subscriptionOpen) return undefined;
    let live = true;
    fetchFirstDevice(environment).then(
      // A poll that answered first is not taken back.
      device => {
        if (live) setState(prev => (prev.status === 'ready' ? prev : stateOf(device)));
      },
      () => {
        if (live) setState(prev => (prev.status === 'ready' ? prev : { status: 'none' }));
      },
    );
    return () => {
      live = false;
    };
  }, [environment, subscriptionOpen]);

  useEffect(() => {
    if (!active || resolved || !subscriptionOpen) return undefined;
    let live = true;
    const read = () => {
      if (document.visibilityState !== 'visible' || !sessionPollsAllowed()) return;
      fetchFirstDevice(environment, 'network-only').then(
        device => {
          const next = stateOf(device);
          if (live && next.status === 'ready') setState(next);
        },
        // A failed read leaves the chips as they are; the next one asks again.
        () => undefined,
      );
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') read();
    };
    const timer = setInterval(read, TOUR_DEVICE_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', read);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', read);
    };
  }, [active, resolved, subscriptionOpen, environment]);

  return state;
}
