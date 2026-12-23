/**
 * RBAC (CU-17tkuw6b73x): Add Device for a role with Manage on Devices, whatever it has on Settings; a role without it
 * reads the access message, and the page is not mounted.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NewDeviceLayout from './layout';

const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => (denied.has(permission) ? 'denied' : 'allowed'),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  denied.clear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function render() {
  act(() =>
    root.render(
      <NewDeviceLayout>
        <p>Add Device form</p>
      </NewDeviceLayout>,
    ),
  );
}

describe('NewDeviceLayout', () => {
  it('mounts the page with Manage on Devices, with nothing on Settings', () => {
    denied.add('SETTINGS_VIEW').add('SETTINGS_MANAGE');
    render();
    expect(container.textContent).toBe('Add Device form');
  });

  it('without it shows "Read-only access to Devices" and does not mount the page', () => {
    denied.add('DEVICES_MANAGE');
    render();
    expect(container.textContent).toContain('Read-only access to Devices');
    expect(container.textContent).not.toContain('Add Device form');
  });
});
