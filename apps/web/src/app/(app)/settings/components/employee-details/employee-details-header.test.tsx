/**
 * An employee's page, its header breadcrumbs (CU-17tkuw6dnq7): the Employees page above it, named as that page titles
 * itself, whether the user is read yet or not.
 */

import { useHandColumnBack } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { employeeDetailsHeader_user$key } from '@/__generated__/employeeDetailsHeader_user.graphql';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

type Back = { label?: string; onClick: () => void } | undefined;
interface MenuItem {
  id: string;
  label: string;
  disabled?: boolean;
  requires?: { met: boolean; reason: string };
  onClick: () => void;
}
type MenuGroup = { items: MenuItem[] };

/** The signed-in person (RBAC), whether roles are drawn, and the menus the header handed its title block. */
const seen = vi.hoisted(() => ({
  manage: true,
  roles: 'off' as 'off' | 'on',
  isOwner: false,
  menus: vi.fn<(menuActions: MenuGroup[]) => void>(),
  push: vi.fn(),
}));

// Hands its Back and title to the column's header, as the real one does. A declaration, not imported in the
// factories: the lib's navigation module imports its own `components/ui`.
function TitleBlockMock({
  title,
  backButton,
  menuActions,
}: {
  title?: string;
  backButton?: Back;
  menuActions?: MenuGroup[];
}): ReactNode {
  useHandColumnBack(backButton, { title });
  seen.menus(menuActions ?? []);
  return null;
}

vi.mock('@flamingo-stack/openframe-frontend-core', () => ({ TitleBlock: TitleBlockMock }));
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useFragment: (_fragment: unknown, ref: unknown) => ref,
}));
vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({
  useAuthStore: (select: (state: { user: { id: string } }) => unknown) => select({ user: { id: 'me' } }),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: seen.push }) }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useRolesGate: () => seen.roles,
  useCustomerScopeGate: () => seen.roles,
  usePermissionRequirement: (permission: string) => ({
    met: seen.manage,
    reason: permission === 'USERS_AND_ROLES_MANAGE' ? 'Needs Manage on Users and roles' : 'unexpected',
  }),
}));
vi.mock('../delete-account-modal', () => ({ DeleteAccountModal: () => null }));
vi.mock('../edit-profile-modal', () => ({ EditProfileModal: () => null }));
vi.mock('../employees/change-access-modal', () => ({
  ChangeAccessModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>change access</p> : null),
}));
vi.mock('../transfer-ownership-modal', () => ({
  useCanTransferOwnership: () => seen.roles === 'on' && seen.isOwner,
  TransferOwnershipModal: ({ isOpen }: { isOpen: boolean }) => (isOpen ? <p>transfer ownership</p> : null),
}));
vi.mock('./confirm-delete-user-modal', () => ({
  ConfirmDeleteUserModal: ({ isOpen, onDeleted }: { isOpen: boolean; onDeleted?: () => void }) =>
    isOpen ? <button onClick={onDeleted}>delete the person</button> : null,
}));

import { EmployeeDetailsHeader } from './employee-details-header';

const USER = {
  id: 'VXNlcjp1c2VyLTI=',
  firstName: 'Kai',
  lastName: 'Novak',
  email: 'kai@example.test',
  status: 'ACTIVE',
  image: null,
  roles: [],
  canEdit: true,
  canRemove: true,
  reason: null,
} as unknown as employeeDetailsHeader_user$key;

const EMPLOYEES_LEVEL = { label: 'Openframe', href: routes.settings.employees };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  seen.manage = true;
  seen.roles = 'off';
  seen.isOwner = false;
  seen.push.mockClear();
  seen.menus.mockClear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(view: ReactNode) {
  act(() => root.render(<InColumn>{view}</InColumn>));
}

describe('Employee details header breadcrumbs (CU-17tkuw6dnq7)', () => {
  it('the Employees page above the user', () => {
    render(<EmployeeDetailsHeader user={USER} />);
    expect(readCrumbs(container)).toEqual({ title: 'Kai Novak', titleLoading: false, parents: [EMPLOYEES_LEVEL] });
  });

  it('the same level for an id with no user behind it', () => {
    render(<EmployeeDetailsHeader user={null} />);
    expect(readCrumbs(container)).toEqual({ title: 'Employee', titleLoading: false, parents: [EMPLOYEES_LEVEL] });
  });
});

