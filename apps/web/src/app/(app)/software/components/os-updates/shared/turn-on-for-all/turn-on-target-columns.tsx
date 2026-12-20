import type { ColumnDef, Row } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { ValueText } from '@/app/components/shared/value-text';
import { pluralize } from '@/lib/pluralize';
import { productTypeLabel } from '../os-update-presentation';
import { type TurnOnTarget, targetName } from './turn-on-targets';

/** The action's name: the devices modal's button and the preview's confirm button. */
export const TURN_ON_FOR_ALL_LABEL = 'Turn On for All';

/** A loading row (`loadingPlaceholderRows`) holds an id only: every cell reads its target as possibly absent. */
const isRead = (target: TurnOnTarget) => target.addedDeviceCount != null;

/** The preview's table: the policy, its device type and how many devices join it. */
export const TURN_ON_TARGET_COLUMNS: ColumnDef<TurnOnTarget>[] = [
  {
    id: 'policy',
    header: 'Policy',
    cell: ({ row }: { row: Row<TurnOnTarget> }) => (
      <ValueText value={isRead(row.original) ? targetName(row.original) : null} />
    ),
    meta: { width: 'flex-1 min-w-0' },
  },
  {
    id: 'type',
    header: 'Type',
    cell: ({ row }: { row: Row<TurnOnTarget> }) => (
      <ValueText
        value={productTypeLabel(row.original.osUpdatePolicy?.osProductType ?? row.original.newPolicy?.osProductType)}
      />
    ),
    meta: { width: 'w-[140px]' },
  },
  {
    id: 'devices',
    header: 'Devices',
    cell: ({ row }: { row: Row<TurnOnTarget> }) => (
      <ValueText value={isRead(row.original) ? `+${pluralize(row.original.addedDeviceCount, 'device')}` : null} />
    ),
    meta: { width: 'w-[140px]' },
  },
];

export const turnOnTargetRowId = (target: TurnOnTarget) =>
  target.osUpdatePolicy?.id ?? `new:${target.newPolicy?.name ?? ''}`;
