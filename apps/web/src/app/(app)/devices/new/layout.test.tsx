/**
 * RBAC (CU-17tkuw6b73x): Add Device for a role with Manage on Devices and on Settings (the registration secret); a role
 * without either reads the access message, and the page is not mounted.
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
  it('mounts the page for a role with both permissions', () => {
    render();
    expect(container.textContent).toBe('Add Device form');
  });

  it.each([
    ['DEVICES_MANAGE', 'Read-only access to Devices'],
    ['SETTINGS_MANAGE', 'Read-only access to Settings'],
  ])('without %s shows "%s" and does not mount the page', (permission, title) => {
    denied.add(permission);
    render();
    expect(container.textContent).toContain(title);
    expect(container.textContent).not.toContain('Add Device form');
  });
});