const menu = () => (seen.menus.mock.lastCall?.[0] ?? []).flatMap(group => group.items);
const menuItem = (id: string) => menu().find(item => item.id === id);
const choose = (id: string) => act(() => menuItem(id)?.onClick());
const person = (over: object) => ({ ...(USER as object), ...over }) as never;
const ME = 'VXNlcjptZQ==';

describe('Employee details header, Users and roles Manage (RBAC)', () => {
  it("without it, another user's Delete is disabled with the reason", () => {
    seen.manage = false;
    render(<EmployeeDetailsHeader user={USER} />);
    expect(menuItem('delete')?.requires).toEqual({ met: false, reason: 'Needs Manage on Users and roles' });
  });

  it("with it, another user's Delete acts", () => {
    render(<EmployeeDetailsHeader user={USER} />);
    expect(menuItem('delete')).toMatchObject({ disabled: false, requires: { met: true } });
  });

  it('your own Delete Account needs no area permission', () => {
    seen.manage = false;
    render(<EmployeeDetailsHeader user={person({ id: ME })} />);
    expect(menuItem('delete-account')?.requires).toBeUndefined();
  });
});

describe('Employee details header with roles off: the menu of before', () => {
  it('another user: Delete alone, closed for the owner and for a deleted user', () => {
    render(<EmployeeDetailsHeader user={USER} />);
    expect(menu().map(({ id }) => id)).toEqual(['delete']);
    render(<EmployeeDetailsHeader user={person({ roles: ['OWNER'] })} />);
    expect(menuItem('delete')?.disabled).toBe(true);
    render(<EmployeeDetailsHeader user={person({ status: 'DELETED' })} />);
    expect(menuItem('delete')?.disabled).toBe(true);
  });

  it('your own page: no transfer of the ownership, for the owner too', () => {
    seen.isOwner = true;
    render(<EmployeeDetailsHeader user={person({ id: ME, roles: ['OWNER'] })} />);
    expect(menu().map(({ id }) => id)).toEqual(['edit', 'delete-account']);
  });
});

describe('Employee details header with roles on', () => {
  beforeEach(() => {
    seen.roles = 'on';
  });

  it('another user: their access and Delete, as the backend allows', () => {
    render(<EmployeeDetailsHeader user={USER} />);
    expect(menu().map(({ id, label }) => [id, label])).toEqual([
      ['access', 'Change role and customers'],
      ['delete', 'Delete'],
    ]);
    expect(menu().every(({ requires, disabled }) => requires?.met && !disabled)).toBe(true);
    choose('access');
    expect(container.textContent).toContain('change access');
  });

  it.each([
    ['OWNER', 'The Owner cannot be changed or deleted'],
    ['ABOVE_YOUR_ACCESS', 'This person has more access than you'],
    ['NOT_ACTIVE', 'This person is no longer active'],
    ['A_NEW_ONE', 'You cannot change this person'],
  ])('refused with %s: both rows are closed with the reason', (reason, words) => {
    render(<EmployeeDetailsHeader user={person({ canEdit: false, canRemove: false, reason })} />);
    expect(menuItem('access')?.requires).toEqual({ met: false, reason: words });
    expect(menuItem('delete')?.requires).toEqual({ met: false, reason: words });
  });

  it("the Owner's own page: hands the ownership over, and still deletes the account", () => {
    seen.isOwner = true;
    // What the backend answers the Owner about themselves: neither editable nor removable.
    const owner = { id: ME, roles: ['OWNER'], canEdit: false, canRemove: false, reason: 'SELF' };
    render(<EmployeeDetailsHeader user={person(owner)} />);
    expect(menu().map(({ id }) => id)).toEqual(['edit', 'transfer', 'delete-account']);
    expect(menuItem('delete-account')).toMatchObject({ disabled: false });
    expect(menuItem('delete-account')?.requires).toBeUndefined();
    choose('transfer');
    expect(container.textContent).toContain('transfer ownership');
  });

  it('anyone else on their own page has nothing to hand over', () => {
    render(<EmployeeDetailsHeader user={person({ id: ME, canEdit: false, reason: 'SELF' })} />);
    expect(menu().map(({ id }) => id)).toEqual(['edit', 'delete-account']);
  });

  it('a person deleted from their page: back to the list', () => {
    render(<EmployeeDetailsHeader user={USER} />);
    choose('delete');
    act(() => container.querySelector('button')?.click());
    expect(seen.push).toHaveBeenCalledExactlyOnceWith(routes.settings.employees);
  });
});
