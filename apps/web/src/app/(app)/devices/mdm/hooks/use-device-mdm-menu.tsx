'use client';

import { type ActionsMenuItem, normalizeOSType } from '@flamingo-stack/openframe-frontend-core';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { EraserIcon, LockIcon, UnlockIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { type ReactNode, useState } from 'react';
import { graphql } from 'react-relay';
import type { useDeviceMdmMenuQuery as UseDeviceMdmMenuQueryType } from '@/__generated__/useDeviceMdmMenuQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { MdmDeviceAction } from '@/generated/schema-enums';
import type { Device } from '../../types/device.types';
import { LockDeviceDialog } from '../components/lock-device-dialog';
import { UnlockDeviceDialog } from '../components/unlock-device-dialog';
import { WipeDeviceDialog } from '../components/wipe-device-dialog';
import { readDeviceMdmMenu } from '../utils/device-mdm-menu-fields';
import { mdmCommandsBlockedReason, type MdmMenuItem, mdmMenuItems } from '../utils/mdm-presentation';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

const useDeviceMdmMenuQuery = graphql`
  query useDeviceMdmMenuQuery($machineId: String!, $list: Boolean!) {
    device(machineId: $machineId) @include(if: $list) {
      ...deviceMdmMenuFields_machine
    }
  }
`;

type MdmDialogKind = MdmMenuItem['action'];

const ICON = {
  [MdmDeviceAction.LOCK]: LockIcon,
  [MdmDeviceAction.UNLOCK]: UnlockIcon,
  [MdmDeviceAction.WIPE]: EraserIcon,
} satisfies Record<MdmDialogKind, unknown>;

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
export function useDeviceMdmMenu(device: Device | null | undefined, { iconSize }: { iconSize: string }): DeviceMdmMenu {
  const gate = useWindowsMdmGate();
  const [openDialog, setOpenDialog] = useState<MdmDialogKind | null>(null);

  const machineId = device?.machineId ?? '';
  const isWindows =
    !!device && normalizeOSType(device.platform || device.osType || device.operating_system) === 'WINDOWS';
  const enabled = gate === 'on' && isWindows && machineId !== '';
  const { data } = useNonSuspendingQuery<UseDeviceMdmMenuQueryType>(
    useDeviceMdmMenuQuery,
    { machineId, list: true },
    enabled,
  );

  const source = enabled && data.device ? readDeviceMdmMenu(data.device) : null;
  if (!device || !source) return { items: [], commandsBlockedReason: null, dialogs: null };

  const name = getDeviceName(device) || 'this device';
  const close = () => setOpenDialog(null);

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
      onClick: () => setOpenDialog(item.action),
    };
  });

  const dialogs = (
    <>
      <LockDeviceDialog open={openDialog === MdmDeviceAction.LOCK} onClose={close} device={device} name={name} />
      <UnlockDeviceDialog
        open={openDialog === MdmDeviceAction.UNLOCK}
        onClose={close}
        machineId={machineId}
        name={name}
      />
      <WipeDeviceDialog open={openDialog === MdmDeviceAction.WIPE} onClose={close} machineId={machineId} name={name} />
    </>
  );

  return { items, commandsBlockedReason: mdmCommandsBlockedReason(source.status), dialogs };
}
