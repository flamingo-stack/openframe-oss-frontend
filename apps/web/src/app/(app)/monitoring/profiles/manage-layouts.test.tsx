/**
 * RBAC (CU-17tkuw6b73x): a configuration profile's new and edit pages only change things and need Manage on Devices. A
 * role with only View reads "Read-only access to Devices", and the page is not mounted.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import EditMdmProfileLayout from './edit/layout';
import NewMdmProfileLayout from './new/layout';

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

const LAYOUTS: Array<[string, (props: { children: ReactNode }) => ReactNode]> = [
  ['/monitoring/profiles/new', NewMdmProfileLayout],
  ['/monitoring/profiles/edit', EditMdmProfileLayout],
];

describe.each(LAYOUTS)('%s', (_route, Layout) => {
  const render = () =>
    act(() =>
      root.render(
        <Layout>
          <p>Profile form</p>
        </Layout>,
      ),
    );

  it('mounts the page for a role with Manage on Devices', () => {
    render();
    expect(container.textContent).toBe('Profile form');
  });

  it('shows the access message without Manage on Devices, and does not mount the page', () => {
    denied.add('DEVICES_MANAGE');
    render();
    expect(container.textContent).toContain('Read-only access to Devices');
    expect(container.textContent).not.toContain('Profile form');
  });
});
