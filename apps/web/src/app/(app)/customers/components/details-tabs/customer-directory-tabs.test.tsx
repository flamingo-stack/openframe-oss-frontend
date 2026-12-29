/**
 * Customer → Users and Customer → Groups read on their own. A failed read must cost the tab, drawn as its own error
 * with a retry under the tab's title, never reach the route boundary that replaces the whole customer page.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const views = vi.hoisted(() => ({ fail: true }));

function FailingView() {
  if (views.fail) throw new Error('directoryUsers failed');
  return <div>rows</div>;
}

// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));
vi.mock('@/app/(app)/users/components/users-list/users-view', () => ({ UsersView: FailingView }));
vi.mock('@/app/(app)/users/components/groups-list/groups-view', () => ({ GroupsView: FailingView }));

import type { CustomerDetails } from '../../hooks/use-customer-details';
import { CustomerGroupsTab } from './customer-groups-tab';
import { getCustomerTabComponent } from './customer-tabs';
import { CustomerUsersTab } from './customer-users-tab';

let container: HTMLDivElement;
let root: Root;

describe('Customer → Users and Groups failures', () => {
  beforeEach(() => {
    views.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it.each([
    ['Users', CustomerUsersTab, "Couldn't load the users."],
    ['Groups', CustomerGroupsTab, "Couldn't load the groups."],
  ])('keeps a failed %s read inside the tab, with a retry', (title, Tab, message) => {
    act(() => root.render(<Tab organizationId="org-1" />));
    expect(container.textContent).toContain(title);
    expect(container.textContent).toContain(message);

    views.fail = false;
    const retry = [...container.querySelectorAll('button')].find(button => /try again/i.test(button.textContent ?? ''));
    expect(retry).toBeDefined();
    act(() => retry?.click());
    expect(container.textContent).toContain('rows');
  });
});

describe('an archived customer’s Users and Groups (CU-17tkuw6h6c2)', () => {
  beforeEach(() => {
    stubLayoutApis();
    // The API refuses both lists for a customer that is not active: drawing the list at all is the failure.
    views.fail = true;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  const open = (tab: string, status: string) => {
    const Tab = getCustomerTabComponent(tab);
    const organization = { organizationId: 'org-1', status } as CustomerDetails;
    act(() => root.render(Tab && <Tab organizationId="org-1" organization={organization} />));
  };

  it.each([
    ['users', 'No users'],
    ['user-groups', 'No groups'],
  ])('draws a plain state on %s and does not read the list', (tab, title) => {
    open(tab, 'ARCHIVED');
    expect(container.textContent).toContain(title);
    expect(container.textContent).toContain('archived');
    expect(container.querySelector('button')).toBeNull();
  });

  it.each(['users', 'user-groups'])('reads the list on %s once the customer is restored', tab => {
    views.fail = false;
    open(tab, 'ARCHIVED');
    expect(container.textContent).not.toContain('rows');
    open(tab, 'ACTIVE');
    expect(container.textContent).toContain('rows');
  });
});
