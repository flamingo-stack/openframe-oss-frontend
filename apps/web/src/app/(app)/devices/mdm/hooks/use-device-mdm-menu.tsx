'use client';

import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core';
import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import { EraserIcon, LockIcon, UnlockIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { Fragment, type ReactNode, useState } from 'react';
import { graphql } from 'react-relay';
import type { useDeviceMdmMenuQuery as UseDeviceMdmMenuQueryType } from '@/__generated__/useDeviceMdmMenuQuery.graphql';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { MdmDeviceAction } from '@/generated/schema-enums';
import type { Device } from '../../types/device.types';
import { isWindowsDevice } from '../../utils/device-action-utils';
import { LockDeviceDialog } from '../components/lock-device-dialog';
import { UnlockDeviceDialog } from '../components/unlock-device-dialog';
import { WipeDeviceDialog } from '../components/wipe-device-dialog';
import { readDeviceMdmMenu } from '../utils/device-mdm-menu-fields';
import {
  mdmCommandsBlockedReason,
  type MdmMenuItem,
  mdmMenuItems,
  type MdmMenuSource,
} from '../utils/mdm-presentation';
import { useWindowsMdmGate } from './use-windows-mdm-gate';

const useDeviceMdmMenuQuery = graphql`
  query useDeviceMdmMenuQuery($machineId: String!, $list: Boolean!) {
    device(machineId: $machineId) @include(if: $list) {
      machineId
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
 */
export function useMdmMenu(
  device: Device | null | undefined,
  source: MdmMenuSource | null,
  { iconSize }: { iconSize: string },
): DeviceMdmMenu {
  const [openDialog, setOpenDialog] = useState<{ kind: MdmDialogKind; machineId: string } | null>(null);

  const machineId = device?.machineId ?? '';
  // A dialog belongs to the device it was opened on: the page moving to another one (back/forward with it open) drops
  // it, or it would come back by itself on that device once its answer lands.
  if (openDialog && openDialog.machineId !== machineId) setOpenDialog(null);
  if (!device || !source) return { items: [], commandsBlockedReason: null, dialogs: null };

  const name = getDeviceName(device) || 'this device';
  /** Closes `kind` on this device only: a Lock answer landing after its dialog was dismissed must not close a dialog of another kind, or on another device, opened since. */
  const closeOf = (kind: MdmDialogKind) => () =>
    setOpenDialog(open => (open?.kind === kind && open.machineId === machineId ? null : open));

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
      onClick: () => setOpenDialog({ kind: item.action, machineId }),
    };
  });

  // Keyed by device: a dialog's own state (a revealed recovery key, a typed name, a send in flight) never carries over
  // to the next device the page moves to.
  const dialogs = (
    <Fragment key={machineId}>
      <LockDeviceDialog
        open={openDialog?.kind === MdmDeviceAction.LOCK}
        onClose={closeOf(MdmDeviceAction.LOCK)}
        device={device}
        name={name}
      />
      <UnlockDeviceDialog
        open={openDialog?.kind === MdmDeviceAction.UNLOCK}
        onClose={closeOf(MdmDeviceAction.UNLOCK)}
        machineId={machineId}
        name={name}
      />
      <WipeDeviceDialog
        open={openDialog?.kind === MdmDeviceAction.WIPE}
        onClose={closeOf(MdmDeviceAction.WIPE)}
        machineId={machineId}
        name={name}
      />
    </Fragment>
  );

  return { items, commandsBlockedReason: mdmCommandsBlockedReason(source.status), dialogs };
}
