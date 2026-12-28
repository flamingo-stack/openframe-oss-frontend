/**
 * Configuration Details (RBAC): Enable, Disable and Delete change the tenant's SSO settings, so without Settings Manage
 * they are drawn disabled with the reason; the details themselves stay readable.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { type SsoConfigurationDetails, SsoConfigurationDetailsModal } from './sso-configuration-details-modal';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const DETAILS: SsoConfigurationDetails = {
  provider: 'google',
  displayName: 'Google Workspace',
  isEnabled: true,
  clientId: 'client-id',
  clientSecret: null,
  allowedDomains: ['acme.io'],
};

afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

function open(details: SsoConfigurationDetails, requires?: { met: boolean; reason: string }) {
  const handlers = { onEnable: vi.fn(), onDisableRequest: vi.fn(), onDeleteRequest: vi.fn() };
  mount(
    <SsoConfigurationDetailsModal
      isOpen
      onClose={() => {}}
      details={details}
      isPending={false}
      requires={requires}
      {...handlers}
    />,
  );
  const button = (label: string) =>
    Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === label);
  return { button, handlers };
}

describe('SsoConfigurationDetailsModal', () => {
  it('with Settings Manage: Disable and Delete act', () => {
    const { button, handlers } = open(DETAILS, { met: true, reason: 'Needs Manage on Settings' });
    button('Disable')?.click();
    button('Delete Configuration')?.click();
    expect(handlers.onDisableRequest).toHaveBeenCalledOnce();
    expect(handlers.onDeleteRequest).toHaveBeenCalledOnce();
    expect(document.querySelector('span[tabindex="0"]')).toBeNull();
  });

  it('without it: Disable and Delete are disabled, each in a box that carries the reason', () => {
    const { button, handlers } = open(DETAILS, { met: false, reason: 'Needs Manage on Settings' });
    expect(button('Disable')?.disabled).toBe(true);
    expect(button('Delete Configuration')?.disabled).toBe(true);
    expect(button('Cancel')?.disabled).toBe(false);
    button('Disable')?.click();
    expect(handlers.onDisableRequest).not.toHaveBeenCalled();
    expect(document.querySelectorAll('span[tabindex="0"]')).toHaveLength(2);
  });

  it('without it, on a disabled configuration: Enable is disabled too', () => {
    const { button } = open({ ...DETAILS, isEnabled: false }, { met: false, reason: 'Needs Manage on Settings' });
    expect(button('Enable')?.disabled).toBe(true);
  });
});
