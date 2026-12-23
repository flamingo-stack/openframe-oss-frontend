/**
 * An unassigned ticket row's first-assignment picker (RBAC, CU-17tkuw6b73x): without Manage on Tickets the trigger is
 * disabled inside the reason's tooltip box and the assignee list is not read; with Manage it is as it was. Read in the
 * cell, so every table the shared ticket columns draw (the list, a customer's, a device's) gets it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import { UnassignedTicketCell } from './table-assignee-cell';

const probe = vi.hoisted(() => ({ met: true, optionsEnabled: [] as boolean[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: () => ({ met: probe.met, reason: 'Needs Manage on Tickets' }),
}));
vi.mock('../hooks/use-assignee-options', () => ({
  useAssigneeOptions: ({ enabled }: { enabled: boolean }) => {
    probe.optionsEnabled.push(enabled);
    return { options: [], isLoading: false, onSearchChange: vi.fn() };
  },
}));
vi.mock('../hooks/use-assign-ticket', () => ({ useAssignTicket: () => ({ mutate: vi.fn() }) }));

afterEach(() => {
  unmountAll();
  probe.met = true;
  probe.optionsEnabled = [];
});

const trigger = (met: boolean) => {
  probe.met = met;
  const { container } = mount(<UnassignedTicketCell ticketId="t-1" interactive />);
  return container.querySelector<HTMLButtonElement>('button[aria-label="Assign user"]');
};

describe('UnassignedTicketCell', () => {
  it('draws the picker disabled with the reason and reads no assignees without Manage', () => {
    const button = trigger(false);
    expect(button?.matches(':disabled')).toBe(true);
    expect(button?.closest('span[tabindex="0"]')).not.toBeNull();
    expect(probe.optionsEnabled).not.toContain(true);
  });

  it('offers the picker with Manage', () => {
    const button = trigger(true);
    expect(button?.matches(':disabled')).toBe(false);
    expect(button?.closest('span[tabindex="0"]')).toBeNull();
    expect(probe.optionsEnabled).toContain(true);
  });
});
