'use client';

import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core';
import { EraserIcon, LockIcon, UnlockIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type { ReactNode } from 'react';
import { graphql } from 'react-relay';
import type { useDeviceMdmMenuQuery as UseDeviceMdmMenuQueryType } from '@/__generated__/useDeviceMdmMenuQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { MdmDeviceAction } from '@/generated/schema-enums';
import type { Device } from '../../types/device.types';
import { isWindowsDevice } from '../../utils/device-action-utils';
import { readDeviceMdmMenu } from '../utils/device-mdm-menu-fields';
import {
  mdmCommandsBlockedReason,
  type MdmMenuItem,
  mdmMenuItems,
  type MdmMenuSource,
} from '../utils/mdm-presentation';
import { useMdmDialogs } from './use-mdm-dialogs';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

const useDeviceMdmMenuQuery = graphql`
  query useDeviceMdmMenuQuery($machineId: String!, $list: Boolean!) {
    device(machineId: $machineId) @include(if: $list) {
      machineId
      ...deviceMdmMenuFields_machine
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
 * until the answer lands; `isLoading` starts with the wait for the flags. `unread`: it was asked for and none came,
 * because the request failed or `mdm` is null, which on a Windows PC says its state could not be read, not that it has
 * none.
 */
export function useDeviceMdmSource(
  device: Device | null | undefined,
  fetchPolicy?: 'store-or-network' | 'network-only',
): { source: MdmMenuSource | null; isLoading: boolean; unread: boolean } {
  const gate = useWindowsMdmGate();
  const machineId = device?.machineId ?? '';
  const isWindowsPc = !!device && isWindowsDevice(device) && machineId !== '';
  const enabled = gate === 'on' && isWindowsPc;
  const { data, isLoading: isReading } = useNonSuspendingQuery<UseDeviceMdmMenuQueryType>(
    useDeviceMdmMenuQuery,
    { machineId, list: true },
    enabled,
    fetchPolicy,
  );

  // The query keeps showing its last answer until the next one lands (and after a failed one): the page moving to
  // another device must not draw the previous device's lock on it.
  const answer = enabled && data.device?.machineId === machineId ? data.device : null;
  const source = answer ? readDeviceMdmMenu(answer) : null;
  const isLoading = isReading || (gate === 'loading' && isWindowsPc);
  return { source, isLoading, unread: enabled && !isLoading && !source };
}

/**
 * The device menu's MDM group and its dialogs, for a Windows device while Windows MDM is on. The menu never waits for
 * the device's MDM state: until the answer lands the group is empty.
 */
export function useDeviceMdmMenu(device: Device | null | undefined, options: { iconSize: string }): DeviceMdmMenu {
  return useMdmMenu(device, useDeviceMdmSource(device).source, options);
}

/**
 * The MDM group and its dialogs from a device's MDM state read elsewhere: the device page's own query
 * (`useDeviceMdmMenu`), or a device table's read of its rows (`useRowMdmSource`). Empty while `source` is null.
 * Lock, Wipe and How to Unlock (it reveals the recovery key) need Manage on Devices (RBAC).
 */
export function useMdmMenu(
  device: Device | null | undefined,
  source: MdmMenuSource | null,
  { iconSize }: { iconSize: string },
): DeviceMdmMenu {
  const { open, dialogs, name } = useMdmDialogs(device);
  const requires = usePermissionRequirement('DEVICES_MANAGE');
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
      icon: <Icon className={cn(iconSize, !item.disabled && requires.met && tone)} />,
      onClick: () => open(item.action),
      requires,
    };
  });

  return { items, commandsBlockedReason: mdmCommandsBlockedReason(source.status), dialogs };
}
