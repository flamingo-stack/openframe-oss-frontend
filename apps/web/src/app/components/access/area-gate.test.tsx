/**
 * The page gate of an area (RBAC, CU-17tkuw6b73x): an area's pages for someone with its View, an access message for
 * anyone else (never an error), and nothing while the answer is pending, so the page's refused reads are never sent.
 * The gates of the pages the backend keeps to the Owner and Admins (Fleet, MeshCentral) work the same way, with the
 * role's own message.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_ROLE_RESTRICTED_TITLE } from '@/lib/access';
import { AdminRoleGate, AreaGate, RemoteToolsGate } from './area-gate';

const access = vi.hoisted(() => ({
  gate: 'loading' as 'loading' | 'allowed' | 'denied',
  asked: [] as string[],
  role: 'loading' as 'loading' | 'allowed' | 'denied',
  remoteTools: 'loading' as 'loading' | 'open' | 'role' | 'permission',
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
  useAdminRoleGate: () => access.role,
  useRemoteToolsAccess: () => access.remoteTools,
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  access.asked = [];
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function renderGate(gate: typeof access.gate) {
  access.gate = gate;
  act(() =>
    root.render(
      <AreaGate permission="DEVICES_VIEW">
        <p>Devices page</p>
      </AreaGate>,
    ),
  );
}

describe('AreaGate', () => {
  it('mounts nothing while the answer is pending', () => {
    renderGate('loading');
    expect(access.asked).toContain('DEVICES_VIEW');
    expect(container.textContent).toBe('');
  });

  it('shows the area to someone with its View', () => {
    renderGate('allowed');
    expect(container.textContent).toBe('Devices page');
  });

  it('shows an access message naming the area and the level, not the page', () => {
    renderGate('denied');
    expect(container.textContent).not.toContain('Devices page');
    expect(container.querySelector('h1')?.textContent).toBe('No access to Devices');
    expect(container.textContent).toContain('Your role does not include View on Devices. Ask your administrator');
    expect(container.querySelector('a')?.textContent).toBe('Go to home');
  });

  it('on a page that only changes things, tells someone with View that the area is read-only for them', () => {
    access.gate = 'denied';
    act(() =>
      root.render(
        <AreaGate permission="DEVICES_MANAGE">
          <p>Add Device</p>
        </AreaGate>,
      ),
    );
    expect(access.asked).toContain('DEVICES_MANAGE');
    expect(container.textContent).not.toContain('Add Device');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Devices');
    expect(container.textContent).toContain('Your role does not include Manage on Devices.');
  });
});

describe('AdminRoleGate', () => {
  function renderRoleGate(role: typeof access.role) {
    access.role = role;
    act(() =>
      root.render(
        <AdminRoleGate>
          <p>Policy page</p>
        </AdminRoleGate>,
      ),
    );
  }

  it('mounts nothing while the role is pending, then the page for the Owner and Admins', () => {
    renderRoleGate('loading');
    expect(container.textContent).toBe('');
    renderRoleGate('allowed');
    expect(container.textContent).toBe('Policy page');
  });

  it('tells any other role the page is for the Owner and Admins', () => {
    renderRoleGate('denied');
    expect(container.textContent).not.toContain('Policy page');
    expect(container.querySelector('h1')?.textContent).toBe(ADMIN_ROLE_RESTRICTED_TITLE);
    expect(container.querySelector('a')?.textContent).toBe('Go to home');
  });
});

describe('RemoteToolsGate', () => {
  function renderToolsGate(remoteTools: typeof access.remoteTools) {
    access.remoteTools = remoteTools;
    act(() =>
      root.render(
        <RemoteToolsGate>
          <p>Remote desktop</p>
        </RemoteToolsGate>,
      ),
    );
  }

  it('mounts nothing while pending, so no tunnel is opened, then the page once open', () => {
    renderToolsGate('loading');
    expect(container.textContent).toBe('');
    renderToolsGate('open');
    expect(container.textContent).toBe('Remote desktop');
  });

  it('names the role for a role outside the Owner and Admins', () => {
    renderToolsGate('role');
    expect(container.textContent).not.toContain('Remote desktop');
    expect(container.querySelector('h1')?.textContent).toBe(ADMIN_ROLE_RESTRICTED_TITLE);
  });

  it('names Remote sessions Manage for an Admin role without it', () => {
    renderToolsGate('permission');
    expect(container.textContent).not.toContain('Remote desktop');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Remote sessions');
    expect(container.textContent).toContain('Your role does not include');
  });
});
