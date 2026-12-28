/**
 * The destructive items of the device actions menu: a device pending deletion offers Force Delete and no Delete, any
 * other device the reverse, and on the device's page a completed Force Delete goes to the Trash, where the record
 * now is, while Delete goes to the Devices list. A device MDM locked or wiped greys every command with the reason.
 * RBAC (CU-17tkuw6b73x): a role outside the Owner and Admins greys the MeshCentral tools with the role's reason, and
 * Run Script, Edit and the deletes carry the permission the backend checks on them.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ROLE_REASON, needsPermissionReason } from '@/lib/access';
import { routes } from '@/lib/routes';
import type { Device } from '../types/device.types';
import { useDeviceActionsMenu } from './use-device-actions-menu';

interface DialogCallbacks {
  onDeleted?: () => void;
  onForceDeleted?: () => void;
}

const { spies, dialogCallbacks, remoteTools, denied } = vi.hoisted(() => ({
  spies: {
    push: vi.fn(),
    openDelete: vi.fn(),
    openForceDelete: vi.fn(),
    onActionComplete: vi.fn(),
  },
  dialogCallbacks: { current: {} as DialogCallbacks },
  remoteTools: { access: 'open' as 'loading' | 'open' | 'role' | 'permission' },
  denied: new Set<string>(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: spies.push }) }));
vi.mock('@/app/hooks/use-is-mobile-shell', () => ({ useIsMobileShell: () => false }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useRemoteToolsAccess: () => remoteTools.access,
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('../components/edit-display-name-modal', () => ({ EditDisplayNameModal: () => null }));
vi.mock('./use-remote-access-approval-gate', () => ({ useRemoteAccessApprovalGate: () => 'off' }));
vi.mock('./use-remote-access-policy', () => ({ useEffectiveDeviceRemoteAccessMode: () => undefined }));
vi.mock('./use-watch-live-session', () => ({ useWatchLiveSessionId: () => null }));
vi.mock('./use-device-confirmation-dialogs', () => ({
  useDeviceConfirmationDialogs: (_device: unknown, callbacks: DialogCallbacks) => {
    dialogCallbacks.current = callbacks;
    return {
      openDelete: spies.openDelete,
      openForceDelete: spies.openForceDelete,
      openReboot: vi.fn(),
      dialogs: null,
      isDeleting: false,
      isForceDeleting: false,
      isRebooting: false,
    };
  },
}));

const device = (status: string, connectivity = 'OFFLINE') =>
  ({
    id: 'node-4',
    machineId: 'machine-4',
    hostname: 'RV-WS-004',
    displayName: 'RV-WS-004',
    status,
    connectivity,
    toolConnections: [],
  }) as unknown as Device;

let container: HTMLDivElement;
let root: Root;
let menu: ReturnType<typeof useDeviceActionsMenu>;

function Harness({
  target,
  onPage,
  commandsBlockedReason,
}: {
  target: Device;
  onPage: boolean;
  commandsBlockedReason?: string | null;
}) {
  const result = useDeviceActionsMenu(target, {
    navigateOnDestructive: onPage,
    onActionComplete: spies.onActionComplete,
    commandsBlockedReason,
  });
  useEffect(() => {
    menu = result;
  });
  return null;
}

function render(status: string, onPage = false) {
  act(() => root.render(<Harness target={device(status)} onPage={onPage} />));
}

beforeEach(() => {
  vi.clearAllMocks();
  dialogCallbacks.current = {};
  remoteTools.access = 'open';
  denied.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('useDeviceActionsMenu destructive items', () => {
  it('offers Force Delete and no Delete on a device pending deletion, and opens its confirmation', () => {
    render('PENDING_DELETION');

    expect(menu.items.delete).toBeNull();
    expect(menu.items.forceDelete).toMatchObject({ id: 'force-delete', label: 'Force Delete' });

    act(() => menu.items.forceDelete?.onClick?.());
    expect(spies.openForceDelete).toHaveBeenCalledTimes(1);
    expect(spies.openDelete).not.toHaveBeenCalled();
  });

  it.each([
    ['MANAGED', true],
    ['PENDING', true],
    ['DELETED', false],
  ])('a %s device has no Force Delete (Delete offered: %s)', (status, deleteOffered) => {
    render(status);

    expect(menu.items.forceDelete).toBeNull();
    expect(menu.items.delete !== null).toBe(deleteOffered);
  });
});

describe('useDeviceActionsMenu after a destructive action', () => {
  it("on the device's page, Force Delete goes to the Trash and Delete to the Devices list", () => {
    render('PENDING_DELETION', true);

    act(() => dialogCallbacks.current.onForceDeleted?.());
    expect(spies.onActionComplete).toHaveBeenCalledTimes(1);
    expect(spies.push).toHaveBeenLastCalledWith(routes.devices.trash());

    act(() => dialogCallbacks.current.onDeleted?.());
    expect(spies.push).toHaveBeenLastCalledWith(routes.devices.list);
  });

  it('in a table row, Force Delete reports completion and stays on the page', () => {
    render('PENDING_DELETION');

    act(() => dialogCallbacks.current.onForceDeleted?.());

    expect(spies.onActionComplete).toHaveBeenCalledTimes(1);
    expect(spies.push).not.toHaveBeenCalled();
  });
});

describe('useDeviceActionsMenu on a device MDM keeps commands from', () => {
  const LOCKED = "Commands can't reach a locked device.";

  it('runs Run Script on a managed online device that nothing blocks', () => {
    act(() => root.render(<Harness target={device('MANAGED', 'ONLINE')} onPage />));

    expect(menu.actionAvailability?.runScriptEnabled).toBe(true);
    expect(menu.items.runScript).toMatchObject({ disabled: false });
    expect(menu.items.runScript.description).toBeUndefined();
  });

  it('greys every command with the reason, Reboot and the Windows shells included, and leaves Edit and Delete', () => {
    // Its MeshCentral agent is up, so every command is offered until the block greys it.
    const windowsPc = {
      ...device('MANAGED', 'ONLINE'),
      osType: 'WINDOWS',
      toolConnections: [
        { id: 'tc-4', machineId: 'machine-4', toolType: 'MESHCENTRAL', agentToolId: 'node//4', status: 'online' },
      ],
    } as Device;
    const commands = () => [
      menu.items.runScript,
      menu.items.manageFiles,
      menu.items.remoteShell,
      menu.items.remoteControl,
      menu.items.reboot,
    ];
    act(() => root.render(<Harness target={windowsPc} onPage />));
    expect(menu.actionAvailability).toMatchObject({
      runScriptEnabled: true,
      manageFilesEnabled: true,
      remoteShellEnabled: true,
      remoteControlEnabled: true,
      rebootEnabled: true,
    });
    for (const item of commands()) expect(item).toMatchObject({ disabled: false });

    act(() => root.render(<Harness target={windowsPc} onPage commandsBlockedReason={LOCKED} />));

    expect(menu.actionAvailability).toMatchObject({
      runScriptEnabled: false,
      manageFilesEnabled: false,
      remoteShellEnabled: false,
      remoteControlEnabled: false,
      rebootEnabled: false,
    });
    for (const item of commands()) expect(item).toMatchObject({ disabled: true, description: LOCKED });
    expect(menu.items.remoteShell.submenu?.every(shell => shell.description === LOCKED)).toBe(true);
    expect(menu.items.editDisplayName?.disabled).toBeFalsy();
    expect(menu.items.delete?.disabled).toBeFalsy();
  });
});

describe('useDeviceActionsMenu for a role that may not use the remote tools', () => {
  const windowsPc = () =>
    ({
      ...device('MANAGED', 'ONLINE'),
      osType: 'WINDOWS',
      toolConnections: [
        { id: 'tc-4', machineId: 'machine-4', toolType: 'MESHCENTRAL', agentToolId: 'node//4', status: 'online' },
      ],
    }) as Device;

  it('greys Remote Shell, Remote Control, Manage Files and Reboot with the reason, and keeps Run Script', () => {
    remoteTools.access = 'role';
    act(() => root.render(<Harness target={windowsPc()} onPage />));

    expect(menu.actionAvailability).toMatchObject({
      runScriptEnabled: true,
      manageFilesEnabled: false,
      remoteShellEnabled: false,
      remoteControlEnabled: false,
      rebootEnabled: false,
    });
    for (const item of [menu.items.manageFiles, menu.items.remoteShell, menu.items.remoteControl, menu.items.reboot]) {
      expect(item).toMatchObject({ disabled: true, description: ADMIN_ROLE_REASON });
    }
    expect(menu.items.remoteShell.submenu?.every(shell => shell.description === ADMIN_ROLE_REASON)).toBe(true);
    expect(menu.items.runScript).toMatchObject({ disabled: false });
    expect(menu.items.runScript.description).toBeUndefined();
  });

  it('names the missing permission, not the role, for an Admin role without Remote sessions Manage', () => {
    remoteTools.access = 'permission';
    act(() => root.render(<Harness target={windowsPc()} onPage />));

    const reason = needsPermissionReason('REMOTE_SESSIONS_MANAGE');
    for (const item of [menu.items.manageFiles, menu.items.remoteShell, menu.items.remoteControl, menu.items.reboot]) {
      expect(item).toMatchObject({ disabled: true, description: reason });
    }
    expect(menu.items.runScript).toMatchObject({ disabled: false });
  });

  it('shows the MDM reason over the role reason when both apply', () => {
    remoteTools.access = 'role';
    const LOCKED = "Commands can't reach a locked device.";
    act(() => root.render(<Harness target={windowsPc()} onPage commandsBlockedReason={LOCKED} />));

    expect(menu.items.remoteShell).toMatchObject({ disabled: true, description: LOCKED });
    expect(menu.items.reboot).toMatchObject({ disabled: true, description: LOCKED });
  });

  it('adds no Reboot item for the role on a device that cannot reboot anyway', () => {
    remoteTools.access = 'role';
    render('MANAGED');

    expect(menu.items.reboot).toBeNull();
  });

  it('leaves the tools enabled while the role is still loading', () => {
    remoteTools.access = 'loading';
    act(() => root.render(<Harness target={windowsPc()} onPage />));

    expect(menu.items.remoteShell).toMatchObject({ disabled: false });
    expect(menu.items.remoteShell.description).toBeUndefined();
  });
});

describe('useDeviceActionsMenu for a role without Manage', () => {
  it('requires Manage on Script runs for Run Script, and Manage on Devices for Edit and Delete', () => {
    denied.add('SCRIPT_RUNS_MANAGE').add('DEVICES_MANAGE');
    act(() => root.render(<Harness target={device('MANAGED', 'ONLINE')} onPage />));

    expect(menu.items.runScript.requires).toEqual({ met: false, reason: 'Needs SCRIPT_RUNS_MANAGE' });
    expect(menu.items.editDisplayName?.requires).toEqual({ met: false, reason: 'Needs DEVICES_MANAGE' });
    expect(menu.items.delete?.requires).toEqual({ met: false, reason: 'Needs DEVICES_MANAGE' });
  });

  it('requires Manage on Devices for Force Delete', () => {
    denied.add('DEVICES_MANAGE');
    render('PENDING_DELETION');

    expect(menu.items.forceDelete?.requires).toEqual({ met: false, reason: 'Needs DEVICES_MANAGE' });
  });

  it('leaves every item met for a role with Manage', () => {
    act(() => root.render(<Harness target={device('MANAGED', 'ONLINE')} onPage />));

    expect(menu.items.runScript.requires?.met).toBe(true);
    expect(menu.items.editDisplayName?.requires?.met).toBe(true);
    expect(menu.items.delete?.requires?.met).toBe(true);
  });
});
