/**
 * The device table's row menu and its MDM group (Figma 6158:252642, 6158:252771, 6163:307386): Lock Device (How to
 * Unlock on a locked PC), View Recovery Key and Wipe Device between the commands and Delete Device, from the table's
 * read of its rows (`RowMdmContext`), with the commands greyed on a locked or wiped PC. A row the table read nothing
 * for (Windows MDM off, not Windows, no table around it) keeps the menu it had.
 */
import type { ActionsMenuGroup } from '@flamingo-stack/openframe-frontend-core';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MdmActionUnavailableReason, MdmDeviceAction, MdmStatus } from '@/generated/schema-enums';
import type { MdmMenuSource } from '../mdm/utils/mdm-presentation';
import type { Device } from '../types/device.types';

const { seen } = vi.hoisted(() => ({ seen: { commandsBlockedReason: undefined as string | null | undefined } }));

// RBAC (CU-17tkuw6b73x): roles off, every action's requirement met, as before.
vi.mock('@/app/hooks/use-permission-gate', async importOriginal => ({
  ...(await importOriginal<object>()),
  usePermissionRequirement: () => ({ met: true, reason: '' }),
}));
// Vitest runs no Relay Babel transform: the MDM hooks' tags are evaluated on import, and nothing here reads them.
vi.mock('react-relay', async importOriginal => ({ ...(await importOriginal<object>()), graphql: () => ({}) }));
// The commands themselves are `use-device-actions-menu.test.tsx`'s: here, only what the menu is told and where it goes.
vi.mock('../hooks/use-device-actions-menu', () => {
  const item = (id: string, label: string) => ({ id, label, onClick: () => undefined });
  return {
    DEFAULT_ICON_SIZE: 'w-6 h-6',
    useDeviceActionsMenu: (_device: Device, options: { commandsBlockedReason?: string | null }) => {
      seen.commandsBlockedReason = options.commandsBlockedReason;
      return {
        items: {
          deviceDetails: item('details', 'Device Details'),
          remoteShell: item('remote-shell', 'Remote Shell'),
          remoteControl: item('remote-control', 'Remote Control'),
          manageFiles: item('manage-files', 'Manage Files'),
          runScript: item('run-script', 'Run Script'),
          editDisplayName: item('edit', 'Edit Device'),
          reboot: item('reboot', 'Reboot Device'),
          deviceLogs: item('logs', 'Device Logs'),
          delete: item('delete', 'Delete Device'),
          forceDelete: null,
        },
        dialogs: null,
        actionAvailability: null,
      };
    },
  };
});
// The menu's groups as lists; the lib's dropdown opens in a portal on a click.
vi.mock('@flamingo-stack/openframe-frontend-core', async importOriginal => ({
  ...(await importOriginal<object>()),
  ActionsMenuDropdown: ({ groups }: { groups: ActionsMenuGroup[] }) => (
    <div>
      {groups.map(group => (
        <ul key={group.items[0]?.id} data-group>
          {group.items.map(item => (
            <li key={item.id}>
              <button type="button" disabled={item.disabled} onClick={item.onClick}>
                {item.label}
              </button>
              {item.description ? <small>{item.description}</small> : null}
            </li>
          ))}
        </ul>
      ))}
    </div>
  ),
}));
vi.mock('../mdm/components/lock-device-dialog', () => ({
  LockDeviceDialog: ({ open }: { open: boolean }) => (open ? <div data-dialog="lock" /> : null),
}));
vi.mock('../mdm/components/unlock-device-dialog', () => ({
  UnlockDeviceDialog: ({ open, machineId }: { open: boolean; machineId: string }) =>
    open ? <div data-dialog="unlock" data-machine={machineId} /> : null,
}));
vi.mock('../mdm/components/wipe-device-dialog', () => ({
  WipeDeviceDialog: ({ open }: { open: boolean }) => (open ? <div data-dialog="wipe" /> : null),
}));
vi.mock('../mdm/components/recovery-key-dialog', () => ({
  useRevealRecoveryKey: () => ({
    reveal: (machineId: string, onRevealed: (key: { key: string }) => void) =>
      onRevealed({ key: `key of ${machineId}` }),
    isRevealing: false,
  }),
  RecoveryKeyDialog: ({ open, recoveryKey }: { open: boolean; recoveryKey: { key: string } | null }) =>
    open ? <div data-dialog="recovery-key">{recoveryKey?.key}</div> : null,
}));

import { RowMdmContext } from '../mdm/hooks/use-row-mdm';
import { DeviceActionsDropdown } from './device-actions-dropdown';

const LOCKED_REASON = "Commands can't reach a locked device.";
const WIPED_REASON = "Can't reach a wiped device.";
const WIPED_KEY_REASON = 'No longer available after a wipe.';

const entry = (action: string, unavailableReason: string | null = null) => ({
  action,
  available: unavailableReason === null,
  unavailableReason,
});

