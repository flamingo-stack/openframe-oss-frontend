/**
 * A customer's Add Work Time (RBAC, CU-17tkuw6b73x): the entry is the person's own, so it needs Time entries Manage.
 * Without it the button is drawn disabled with the reason, never hidden; with it (and for the Owner and Admins), as
 * before.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { CustomerDetails } from '../../hooks/use-customer-details';
import { CustomerWorktimeTab } from './customer-worktime-tab';

const access = vi.hoisted(() => ({ own: undefined as { met: boolean; reason: string } | undefined }));
vi.mock('@/app/components/shared/work-time-table', () => ({
  WorkTimeTable: () => null,
  useTimeEntryRequirements: () => ({ own: access.own, entryOf: () => undefined }),
}));

const ORGANIZATION = { id: 'T3JnOm9yZy0x', organizationId: 'org-1', name: 'Acme' } as CustomerDetails;

afterEach(() => {
  unmountAll();
  access.own = undefined;
});

function addButton(own: typeof access.own) {
  access.own = own;
  const { container } = mount(<CustomerWorktimeTab organization={ORGANIZATION} />);
  const button = Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Add Work Time');
  if (!button) throw new Error('no Add Work Time');
  return { button, inReasonBox: button.parentElement?.getAttribute('tabindex') === '0' };
}

describe('CustomerWorktimeTab: Add Work Time', () => {
  it('without Time entries Manage: drawn disabled, the reason around it', () => {
    const { button, inReasonBox } = addButton({ met: false, reason: 'Needs Manage on Time entries' });
    expect(button.disabled).toBe(true);
    expect(inReasonBox).toBe(true);
  });

  it('with it, or for the Owner and Admins: as before', () => {
    for (const own of [{ met: true, reason: 'Needs Manage on Time entries' }, undefined]) {
      const { button, inReasonBox } = addButton(own);
      expect(button.disabled).toBe(false);
      expect(inReasonBox).toBe(false);
      unmountAll();
    }
  });
});
