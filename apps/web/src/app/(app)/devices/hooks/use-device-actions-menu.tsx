'use client';

import type { ActionsMenuItem } from '@flamingo-stack/openframe-frontend-core';
import {
  BracketCurlyIcon,
  PenEditIcon,
  Refresh01LeftIcon,
  TrashIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { useIsMobileShell } from '@/app/hooks/use-is-mobile-shell';
import { usePermissionRequirement, useRemoteToolsAccess } from '@/app/hooks/use-permission-gate';
import { ADMIN_ROLE_REASON, needsPermissionReason } from '@/lib/access';
import { routes } from '@/lib/routes';
import { EditDisplayNameModal } from '../components/edit-display-name-modal';
import type { Device } from '../types/device.types';
import {
  type DeviceActionAvailability,
  getDeviceActionAvailability,
  isWindowsDevice,
} from '../utils/device-action-utils';
import { buildDeviceMenuItems } from '../utils/device-menu-items';
import { useDeviceConfirmationDialogs } from './use-device-confirmation-dialogs';
import { useRemoteAccessApprovalGate } from './use-remote-access-approval-gate';
import { useEffectiveDeviceRemoteAccessMode } from './use-remote-access-policy';
import { useWatchLiveSessionId } from './use-watch-live-session';

export const DEFAULT_ICON_SIZE = 'w-6 h-6';

interface UseDeviceActionsMenuOptions {
  onRunScript?: () => void;
  onActionComplete?: () => void;
  /** Used to build hrefs when `device` is still loading; falls back to device.machineId/id when omitted. */
  deviceId?: string;
  /** Tailwind classes for primary menu icons. Defaults to 'w-6 h-6'. */
  iconSize?: string;
  /**
   * When true, after a destructive action also leave the device's page: Delete goes to the Devices list (the device
   * now waits in the Trash, pending deletion), and Force Delete to the Trash, where its record now is. Composes with
   * onActionComplete.
   */
  navigateOnDestructive?: boolean;
  /**
   * Where the menu renders. A table row does not read the remote access policy
   * itself: the table reads it for a page of rows at a time
   * (`useRowRemoteAccessPolicies`), and the row watches the result.
   */
  policyContext?: 'page' | 'row';
  /**
   * Why no command reaches the device (a PC locked or wiped through MDM, `useDeviceMdmMenu`): Remote Shell, Remote
   * Control, Manage Files, Run Script and Reboot are greyed with it as their reason, whatever the agent reports.
   */
  commandsBlockedReason?: string | null;
}

export interface DeviceActionsMenuItems {
  deviceDetails: ActionsMenuItem;
  remoteShell: ActionsMenuItem;
  /** Null in the mobile shell — see the `isMobileShell` note below. */
  remoteControl: ActionsMenuItem | null;
  manageFiles: ActionsMenuItem;
  runScript: ActionsMenuItem;
  /** Null on every device in the Trash (pending deletion, deleted, legacy ARCHIVED). */
  editDisplayName: ActionsMenuItem | null;
  reboot: ActionsMenuItem | null;
  deviceLogs: ActionsMenuItem;
  delete: ActionsMenuItem | null;
  /** Only on a device pending deletion, which has no Delete. */
  forceDelete: ActionsMenuItem | null;
}

export interface UseDeviceActionsMenuResult {
  items: DeviceActionsMenuItems;
  dialogs: ReactNode;
  actionAvailability: DeviceActionAvailability | null;
}

/**
 * RBAC: MeshCentral (shell, desktop, files, reboot, watch live) only for the Owner and Admins with Remote sessions
 * Manage, whatever else the role allows (the gateway's `/ws/tools/**`). Why the tools are greyed, or `null`.
 */
function useRemoteToolsBlockedReason(): string | null {
  const access = useRemoteToolsAccess();
  if (access === 'role') return ADMIN_ROLE_REASON;
  if (access === 'permission') return needsPermissionReason('REMOTE_SESSIONS_MANAGE');
  return null;
}

/** The availability with the MeshCentral tools off (`tools`), or every command off, Run Script included (`all`). */
function withCommandsOff(
  availability: DeviceActionAvailability | null,
  { tools, all }: { tools: boolean; all: boolean },
): DeviceActionAvailability | null {
  if (!availability || !(tools || all)) return availability;
  return {
    ...availability,
    remoteShellEnabled: false,
    remoteControlEnabled: false,
    manageFilesEnabled: false,
    rebootEnabled: false,
    runScriptEnabled: all ? false : availability.runScriptEnabled,
  };
}

export function useDeviceActionsMenu(
  device: Device | null | undefined,
  {
    onRunScript,
    onActionComplete,
    policyContext = 'page',
    deviceId: deviceIdOverride,
    iconSize = DEFAULT_ICON_SIZE,
    navigateOnDestructive,
    commandsBlockedReason = null,
  }: UseDeviceActionsMenuOptions = {},
): UseDeviceActionsMenuResult {
  const router = useRouter();
  const isMobileShell = useIsMobileShell();
  const [showEditDisplayName, setShowEditDisplayName] = useState(false);

  const deviceId = deviceIdOverride || device?.machineId || device?.id || '';

  const handleDestructiveSuccess = () => {
    onActionComplete?.();
    if (navigateOnDestructive) router.push(routes.devices.list);
  };

  const handleForceDeleted = () => {
    onActionComplete?.();
    if (navigateOnDestructive) router.push(routes.devices.trash());
  };

  const { openDelete, openForceDelete, openReboot, dialogs, isRebooting } = useDeviceConfirmationDialogs(device, {
    onDeleted: handleDestructiveSuccess,
    onForceDeleted: handleForceDeleted,
    onRebooted: onActionComplete,
  });

  const baseAvailability = device ? getDeviceActionAvailability(device) : null;

  const toolsBlockedReason = useRemoteToolsBlockedReason();
  // RBAC: Run Script needs Manage on Script runs; Edit and the deletes, Manage on Devices. Unmet, the lib greys the item
  // with the reason (in place of an MDM one: the role is the first thing to ask about).
  const runScriptRequires = usePermissionRequirement('SCRIPT_RUNS_MANAGE');
  const devicesRequires = usePermissionRequirement('DEVICES_MANAGE');

  // Remote access policy: DENY_ACCESS disables the Remote Control entry point
  // in place - per the design decision, no separate screen. Remote shell and
  // file manager are outside the epic's scope and stay available. `undefined`
  // (flag off / still resolving) leaves legacy behavior.
  const remoteAccessGate = useRemoteAccessApprovalGate();
  const effectiveRemoteAccessMode = useEffectiveDeviceRemoteAccessMode(device, { context: policyContext });
  const remoteAccessDenied = effectiveRemoteAccessMode === 'DENY_ACCESS';
  const policyAvailability =
    baseAvailability && remoteAccessDenied ? { ...baseAvailability, remoteControlEnabled: false } : baseAvailability;
  const actionAvailability = withCommandsOff(policyAvailability, {
    tools: !!toolsBlockedReason,
    all: !!commandsBlockedReason,
  });
  const blocked = commandsBlockedReason ? { description: commandsBlockedReason } : {};
  const toolsReason = commandsBlockedReason ?? toolsBlockedReason;
  const toolsBlocked = toolsReason ? { description: toolsReason } : {};

  const isWindows = device ? isWindowsDevice(device) : undefined;

  const runScriptHref = routes.devices.details(deviceId, { action: 'runScript' });

  const handleRunScript = () => {
    if (onRunScript) {
      onRunScript();
    } else {
      router.push(runScriptHref);
    }
  };

  // Another technician's running session turns Remote Control into Watch live. Read only where the item can show
  // (not the phone, which drops it; not a device Remote Control is disabled on, which keeps it as it is): a device
  // page reads its own device, a table's rows share one read of the tenant's running sessions.
  const watchLiveSessionId = useWatchLiveSessionId(deviceId, {
    scope: policyContext === 'row' ? 'tenant' : 'device',
    enabled: !isMobileShell && !!actionAvailability?.remoteControlEnabled,
  });

  const base = buildDeviceMenuItems({
    deviceId,
    availability: actionAvailability,
    iconSize: iconSize,
    isWindows,
    withNewTabAction: true,
    watchLiveSessionId,
  });

  const runScriptDisabled = !actionAvailability?.runScriptEnabled;
  // Run Script opens the run modal in place — no new-tab `iconAction` arrow.
  const runScript: ActionsMenuItem = {
    id: 'run-script',
    label: 'Run Script',
    icon: <BracketCurlyIcon className={`${iconSize} text-ods-text-secondary`} />,
    disabled: runScriptDisabled,
    onClick: handleRunScript,
    ...blocked,
    requires: runScriptRequires,
  };

  const editDisplayName: ActionsMenuItem | null = actionAvailability?.editDisplayNameEnabled
    ? {
        id: 'edit-display-name',
        // With the policy gate on the modal also edits the remote access
        // permission, so the item is named after the whole modal ("Edit
        // Device" per the design); the legacy name stays while the flag is off.
        label: remoteAccessGate === 'on' ? 'Edit Device' : 'Edit Display Name',
        icon: <PenEditIcon className={`${iconSize} text-ods-text-secondary`} />,
        onClick: () => setShowEditDisplayName(true),
        requires: devicesRequires,
      }
    : null;

  // A blocked device keeps the item, greyed with the reason (its icon takes the row's disabled tone); so does a device
  // the person could reboot but for their role.
  const rebootBlocked = !!commandsBlockedReason || (!!toolsBlockedReason && !!policyAvailability?.rebootEnabled);
  const reboot: ActionsMenuItem | null =
    actionAvailability?.rebootEnabled || rebootBlocked
      ? {
          id: 'reboot',
          label: 'Reboot Device',
          icon: <Refresh01LeftIcon className={rebootBlocked ? iconSize : `${iconSize} text-ods-text-secondary`} />,
          disabled: isRebooting || rebootBlocked,
          onClick: openReboot,
          ...toolsBlocked,
        }
      : null;

  const deleteItem: ActionsMenuItem | null = actionAvailability?.deleteEnabled
    ? {
        id: 'delete',
        label: 'Delete Device',
        icon: <TrashIcon className={`${iconSize} text-ods-error`} />,
        onClick: openDelete,
        requires: devicesRequires,
      }
    : null;

  const forceDelete: ActionsMenuItem | null = actionAvailability?.forceDeleteEnabled
    ? {
        id: 'force-delete',
        label: 'Force Delete',
        icon: <TrashIcon className={`${iconSize} text-ods-error`} />,
        onClick: openForceDelete,
        requires: devicesRequires,
      }
    : null;

  const items: DeviceActionsMenuItems = {
    deviceDetails: base.deviceDetails,
    // Windows folds CMD and PowerShell into a submenu: each shell carries the reason too, as the narrow header folds
    // the button into the menu as its shells.
    remoteShell: {
      ...base.remoteShell,
      ...toolsBlocked,
      submenu: base.remoteShell.submenu?.map(shell => ({ ...shell, ...toolsBlocked })),
    },
    // The MeshCentral canvas is pointer-and-keyboard software — a remote desktop
    // scaled into a phone viewport, with no mouse, no modifier keys and no
    // Ctrl+Alt+Del. Dropping the item here (rather than disabling it) is what
    // removes every entry point at once: this hook feeds the devices table
    // dropdown, the device-details header buttons and the ticket-details menu.
    // The route itself redirects, for a restored URL that never passed through
    // a menu.
    remoteControl: isMobileShell ? null : { ...base.remoteControl, ...toolsBlocked },
    manageFiles: { ...base.manageFiles, ...toolsBlocked },
    runScript,
    editDisplayName,
    reboot,
    deviceLogs: base.deviceLogs,
    delete: deleteItem,
    forceDelete,
  };

  const allDialogs = (
    <>
      {dialogs}
      <EditDisplayNameModal
        isOpen={showEditDisplayName}
        onClose={() => setShowEditDisplayName(false)}
        device={device ?? null}
        onSaved={onActionComplete}
      />
    </>
  );

  return { items, dialogs: allDialogs, actionAvailability };
}
