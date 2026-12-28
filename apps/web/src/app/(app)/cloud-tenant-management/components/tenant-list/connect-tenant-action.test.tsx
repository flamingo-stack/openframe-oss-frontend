/**
 * Connecting a tenant needs Cloud tenants Manage (RBAC). The list's split button carries the requirement and disables
 * its new-tab arrow with it (the lib's mobile "…" menu row keeps `iconAction` live otherwise); the empty list's button
 * is disabled with the reason on a focusable box around it. Met, both are as before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const REASON = 'Needs Manage on Cloud tenants';
const access = vi.hoisted(() => ({ met: true, asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => {
    access.asked.push(permission);
    return { met: access.met, reason: 'Needs Manage on Cloud tenants' };
  },
}));

import { ConnectTenantButton, connectTenantAction } from './connect-tenant-action';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.met = true;
  access.asked = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('connectTenantAction (the list page action)', () => {
  it('unmet: carries the requirement and disables the new-tab arrow with it', () => {
    const unmet = { met: false, reason: REASON };
    const action = connectTenantAction(unmet);
    expect(action.requires).toBe(unmet);
    expect(action.iconAction?.disabled).toBe(true);
  });

  it('met: both halves live, links as before', () => {
    const action = connectTenantAction({ met: true, reason: REASON });
    expect(action.iconAction?.disabled).toBe(false);
    expect(action.href).toBe('/cloud-tenant-management/new');
    expect(action.iconAction?.href).toBe('/cloud-tenant-management/new');
    expect(action.iconAction?.openInNewTab).toBe(true);
  });
});

describe('ConnectTenantButton (the empty list)', () => {
  const link = () => [...container.querySelectorAll('a')].find(a => a.textContent?.trim() === 'Connect Tenant');

  it('without Cloud tenants Manage: disabled, inside the focusable reason box', () => {
    access.met = false;
    act(() => root.render(<ConnectTenantButton />));
    expect(access.asked).toContain('CLOUD_TENANTS_MANAGE');
    expect(link()?.getAttribute('aria-disabled')).toBe('true');
    expect(link()?.parentElement?.getAttribute('tabindex')).toBe('0');
  });

  it('with it: the live link to the connect page', () => {
    act(() => root.render(<ConnectTenantButton />));
    expect(link()?.getAttribute('aria-disabled')).toBeNull();
    expect(link()?.getAttribute('href')).toBe('/cloud-tenant-management/new');
    expect(link()?.parentElement?.getAttribute('tabindex')).toBeNull();
  });
});
