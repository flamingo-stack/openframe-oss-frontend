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
type MenuGroup = { items: Array<{ id: string; disabled?: boolean; requires?: { met: boolean; reason: string } }> };

/** The signed-in person's Users and roles Manage (RBAC), and the menus the header handed its title block. */
const seen = vi.hoisted(() => ({ manage: true, menus: vi.fn<(menuActions: MenuGroup[]) => void>() }));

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
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({
    met: seen.manage,
    reason: permission === 'USERS_AND_ROLES_MANAGE' ? 'Needs Manage on Users and roles' : 'unexpected',
  }),
}));
vi.mock('../delete-account-modal', () => ({ DeleteAccountModal: () => null }));
vi.mock('../edit-profile-modal', () => ({ EditProfileModal: () => null }));
vi.mock('./confirm-delete-user-modal', () => ({ ConfirmDeleteUserModal: () => null }));

import { EmployeeDetailsHeader } from './employee-details-header';

const USER = {
  id: 'VXNlcjp1c2VyLTI=',
  firstName: 'Kai',
  lastName: 'Novak',
  email: 'kai@example.test',
  status: 'ACTIVE',
  image: null,
  roles: [],
} as unknown as employeeDetailsHeader_user$key;

const EMPLOYEES_LEVEL = { label: 'Openframe', href: routes.settings.employees };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  seen.manage = true;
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

describe('Employee details header, Users and roles Manage (RBAC)', () => {
  const menuItem = (id: string) =>
    (seen.menus.mock.lastCall?.[0] ?? []).flatMap(group => group.items).find(item => item.id === id);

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
    render(<EmployeeDetailsHeader user={{ ...(USER as object), id: 'VXNlcjptZQ==' } as never} />);
    expect(menuItem('delete-account')?.requires).toBeUndefined();
  });
});
