import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';

/** On a phone the Status cell is its tag alone (Figma 907:31981), sized to it so the name keeps the row. */
const STATUS_PHONE_WIDTH = 'flex-none';

/**
 * Column layout for the Users list (Figma 733:99047), read by the live table — see `table-column-layout.ts` for why
 * this module is data-only.
 */
const USER_COLUMNS = {
  user: { id: 'user', header: 'User', width: 'flex-[2] min-w-0' },
  customer: { id: 'customer', header: 'Customer', width: 'flex-[2] min-w-0', hideAt: 'md' },
  devices: { id: 'devices', header: 'Devices', width: 'flex-1 min-w-0', hideAt: 'lg' },
  status: {
    id: 'status',
    header: 'Status',
    width: `${STATUS_PHONE_WIDTH} content-md:flex-1 content-md:min-w-[7.5rem]`,
  },
  open: { id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/**
 * A customer's Users tab (Figma 733:98943): fixed Devices / Status / Licences columns, the user takes the rest. A
 * tablet keeps Devices and drops Licences (889:52494); a phone keeps the user and the status.
 */
const CUSTOMER_USER_COLUMNS = {
  user: { id: USER_COLUMNS.user.id, header: USER_COLUMNS.user.header, width: 'flex-1 min-w-0' },
  devices: { id: USER_COLUMNS.devices.id, header: USER_COLUMNS.devices.header, width: 'w-40 shrink-0', hideAt: 'md' },
  status: {
    id: USER_COLUMNS.status.id,
    header: USER_COLUMNS.status.header,
    width: `${STATUS_PHONE_WIDTH} content-md:w-36`,
  },
  license: { id: 'license', header: 'Licences', width: 'w-[12.5rem] shrink-0', hideAt: 'lg' },
  open: USER_COLUMNS.open,
} satisfies Record<string, TableSkeletonColumn>;

/**
 * Phone on the profiles list (`client-identity`, CONTRACT.md 0.12 §2, columns per D11): after Status, dropped below
 * `content-lg` as Devices is. No Figma frame (FE questions #2, #8); its own column sets keep Tenant Management's
 * layouts as they are.
 */
const PHONE_COLUMN = {
  id: 'phone',
  header: 'Phone',
  width: 'flex-1 min-w-0',
  hideAt: 'lg',
} satisfies TableSkeletonColumn;
const CUSTOMER_PHONE_COLUMN = { ...PHONE_COLUMN, width: 'w-40 shrink-0' } satisfies TableSkeletonColumn;

/**
 * This is a person on a Left out row (CONTRACT.md 0.12 §1, `markAccountAsPerson`): a button before the open column, in
 * the Left out list only. TODO(FE question #8, design): the prototype (tab 10) draws it as the row's last cell.
 */
const LEFT_OUT_ACTION_COLUMN = {
  id: 'thisIsAPerson',
  width: 'flex-none',
  align: 'right',
} satisfies TableSkeletonColumn;

export { CUSTOMER_PHONE_COLUMN, CUSTOMER_USER_COLUMNS, LEFT_OUT_ACTION_COLUMN, PHONE_COLUMN, USER_COLUMNS };

export const USERS_PAGE_SIZE = 20;
