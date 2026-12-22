/**
 * The Users list with no user at all: its empty state's Add Contact (the profiles list). Without Manage on Cloud
 * tenants (RBAC) the button is drawn disabled with the reason; with it, the button opens Add Contact as before.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';

/** The permissions the role lacks (RBAC): none unless a test takes one away. */
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('react-relay', () => ({ graphql: () => ({}), useMutation: () => [() => {}, false] }));

import { UsersRows } from './users-rows';

// The empty state measures the space it fills; jsdom has no ResizeObserver.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

beforeEach(() => denied.clear());
afterEach(unmountAll);

function renderEmpty(onAddContact: () => void) {
  return mount(
    <UsersRows
      list={{ organizationId: undefined, profiles: true, filtered: false }}
      page={{ rows: [], totalCount: 0, filterOptions: { customers: [], statuses: [], licenses: [] }, pager: null }}
      debouncedSearch=""
      selections={{ customer: [], status: [], license: [] }}
      onSelectionsChange={() => {}}
      isPending={false}
      onEmptyChange={() => {}}
      stickyHeaderOffset="0px"
      filtersWindow={{ open: false, onClose: () => {} }}
      onAddContact={onAddContact}
    />,
  );
}

const addContact = (container: HTMLElement) =>
  [...container.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Add Contact');

describe('UsersRows, the empty state', () => {
  it('opens Add Contact from its button', () => {
    const onAddContact = vi.fn();
    const { container } = renderEmpty(onAddContact);
    expect(container.textContent).toContain('No users yet');
    act(() => addContact(container)?.click());
    expect(onAddContact).toHaveBeenCalledTimes(1);
  });

  it('draws Add Contact disabled with the reason without Manage on Cloud tenants', () => {
    denied.add('CLOUD_TENANTS_MANAGE');
    const onAddContact = vi.fn();
    const { container } = renderEmpty(onAddContact);
    const button = addContact(container);
    expect(button?.disabled).toBe(true);
    act(() => button?.click());
    expect(onAddContact).not.toHaveBeenCalled();
    act(() => (button?.parentElement as HTMLElement).focus());
    expect(document.body.textContent).toContain('Needs CLOUD_TENANTS_MANAGE');
  });
});
