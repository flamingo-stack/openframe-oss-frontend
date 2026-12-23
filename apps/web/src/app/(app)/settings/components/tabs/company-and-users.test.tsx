/**
 * The Employees page's Add Users needs Users and roles Manage (RBAC): without it the page action is drawn disabled
 * with the reason; with it, it opens the invite modal as before. The tables and the modal are stubs.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';

const access = vi.hoisted(() => ({ manage: true, asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => {
    access.asked.push(permission);
    return { met: access.manage, reason: 'Needs Manage on Users and roles' };
  },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/employees',
  useSearchParams: () => new URLSearchParams(),
}));
// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
}));
vi.mock('../employees/users-list-table', () => ({ UsersListTable: () => null }));
vi.mock('../employees/invitations-list-table', () => ({ InvitationsListTable: () => null }));
vi.mock('../add-users-modal', () => ({
  AddUsersModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>the invite modal</p> : null),
}));

import { CompanyAndUsersTab } from './company-and-users';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.manage = true;
  access.asked = [];
  stubLayoutApis();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const addUsers = () =>
  [...container.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Add Users');

describe('Employees page Add Users (Users and roles Manage)', () => {
  it('without it: disabled, the invite modal does not open', () => {
    access.manage = false;
    act(() => root.render(<CompanyAndUsersTab />));
    expect(access.asked).toContain('USERS_AND_ROLES_MANAGE');
    expect(addUsers()?.disabled).toBe(true);
    act(() => addUsers()?.click());
    expect(container.textContent).not.toContain('the invite modal');
  });

  it('with it: opens the invite modal, as before', () => {
    act(() => root.render(<CompanyAndUsersTab />));
    expect(addUsers()?.disabled).toBe(false);
    act(() => addUsers()?.click());
    expect(container.textContent).toContain('the invite modal');
  });
});
