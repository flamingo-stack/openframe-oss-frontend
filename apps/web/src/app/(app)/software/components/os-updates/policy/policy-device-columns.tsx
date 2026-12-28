import type { ColumnDef } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { ValueText } from '@/app/components/shared/value-text';
import type { PolicyDevice } from './policy-device';

/** Current Policy (design P2): the policy a device leaves when this one takes it. */
export const POLICY_DEVICE_COLUMNS: ColumnDef<PolicyDevice>[] = [
  {
    id: 'currentPolicy',
    header: 'CURRENT POLICY',
    cell: ({ row }) => <ValueText value={row.original.currentPolicy?.name} />,
    enableSorting: false,
    size: 220,
    meta: { label: 'Current Policy', width: 'w-[200px]', hideAt: 'lg' },
  },
];

/** The picker's own columns the design leaves out: without Status, Current Policy fits beside the rest. */
export const POLICY_PICKER_HIDDEN_COLUMNS = ['status'];
