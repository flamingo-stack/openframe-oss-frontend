/**
 * The re-consent notice over the tenant list (RBAC). With roles on, everyone who sees the list reads it (the query
 * needs Cloud tenants View, which the section already asks) and Dismiss needs Manage: without it the button is drawn
 * disabled with the reason, no longer hidden with the notice. With roles off only the Owner and Admins see it, as
 * before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({
  roles: 'on' as 'loading' | 'on' | 'off',
  admin: 'allowed' as 'loading' | 'allowed' | 'denied',
  manage: true,
}));
const dismiss = vi.hoisted(() => vi.fn());

vi.mock('@/app/hooks/use-permission-gate', () => ({
  useRolesGate: () => access.roles,
  usePermissionOrAdminGate: () => access.admin,
  usePermissionRequirement: () => ({ met: access.manage, reason: 'Needs Manage on Cloud tenants' }),
}));
vi.mock('./use-dismiss-consent-announcement', () => ({
  useDismissConsentAnnouncement: () => ({ dismiss, isDismissing: false }),
}));
// The notice's own query answers with a notice; the shared barrel's module-scope tags resolve to nothing.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useRelayEnvironment: () => ({}),
  useLazyLoadQuery: () => ({ directoryConsentAnnouncement: { message: 'Reconnect your tenants to grant access.' } }),
}));

import { ConsentAnnouncementBanner } from './consent-announcement-banner';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.roles = 'on';
  access.admin = 'allowed';
  access.manage = true;
  dismiss.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render() {
  act(() => root.render(<ConsentAnnouncementBanner />));
  return container.querySelector<HTMLButtonElement>('button[aria-label="Dismiss for this workspace"]');
}

describe('ConsentAnnouncementBanner', () => {
  it('roles on, without Cloud tenants Manage: the notice, Dismiss disabled with the reason', () => {
    access.manage = false;
    access.admin = 'denied';
    const button = render();
    expect(container.textContent).toContain('Reconnect your tenants to grant access.');
    expect(button?.disabled).toBe(true);
    expect(button?.parentElement?.getAttribute('tabindex')).toBe('0');
  });

  it('roles on, with it: Dismiss live, as before', () => {
    const button = render();
    expect(button?.disabled).toBe(false);
    act(() => button?.click());
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('roles off: only the Owner and Admins see it', () => {
    access.roles = 'off';
    access.admin = 'denied';
    expect(render()).toBeNull();
    expect(container.textContent).toBe('');

    access.admin = 'allowed';
    expect(render()?.disabled).toBe(false);
  });

  it('draws nothing until the roles gate answers', () => {
    access.roles = 'loading';
    access.admin = 'loading';
    expect(render()).toBeNull();
  });
});
