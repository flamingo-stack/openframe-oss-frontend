/**
 * Link (a directory record to an OpenFrame device) asks for what the backend's `linkDirectoryDevice` checks: Manage on
 * Cloud tenants, not Manage on Devices (RBAC, CU-17tkuw6b73x).
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The permissions the role lacks (RBAC): none unless a test takes one away. */
const denied = vi.hoisted(() => new Set<string>());

vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
// Radix measures an open tooltip's trigger; jsdom has no ResizeObserver.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import { UserDeviceLinkButton } from './user-device-link-button';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  denied.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function linkButton(): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>('button[aria-label="Link Laptop"]');
  if (!button) throw new Error('no Link button');
  return button;
}

describe('UserDeviceLinkButton', () => {
  it('is disabled without Manage on Cloud tenants', () => {
    denied.add('CLOUD_TENANTS_MANAGE');
    act(() => root.render(<UserDeviceLinkButton name="Laptop" onClick={vi.fn()} />));
    expect(linkButton().disabled).toBe(true);
  });

  it('opens with Manage on Cloud tenants, also without Manage on Devices', () => {
    denied.add('DEVICES_MANAGE');
    const onClick = vi.fn();
    act(() => root.render(<UserDeviceLinkButton name="Laptop" onClick={onClick} />));
    expect(linkButton().disabled).toBe(false);
    act(() => linkButton().click());
    expect(onClick).toHaveBeenCalledOnce();
  });
});