const ENROLLED: MdmMenuSource = {
  status: MdmStatus.ENROLLED,
  notSupportedReason: null,
  actions: [
    entry(MdmDeviceAction.LOCK),
    entry(MdmDeviceAction.UNLOCK, MdmActionUnavailableReason.NOT_IN_MDM),
    entry(MdmDeviceAction.WIPE),
    entry(MdmDeviceAction.VIEW_RECOVERY_KEY),
  ],
};
const LOCKED: MdmMenuSource = {
  status: MdmStatus.LOCKED,
  notSupportedReason: null,
  actions: [
    entry(MdmDeviceAction.LOCK, MdmActionUnavailableReason.LOCKED),
    entry(MdmDeviceAction.UNLOCK),
    entry(MdmDeviceAction.WIPE, MdmActionUnavailableReason.LOCKED),
    entry(MdmDeviceAction.VIEW_RECOVERY_KEY),
  ],
};
const WIPED: MdmMenuSource = {
  status: MdmStatus.WIPED,
  notSupportedReason: null,
  actions: [
    entry(MdmDeviceAction.LOCK, MdmActionUnavailableReason.WIPED),
    entry(MdmDeviceAction.UNLOCK, MdmActionUnavailableReason.WIPED),
    entry(MdmDeviceAction.WIPE, MdmActionUnavailableReason.WIPED),
    entry(MdmDeviceAction.VIEW_RECOVERY_KEY, MdmActionUnavailableReason.WIPED),
  ],
};

const DEVICE = {
  id: 'node-11',
  machineId: 'machine-11',
  hostname: 'NW-LT-011',
  osType: 'WINDOWS',
  status: 'MANAGED',
} as unknown as Device;

const COMMANDS = ['Remote Shell', 'Remote Control', 'Manage Files', 'Run Script', 'Edit Device', 'Reboot Device'];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  seen.commandsBlockedReason = undefined;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function renderRow(sources: ReadonlyMap<string, MdmMenuSource> | null) {
  const menu = <DeviceActionsDropdown device={DEVICE} context="table" />;
  act(() => root.render(sources ? <RowMdmContext value={sources}>{menu}</RowMdmContext> : menu));
}

/** The menu's groups, each item as its label, then " – " and its reason where it is greyed with one. */
const groups = () =>
  [...container.querySelectorAll('[data-group]')].map(group =>
    [...group.querySelectorAll('li')].map(row => {
      const button = row.querySelector('button');
      const reason = row.querySelector('small')?.textContent;
      return button?.disabled ? `${button.textContent} – ${reason ?? 'greyed'}` : button?.textContent;
    }),
  );
const button = (label: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent === label);

it('puts the MDM group between the commands and Delete Device on an enrolled PC', () => {
  renderRow(new Map([[DEVICE.machineId, ENROLLED]]));

  expect(groups()).toEqual([COMMANDS, ['Lock Device', 'View Recovery Key', 'Wipe Device'], ['Delete Device']]);
  expect(seen.commandsBlockedReason).toBeNull();

  act(() => button('Lock Device')?.click());
  expect(container.querySelector('[data-dialog="lock"]')).not.toBeNull();
});

it('offers How to Unlock on a locked PC, greys Wipe Device and tells the commands why they are greyed', () => {
  renderRow(new Map([[DEVICE.machineId, LOCKED]]));

  expect(groups()).toEqual([
    COMMANDS,
    ['How to Unlock', 'View Recovery Key', `Wipe Device – ${LOCKED_REASON}`],
    ['Delete Device'],
  ]);
  expect(seen.commandsBlockedReason).toBe(LOCKED_REASON);

  act(() => button('How to Unlock')?.click());
  expect(container.querySelector('[data-dialog="unlock"]')?.getAttribute('data-machine')).toBe(DEVICE.machineId);
});

it('opens the recovery key of the row it was asked on, and nothing before that', () => {
  renderRow(new Map([[DEVICE.machineId, ENROLLED]]));
  expect(container.querySelector('[data-dialog="recovery-key"]')).toBeNull();

  act(() => button('View Recovery Key')?.click());
  expect(container.querySelector('[data-dialog="recovery-key"]')?.textContent).toBe(`key of ${DEVICE.machineId}`);
});

it('greys the MDM group and the commands on a wiped PC', () => {
  renderRow(new Map([[DEVICE.machineId, WIPED]]));

  expect(groups()).toEqual([
    COMMANDS,
    [`Lock Device – ${WIPED_REASON}`, `View Recovery Key – ${WIPED_KEY_REASON}`, `Wipe Device – ${WIPED_REASON}`],
    ['Delete Device'],
  ]);
  expect(seen.commandsBlockedReason).toBe(WIPED_REASON);
});

it('keeps the menu it had where the table read nothing for this row', () => {
  renderRow(new Map([['machine-other', LOCKED]]));
  expect(groups()).toEqual([COMMANDS, ['Delete Device']]);
  expect(seen.commandsBlockedReason).toBeNull();

  renderRow(null);
  expect(groups()).toEqual([COMMANDS, ['Delete Device']]);
  expect(seen.commandsBlockedReason).toBeNull();
});
