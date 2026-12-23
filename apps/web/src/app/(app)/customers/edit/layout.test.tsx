/**
 * /customers/edit only changes a customer (RBAC, CU-17tkuw6b73x): with View on Customers alone it shows the read-only
 * access message and never mounts the form, so nothing on it sends a write the backend refuses.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import EditCustomerLayout from './layout';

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
    <EditCustomerLayout>
      <p>Edit Customer form</p>
    </EditCustomerLayout>,
  ).container;
}

describe('/customers/edit', () => {
  it('shows the read-only access message without Manage on Customers, not the form', () => {
    const container = render('denied');
    expect(access.asked).toContain('CUSTOMERS_MANAGE');
    expect(container.querySelector('h1')?.textContent).toBe('Read-only access to Customers');
    expect(container.textContent).not.toContain('Edit Customer form');
  });

  it('shows the form with Manage on Customers', () => {
    expect(render('allowed').textContent).toBe('Edit Customer form');
  });
});
