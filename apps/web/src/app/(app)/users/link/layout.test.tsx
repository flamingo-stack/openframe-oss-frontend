/**
 * RBAC (CU-17tkuw6b73x): Link Accounts only joins people, so the route needs Manage on Cloud tenants. With View only
 * the access message stands in its place and the page is not mounted, so nothing on it sends a refused write.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LinkAccountsLayout from './layout';

const access = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied', asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.asked = [];
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

function render(gate: typeof access.gate) {
  access.gate = gate;
  act(() =>
    root.render(
      <LinkAccountsLayout>
        <p>Link Accounts page</p>
      </LinkAccountsLayout>,
    ),
  );
}

describe('LinkAccountsLayout', () => {
  it('shows the read-only message, and not the page, to a role without Manage on Cloud tenants', () => {
    render('denied');
    expect(access.asked).toEqual(['CLOUD_TENANTS_MANAGE']);
    expect(container.textContent).not.toContain('Link Accounts page');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Cloud tenants');
  });

  it('mounts the page for a role with it', () => {
    render('allowed');
    expect(container.textContent).toBe('Link Accounts page');
  });
});
