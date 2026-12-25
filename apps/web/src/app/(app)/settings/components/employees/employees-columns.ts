import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';

/**
 * Column layout for the Employees tabs, shared by the users table and the
 * invitations table — see `table-column-layout.ts` for why this module is
 * data-only.
 */
export const EMPLOYEES_COLUMNS = {
  user: { id: 'user', header: 'USER', width: 'w-1/3 content-max-md:flex-[3] content-max-md:min-w-0' },
  roles: { id: 'roles', header: 'ROLE', width: 'w-1/3 content-max-md:flex-[2] content-max-md:min-w-0' },
  status: { id: 'status', header: 'STATUS', width: 'w-1/3', hideAt: 'md' },
  actions: { id: 'actions', width: 'w-12 shrink-0 flex-none', align: 'right', hideAt: 'md' },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right', hideAt: 'md' },
} satisfies Record<string, TableSkeletonColumn>;

/**
 * The same columns while roles are drawn, with the customers after the role. A narrow list keeps the person and the role,
 * which then carries the customers under it.
 */
export const EMPLOYEES_ACCESS_COLUMNS = {
  ...EMPLOYEES_COLUMNS,
  user: { ...EMPLOYEES_COLUMNS.user, width: 'w-[30%] content-max-md:flex-[3] content-max-md:min-w-0' },
  roles: { ...EMPLOYEES_COLUMNS.roles, width: 'w-1/5 content-max-md:flex-[2] content-max-md:min-w-0' },
  customers: { id: 'customers', header: 'CUSTOMERS', width: 'w-1/4', hideAt: 'md' },
  status: { ...EMPLOYEES_COLUMNS.status, width: 'w-1/4' },
} satisfies Record<string, TableSkeletonColumn>;

export const USERS_PAGE_SIZE = 50;

export const INVITATIONS_PAGE_SIZE = 20;
