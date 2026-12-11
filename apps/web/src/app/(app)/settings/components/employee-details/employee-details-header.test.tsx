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

// Hands its Back and title to the column's header, as the real one does. A declaration, not imported in the
// factories: the lib's navigation module imports its own `components/ui`.
function TitleBlockMock({ title, backButton }: { title?: string; backButton?: Back }): ReactNode {
  useHandColumnBack(backButton, { title });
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
