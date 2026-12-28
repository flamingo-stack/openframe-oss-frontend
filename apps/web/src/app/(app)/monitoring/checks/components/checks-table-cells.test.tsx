import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { ActionsCell } from './checks-table-cells';

// Who gets a menu at all: with roles off, the Owner and Admins; with roles on, everyone (`useCheckEditAccess`).
const access = vi.hoisted(() => ({ roles: 'off' as 'off' | 'on', gate: 'allowed' as 'allowed' | 'denied' }));
vi.mock('@/app/hooks/use-permission-gate', async () => ({
  ...(await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
  useRolesGate: () => access.roles,
  usePermissionOrAdminGate: () => access.gate,
}));

beforeEach(() => {
  stubLayoutApis();
  access.roles = 'off';
  access.gate = 'allowed';
});
afterEach(unmountAll);

describe('a check row still being read', () => {
  it.each([false, true])('draws its "…" inert, as every list does (grid %s)', grid => {
    const { container } = mount(<ActionsCell grid={grid} />);

    const buttons = container.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].closest('[inert]')).not.toBeNull();
  });

  it('draws the grid’s bare trigger in its place', () => {
    const { container } = mount(<ActionsCell grid />);

    expect(container.querySelector('button[aria-label="More actions"]')).not.toBeNull();
  });

  it('draws nothing for a reader who will have no menu', () => {
    access.gate = 'denied';
    const { container } = mount(<ActionsCell grid />);

    expect(container.querySelectorAll('button')).toHaveLength(0);
  });

  it('draws it for everyone with roles on: the menu names what is missing', () => {
    access.roles = 'on';
    access.gate = 'denied';
    const { container } = mount(<ActionsCell grid />);

    expect(container.querySelectorAll('button')).toHaveLength(1);
  });
});
