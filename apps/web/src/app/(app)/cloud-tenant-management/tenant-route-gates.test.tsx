/**
 * The Cloud tenant pages that only change a tenant (RBAC): connecting, editing, reconnecting, deleting and
 * disconnecting one need Cloud tenants Manage, v1 and v2 alike, inside the section's own View gate. Denied, each shows
 * the read-only message and does not mount its page, so the consent link the connect and reconnect pages mint on mount
 * is never asked for.
 */
import { act, type ComponentType, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied', asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
}));

import DeleteTenantLayout from './delete/layout';
import DisconnectTenantLayout from './disconnect/layout';
import EditTenantLayout from './edit/layout';
import NewTenantLayout from './new/layout';
import ReconnectTenantLayout from './reconnect/layout';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.asked = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(Layout: ComponentType<{ children: ReactNode }>, gate: typeof access.gate) {
  access.gate = gate;
  act(() =>
    root.render(
      <Layout>
        <p>the page</p>
      </Layout>,
    ),
  );
  return container.textContent;
}

describe.each([
  ['Connect Tenant (new)', NewTenantLayout],
  ['Edit Integration (edit)', EditTenantLayout],
  ['Reconnect (reconnect)', ReconnectTenantLayout],
  ['Delete connection (delete)', DeleteTenantLayout],
  ['Disconnect (disconnect)', DisconnectTenantLayout],
] as const)('%s', (_, Layout) => {
  it('denied without Cloud tenants Manage: the read-only message, the page not mounted', () => {
    expect(render(Layout, 'denied')).not.toContain('the page');
    expect(access.asked).toContain('CLOUD_TENANTS_MANAGE');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Cloud tenants');
  });

  it('with it: the page', () => {
    expect(render(Layout, 'allowed')).toBe('the page');
  });
});
