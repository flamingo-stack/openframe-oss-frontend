'use client';

import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core';
import { EraserIcon, LockIcon, UnlockIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useEffect, useEffectEvent } from 'react';
import { graphql } from 'react-relay';
import type { useDeviceMdmMenuQuery as UseDeviceMdmMenuQueryType } from '@/__generated__/useDeviceMdmMenuQuery.graphql';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { MdmDeviceAction } from '@/generated/schema-enums';
import { sessionPollsAllowed } from '@/lib/session-poll';
import type { Device } from '../../types/device.types';
import { isWindowsDevice } from '../../utils/device-action-utils';
import { readDeviceMdmMenu } from '../utils/device-mdm-menu-fields';
import {
  mdmCommandsBlockedReason,
  type MdmMenuItem,
  mdmMenuItems,
  type MdmMenuSource,
} from '../utils/mdm-presentation';
import { useLastKnown } from './use-last-known';
import { useMdmDialogs } from './use-mdm-dialogs';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

/** How often an open page reads the device's MDM state again: as often as it reads the device (`useDeviceDetails`). */
export const MDM_STATE_POLL_MS = 10_000;

// The banner's fields come along, as in the Lock and Wipe answers: the MDM and Security tabs read the same record, and a
// new status never stands there over an old lock or wipe, or beside the check-in before it.
const useDeviceMdmMenuQuery = graphql`
  query useDeviceMdmMenuQuery($machineId: String!, $list: Boolean!) {
    device(machineId: $machineId) @include(if: $list) {
      machineId
      ...deviceMdmMenuFields_machine
      ...mdmTabBannerFields_machine
    }
  }
`;

const ICON = {
  [MdmDeviceAction.LOCK]: LockIcon,
  [MdmDeviceAction.UNLOCK]: UnlockIcon,
  [MdmDeviceAction.WIPE]: EraserIcon,
} satisfies Record<MdmMenuItem['action'], unknown>;

export interface DeviceMdmMenu {
  /** Lock Device (or How to Unlock) and Wipe Device; empty when the device has neither. */
  items: ActionsMenuItem[];
  /** Why the agent's commands are greyed (a locked or wiped PC), or null. */
  commandsBlockedReason: string | null;
  dialogs: ReactNode;
}

/**
 * One Windows device's MDM state while Windows MDM is on (`windows-mdm`), read apart from the device. `source` is null
 * until the answer lands, and stays through a later one without the state (`useLastKnown`); `isLoading` starts with the
 * wait for the flags. `unread`: it was asked for and none came yet, because the request failed or `mdm` is null.
 * `refetch` asks again; null while the state is not read at all.
 */
export function useDeviceMdmSource(
  device: Device | null | undefined,
  fetchPolicy?: 'store-or-network' | 'store-and-network' | 'network-only',
): { source: MdmMenuSource | null; isLoading: boolean; unread: boolean; refetch: (() => Promise<void>) | null } {
  const gate = useWindowsMdmGate();
  const machineId = device?.machineId ?? '';
  const isWindowsPc = !!device && isWindowsDevice(device) && machineId !== '';
  const enabled = gate === 'on' && isWindowsPc;
  const {
    data,
    isLoading: isReading,
    refetch,
  } = useNonSuspendingQuery<UseDeviceMdmMenuQueryType>(
    useDeviceMdmMenuQuery,
    { machineId, list: true },
    enabled,
    fetchPolicy,
  );

  // The query keeps showing its last answer until the next one lands (and after a failed one): the page moving to
  // another device must not draw the previous device's lock on it.
  const answer = enabled && data.device?.machineId === machineId ? data.device : null;
  const known = useLastKnown(machineId, answer && readDeviceMdmMenu(answer) ? answer : null);
  const source = enabled && known ? readDeviceMdmMenu(known) : null;
  const isLoading = isReading || (gate === 'loading' && isWindowsPc);
  return { source, isLoading, unread: enabled && !isLoading && !source, refetch: enabled ? refetch : null };
}

/**
 * The MDM state for a page that stays open on the device. It moves without the page: a lock, an unlock or a wipe is in
 * force once the PC checks in, and anyone can send one. So every mount asks, with the stored answer drawn meanwhile,
 * and it is read again every `MDM_STATE_POLL_MS`, whatever the status. Only in a visible tab, a healthy session and an
 * open subscription.
 */
export function useLiveDeviceMdmSource(device: Device | null | undefined): MdmMenuSource | null {
  const { source, refetch } = useDeviceMdmSource(device, 'store-and-network');
  const subscriptionOpen = useSubscriptionOpen();
  const polls = subscriptionOpen && refetch !== null;

  const readAgain = useEffectEvent(() => {
    if (document.visibilityState !== 'visible' || !sessionPollsAllowed()) return;
    // A failed read leaves the page as it is; the next one asks again.
    refetch?.().catch(() => undefined);
  });
  useEffect(() => {
    if (!polls) return undefined;
    const timer = setInterval(() => readAgain(), MDM_STATE_POLL_MS);
    return () => clearInterval(timer);
  }, [polls]);

  return source;
}

/**
 * The device menu's MDM group and its dialogs, for a Windows device while Windows MDM is on. The menu never waits for
 * the device's MDM state: until the answer lands the group is empty. `source` is that state, for the rest of the page
 * (its header and tabs).
 */
export function useDeviceMdmMenu(
  device: Device | null | undefined,
  options: { iconSize: string },
): DeviceMdmMenu & { source: MdmMenuSource | null } {
  const source = useLiveDeviceMdmSource(device);
  return { ...useMdmMenu(device, source, options), source };
}

/**
 * The MDM group and its dialogs from a device's MDM state read elsewhere: the device page's own query
 * (`useDeviceMdmMenu`), or a device table's read of its rows (`useRowMdmSource`). Empty while `source` is null.
 */
export function useMdmMenu(
  device: Device | null | undefined,
  source: MdmMenuSource | null,
  { iconSize }: { iconSize: string },
): DeviceMdmMenu {
  const { open, dialogs, name } = useMdmDialogs(device);
  if (!device || !source) return { items: [], commandsBlockedReason: null, dialogs: null };

  const items = mdmMenuItems(source, name).map((item): ActionsMenuItem => {
    const Icon = ICON[item.action];
    // An enabled Wipe draws its eraser red, as Delete draws its bin; a greyed item takes the row's disabled tone.
    const tone = item.action === MdmDeviceAction.WIPE ? 'text-ods-error' : 'text-ods-text-secondary';
    return {
      id: `mdm-${item.action.toLowerCase()}`,
      label: item.label,
      description: item.description,
      disabled: item.disabled,
      icon: <Icon className={cn(iconSize, !item.disabled && tone)} />,
      onClick: () => open(item.action),
    };
  });

  return { items, commandsBlockedReason: mdmCommandsBlockedReason(source.status), dialogs };
}
