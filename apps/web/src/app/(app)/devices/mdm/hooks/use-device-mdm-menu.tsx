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
 * The device menu's MDM group and its dialogs, for a Windows device while Windows MDM is on (`windows-mdm`). Read
 * apart from the device so the menu never waits for it: until the answer lands the group is empty.
 */
export function useDeviceMdmMenu(device: Device | null | undefined, options: { iconSize: string }): DeviceMdmMenu {
  const gate = useWindowsMdmGate();
  const machineId = device?.machineId ?? '';
  const enabled = gate === 'on' && !!device && isWindowsDevice(device) && machineId !== '';
  const { data } = useNonSuspendingQuery<UseDeviceMdmMenuQueryType>(
    useDeviceMdmMenuQuery,
    { machineId, list: true },
    enabled,
  );

  // The query keeps showing its last answer until the next one lands (and after a failed one): the page moving to
  // another device must not draw the previous device's lock on it.
  const answer = enabled && data.device?.machineId === machineId ? data.device : null;
  return useMdmMenu(device, answer ? readDeviceMdmMenu(answer) : null, options);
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
