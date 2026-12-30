/**
 * Who may use the MeshCentral tools (RBAC, CU-17tkuw6jf6q), over the real gates: everyone whose permissions include
 * Remote sessions Manage, whatever the role. The device menu, the pages behind it and the device's own read answer
 * alike; Fleet stays with the Owner and Admins.
 */
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RemoteToolsGate } from '@/app/components/access/remote-tools-gate';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useDeviceActionsMenu } from './hooks/use-device-actions-menu';
import type { Device } from './types/device.types';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/app/hooks/use-is-mobile-shell', () => ({ useIsMobileShell: () => false }));
vi.mock('./components/edit-display-name-modal', () => ({ EditDisplayNameModal: () => null }));
vi.mock('./hooks/use-remote-access-approval-gate', () => ({ useRemoteAccessApprovalGate: () => 'off' }));
vi.mock('./hooks/use-remote-access-policy', () => ({ useEffectiveDeviceRemoteAccessMode: () => undefined }));
vi.mock('./hooks/use-watch-live-session', () => ({ useWatchLiveSessionId: () => null }));
vi.mock('./hooks/use-device-confirmation-dialogs', () => ({
  useDeviceConfirmationDialogs: () => ({
    openDelete: vi.fn(),
    openForceDelete: vi.fn(),
    openReboot: vi.fn(),
    dialogs: null,
    isRebooting: false,
  }),
}));

const NEEDS_MANAGE = { met: false, reason: 'Needs Manage on Remote sessions' };

const windowsPc = {
  id: 'node-4',
  machineId: 'machine-4',
  hostname: 'RV-WS-004',
  displayName: 'RV-WS-004',
  status: 'MANAGED',
  connectivity: 'ONLINE',
  osType: 'WINDOWS',
  toolConnections: [
    { id: 'tc-4', machineId: 'machine-4', toolType: 'MESHCENTRAL', agentToolId: 'node//4', status: 'online' },
  ],
} as unknown as Device;

const holding = (role: string, ...denied: Parameters<typeof everythingBut>): NonNullable<TestPerson['me']> => ({
  ...everythingBut(...denied),
  role: { id: role },
});

/** The four MeshCentral commands of the device menu, and the shells Remote Shell folds on Windows. */
function toolsOf(me: TestPerson['me']) {
  person.me = me;
  let menu: ReturnType<typeof useDeviceActionsMenu> | undefined;
  function Harness() {
    const result = useDeviceActionsMenu(windowsPc);
    useEffect(() => {
      menu = result;
    });
    return null;
  }
  mount(<Harness />);
  if (!menu) throw new Error('menu not built');
  const { remoteShell, remoteControl, manageFiles, reboot, runScript } = menu.items;
  return { tools: [remoteShell, ...(remoteShell.submenu ?? []), remoteControl, manageFiles, reboot], runScript };
}

function pageOf(me: TestPerson['me']) {
  person.me = me;
  const { container } = mount(
    <RemoteToolsGate>
      <p>Remote desktop</p>
    </RemoteToolsGate>,
  );
  return { text: container.textContent, title: container.querySelector('h1')?.textContent };
}

beforeEach(() => answerFeatureFlags({ roles: true }));
afterEach(() => unmountAll());

describe('the remote tools with roles on', () => {
  it.each(['OWNER', 'ADMIN', 'TECHNICIAN', 'custom-1'])('are open to %s with Remote sessions Manage', role => {
    const me = holding(role);
    const { tools } = toolsOf(me);
    expect(tools).toHaveLength(6);
    for (const tool of tools) {
      expect(tool?.disabled).toBeFalsy();
      expect(tool?.requires?.met).toBe(true);
    }
    expect(pageOf(me).text).toBe('Remote desktop');
  });

  it.each(['TECHNICIAN', 'custom-1'])('are closed to %s with View alone, and say which permission is missing', role => {
    const me = holding(role, 'REMOTE_SESSIONS_MANAGE');
    const { tools, runScript } = toolsOf(me);
    expect(tools).toHaveLength(6);
    for (const tool of tools) expect(tool).toMatchObject({ disabled: true, requires: NEEDS_MANAGE });
    expect(runScript.disabled).toBe(false);
    expect(pageOf(me).title).toBe('Read-only access to Remote sessions');
  });

  it('are closed without View too, and the page does not call that read-only access', () => {
    const me = holding('custom-1', 'REMOTE_SESSIONS_VIEW', 'REMOTE_SESSIONS_MANAGE');
    for (const tool of toolsOf(me).tools) expect(tool).toMatchObject({ disabled: true, requires: NEEDS_MANAGE });
    expect(pageOf(me).title).toBe('No access to Remote sessions');
  });
});

describe('the remote tools while `/me` is read', () => {
  it('stay enabled in the menu, so none of them flashes disabled', () => {
    for (const tool of toolsOf(null).tools) expect(tool?.disabled).toBeFalsy();
  });
});

describe('the remote tools with roles off', () => {
  it('are offered to everyone, as before roles', () => {
    answerFeatureFlags({ roles: false });
    const me = holding('TECHNICIAN', 'REMOTE_SESSIONS_VIEW', 'REMOTE_SESSIONS_MANAGE');
    for (const tool of toolsOf(me).tools) expect(tool?.disabled).toBeFalsy();
    expect(pageOf(me).text).toBe('Remote desktop');
  });
});
