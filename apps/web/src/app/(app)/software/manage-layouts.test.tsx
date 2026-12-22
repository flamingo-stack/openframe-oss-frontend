/**
 * RBAC (CU-17tkuw6b73x): the Software pages that only change things (Install and Update Software, which write their
 * draft bundle on mount; Adopt; a title's Auto-update settings; an OS update policy's form) need Manage on Software. A
 * role with only View reads "Read-only access to Software", and the page is not mounted.
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdoptSoftwareLayout from './adopt/layout';
import SoftwareAutoUpdateLayout from './auto-update/layout';
import InstallSoftwareLayout from './install/layout';
import OsPolicyLayout from './os/policy/layout';
import UpdateSoftwareLayout from './update/layout';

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
  ['/software/install', InstallSoftwareLayout],
  ['/software/update', UpdateSoftwareLayout],
  ['/software/adopt', AdoptSoftwareLayout],
  ['/software/auto-update', SoftwareAutoUpdateLayout],
  ['/software/os/policy (and /new)', OsPolicyLayout],
];

describe.each(LAYOUTS)('%s', (_route, Layout) => {
  const render = () =>
    act(() =>
      root.render(
        <Layout>
          <p>Software form</p>
        </Layout>,
      ),
    );

  it('mounts the page for a role with Manage on Software', () => {
    render();
    expect(container.textContent).toBe('Software form');
  });

  it('shows the access message without Manage on Software, and does not mount the page', () => {
    denied.add('SOFTWARE_MANAGE');
    render();
    expect(container.textContent).toContain('Read-only access to Software');
    expect(container.textContent).not.toContain('Software form');
  });
});
