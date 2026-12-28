/**
 * The customer's Devices tab links to that customer's Trash, which came with Tenant Management Phase 2: without
 * `tenant-management-v2` the tab has no Trash action. While the flags are out a SaaS tenant keeps its place (the flag
 * is on there), a self-hosted one has none.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DevicesPanelProps } from '@/app/components/shared';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({ panel: null as DevicesPanelProps | null }));

// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));
vi.mock('@/app/components/shared', async importOriginal => ({
  ...(await importOriginal<object>()),
  DevicesPanel: (props: DevicesPanelProps) => {
    env.panel = props;
    return null;
  },
}));

import { CustomerDevicesTab } from './customer-devices-tab';

let container: HTMLDivElement;
let root: Root;

function render() {
  act(() => root.render(<CustomerDevicesTab organizationId="org-1" />));
  return env.panel as DevicesPanelProps;
}

const flags = (v2: boolean) =>
  useFeatureFlagsStore.getState().setFlags([
    { name: 'tenant-management', enabled: true },
    { name: 'tenant-management-v2', enabled: v2 },
  ]);

describe("a customer's Devices tab", () => {
  beforeEach(() => {
    env.panel = null;
    useFeatureFlagsStore.getState().reset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.__ENV = { NODE_ENV: 'test' };
  });

  it("links to the customer's own Trash with tenant-management-v2 on", () => {
    flags(true);
    expect(render().trashHref).toBe('/devices/trash?organizationId=org-1');
  });

  it("offers no Trash with tenant-management-v2 off, as main's tab", () => {
    flags(false);
    const panel = render();
    expect(panel.trashHref).toBeUndefined();
    expect(panel.lockedFilters).toEqual({ organizationIds: ['org-1'] });
  });

  it('keeps the Trash on SaaS while the flags are out, and offers none self-hosted', () => {
    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
    expect(render().trashHref).toBe('/devices/trash?organizationId=org-1');

    window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'oss-tenant' };
    act(() => root.render(null));
    expect(render().trashHref).toBeUndefined();
  });

  it("keeps its params under the devices prefix, apart from the page's and the other tabs' keys", () => {
    flags(true);
    expect(render().paramPrefix).toBe('devices');
  });
});
