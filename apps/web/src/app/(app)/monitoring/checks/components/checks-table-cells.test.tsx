import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { ActionsCell } from './checks-table-cells';

const adminGate = vi.hoisted(() => ({ current: 'admin' as 'admin' | 'not-admin' | 'loading' }));
vi.mock('@/app/hooks/use-admin-gate', () => ({ useAdminGate: () => adminGate.current }));

beforeEach(() => {
  stubLayoutApis();
  adminGate.current = 'admin';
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
    adminGate.current = 'not-admin';
    const { container } = mount(<ActionsCell grid />);

    expect(container.querySelectorAll('button')).toHaveLength(0);
  });
});
