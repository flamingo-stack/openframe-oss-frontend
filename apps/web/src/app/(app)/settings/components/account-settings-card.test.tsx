/**
 * The Settings hub's organization row (RBAC): Edit Organization changes the tenant's settings (`updateTenantInfo`), so
 * it needs Settings Manage; without it the button is drawn disabled with the reason, never hidden. Every customer, which it
 * needs too: `company-limited.test.tsx`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { AccountSettingsCard } from './account-settings-card';

const access = vi.hoisted(() => ({ manage: true, asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => {
    access.asked.push(permission);
    return { met: access.manage, reason: 'Needs Manage on Settings' };
  },
}));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(),
);
vi.mock('../hooks/use-tenant-info', () => ({
  useTenantInfo: () => ({ data: { id: 't-1', name: 'Acme MSP', website: 'acme.example', image: null } }),
  useUpdateTenantInfo: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('./profile-card', () => ({ ProfileCard: () => null }));
vi.mock('./edit-organization-modal', () => ({ EditOrganizationModal: () => null }));

beforeEach(() => {
  access.manage = true;
  access.asked = [];
});

afterEach(unmountAll);

const editButtons = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('button')).filter(
    button => button.textContent === 'Edit Organization' || button.getAttribute('aria-label') === 'Edit Organization',
  );

describe('AccountSettingsCard: Edit Organization', () => {
  it('acts with Settings Manage', () => {
    const { container } = mount(<AccountSettingsCard onEditProfile={() => {}} />);
    expect(access.asked).toContain('SETTINGS_MANAGE');
    expect(editButtons(container).map(button => button.disabled)).toEqual([false, false]);
  });

  it('without it: disabled at both widths, the reason read from the box around each', () => {
    access.manage = false;
    const { container } = mount(<AccountSettingsCard onEditProfile={() => {}} />);
    expect(editButtons(container).map(button => button.disabled)).toEqual([true, true]);
    expect(container.querySelectorAll('span[tabindex="0"]')).toHaveLength(2);
  });
});
