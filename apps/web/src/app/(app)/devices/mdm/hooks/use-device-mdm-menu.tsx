/* oxlint-disable relay/must-colocate-fragment-spreads -- It spreads a step of a row shape that a mapper in another
 * module reads (`readInlineData`), or a fragment the page reads. Nothing in this module renders it. */
'use client';

import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core';
import { EraserIcon, KeyIcon, LockIcon, UnlockIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useEffect, useEffectEvent, useRef } from 'react';
import { graphql } from 'react-relay';
import type { useDeviceMdmMenuQuery as UseDeviceMdmMenuQueryType } from '@/__generated__/useDeviceMdmMenuQuery.graphql';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { usePermissionGate, usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { MdmDeviceAction, MdmStatus } from '@/generated/schema-enums';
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
import { useRecoveryKeyDialog } from './use-recovery-key-dialog';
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
  [MdmDeviceAction.VIEW_RECOVERY_KEY]: KeyIcon,
  [MdmDeviceAction.WIPE]: EraserIcon,
} satisfies Record<MdmMenuItem['action'], unknown>;

export interface DeviceMdmMenu {
  /** Lock Device (or How to Unlock), View Recovery Key and Wipe Device; empty when the device has none of them. */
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
 * open subscription, and only with View on Devices (RBAC): a ticket's page reads it too.
 */
export function useLiveDeviceMdmSource(device: Device | null | undefined): MdmMenuSource | null {
  const mayView = usePermissionGate('DEVICES_VIEW') === 'allowed';
  const { source, refetch } = useDeviceMdmSource(mayView ? device : null, 'store-and-network');
  const subscriptionOpen = useSubscriptionOpen();
  const polls = subscriptionOpen && refetch !== null;

  const readAgain = useEffectEvent(() => {
    if (!polls || document.visibilityState !== 'visible' || !sessionPollsAllowed()) return;
    // A failed read leaves the page as it is; the next one asks again.
    refetch?.().catch(() => undefined);
  });
  useEffect(() => {
    if (!polls) return undefined;
    const timer = setInterval(() => readAgain(), MDM_STATE_POLL_MS);
    return () => clearInterval(timer);
  }, [polls]);

  // The page's reads, its tabs' and the Lock and Wipe answers write one record, and the last to land wins: a read
  // answered before a Lock and landing after it puts the old status back. So a status that goes back to the one before
  // it is read again at once. Not a pending one: a Lock or Wipe sent again after a failed one answers with it, and right
  // after that write the database copy `device` is read from can still be behind.
  const status = source?.status;
  const seen = useRef<{ before?: MdmMenuSource['status']; now?: MdmMenuSource['status'] }>({});
  useEffect(() => {
    const { before, now } = seen.current;
    if (status === now) return;
    seen.current = status ? { before: now, now: status } : {};
    if (status === MdmStatus.LOCK_PENDING || status === MdmStatus.WIPE_PENDING) return;
    if (status && status === before) readAgain();
  }, [status]);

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
 * Every item needs Manage on Devices (RBAC): Lock and Wipe, and How to Unlock and View Recovery Key, which reveal the
 * recovery key.
 */
export function useMdmMenu(
  device: Device | null | undefined,
  source: MdmMenuSource | null,
  { iconSize }: { iconSize: string },
): DeviceMdmMenu {
  const { open, dialogs, name } = useMdmDialogs(device);
  const recoveryKey = useRecoveryKeyDialog(device?.machineId ?? '');
  const requires = usePermissionRequirement('DEVICES_MANAGE');
  if (!device || !source) return { items: [], commandsBlockedReason: null, dialogs: null };

  const items = mdmMenuItems(source, name).map((item): ActionsMenuItem => {
    const { action } = item;
    const Icon = ICON[action];
    // An enabled Wipe draws its eraser red, as Delete draws its bin; a greyed item takes the row's disabled tone.
    const tone = action === MdmDeviceAction.WIPE ? 'text-ods-error' : 'text-ods-text-secondary';
    const viewsKey = action === MdmDeviceAction.VIEW_RECOVERY_KEY;
    // Greyed while the key is on its way: a second click would be a second audit record.
    const disabled = item.disabled || (viewsKey && recoveryKey.isRevealing);
    return {
      id: `mdm-${action.toLowerCase()}`,
      label: item.label,
      description: item.description,
      disabled,
      icon: <Icon className={cn(iconSize, !disabled && requires.met && tone)} />,
      onClick: viewsKey ? recoveryKey.show : () => open(action),
      requires,
    };
  });

  return {
    items,
    commandsBlockedReason: mdmCommandsBlockedReason(source.status),
    dialogs: (
      <>
        {dialogs}
        {recoveryKey.dialog}
      </>
    ),
  };
}
