/**
 * /tickets/new (and its `?edit=` mode) only creates or changes a ticket (RBAC, CU-17tkuw6b73x): with View on Tickets
 * alone it shows the read-only access message and never mounts the page, so nothing on it sends a write the backend
 * refuses.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import NewTicketLayout from './layout';

const access = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied', asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
}));

afterEach(() => {
  unmountAll();
  access.asked = [];
});

function render(gate: typeof access.gate) {
  access.gate = gate;
  return mount(
    <NewTicketLayout>
      <p>Ticket form</p>
    </NewTicketLayout>,
  ).container;
}

describe('/tickets/new', () => {
  it('shows the read-only access message without Manage on Tickets, not the page', () => {
    const container = render('denied');
    expect(access.asked).toContain('TICKETS_MANAGE');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Tickets');
    expect(container.textContent).not.toContain('Ticket form');
  });

  it('shows the page with Manage on Tickets', () => {
    expect(render('allowed').textContent).toBe('Ticket form');
  });
});
