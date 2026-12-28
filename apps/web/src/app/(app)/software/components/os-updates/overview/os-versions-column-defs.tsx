import {
  type ColumnDef,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  Tag,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta } from '@/app/components/shared';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { ValueText } from '@/app/components/shared/value-text';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { parseLocalDate } from '@/lib/graphql-scalars';
import { osVersionLabel } from '../shared/os-update-presentation';
import type { OsVersionRow } from './os-version-row';
import { OS_VERSIONS_COLUMNS as COLUMNS } from './os-versions-columns';

function supportEndsLabel(day: string | null): string {
  const date = day ? parseLocalDate(day) : null;
  return date ? formatDate(date) : EMPTY_VALUE;
}

function StatusCell({ ended }: { ended: boolean | null | undefined }) {
  if (useLoadingScope()) return <Tag label="" size="compact" />;
  if (ended == null) return <span className="text-ods-text-secondary">{EMPTY_VALUE}</span>;
  if (ended) return <Tag label="Out of support" variant="warning" size="compact" />;
  return <span>Supported</span>;
}

// A loading row (`loadingPlaceholderRows`) holds an id only: every cell reads its fields as possibly absent.
const versionLabel = (row: OsVersionRow) => (row.osVersion ? osVersionLabel(row.osVersion) : '');
const openLabel = (row: OsVersionRow) => `Show the devices on ${versionLabel(row)}`;

/** The OS versions columns; the row opens its devices in place (a modal), so ↗ is the open-row button with a click. */
export function buildOsVersionsColumns(onOpen: (row: OsVersionRow) => void): ColumnDef<OsVersionRow>[] {
  return [
    {
      id: COLUMNS.version.id,
      header: COLUMNS.version.header,
      cell: ({ row }: { row: Row<OsVersionRow> }) => <TruncateText>{versionLabel(row.original)}</TruncateText>,
      size: 280,
      meta: liveColumnMeta(COLUMNS.version),
    },
    {
      id: COLUMNS.edition.id,
      header: COLUMNS.edition.header,
      cell: ({ row }: { row: Row<OsVersionRow> }) => <TruncateText>{row.original.edition ?? EMPTY_VALUE}</TruncateText>,
      size: 280,
      meta: liveColumnMeta(COLUMNS.edition),
    },
    {
      id: COLUMNS.devices.id,
      header: COLUMNS.devices.header,
      cell: ({ row }: { row: Row<OsVersionRow> }) => (
        <ValueText value={row.original.deviceCount} skeletonWidth="w-10" />
      ),
      size: 110,
      meta: liveColumnMeta(COLUMNS.devices),
    },
    {
      id: COLUMNS.supportEnds.id,
      header: COLUMNS.supportEnds.header,
      cell: ({ row }: { row: Row<OsVersionRow> }) => (
        <ValueText value={supportEndsLabel(row.original.endOfSupportAt ?? null)} skeletonWidth="w-24" />
      ),
      size: 160,
      meta: liveColumnMeta(COLUMNS.supportEnds),
    },
    {
      id: COLUMNS.status.id,
      header: COLUMNS.status.header,
      cell: ({ row }: { row: Row<OsVersionRow> }) => <StatusCell ended={row.original.supportEnded} />,
      size: 200,
      meta: liveColumnMeta(COLUMNS.status),
    },
    {
      id: COLUMNS.open.id,
      cell: ({ row }: { row: Row<OsVersionRow> }) => (
        <OpenRowButton grid={false} label={openLabel(row.original)} onClick={() => onOpen(row.original)} />
      ),
      size: GRID_ACTION_COLUMN_SIZE,
      enableSorting: false,
      enableHiding: false,
      meta: liveColumnMeta(COLUMNS.open, {
        gridKind: 'action',
        gridCell: ({ row }: { row: Row<OsVersionRow> }) => (
          <OpenRowButton grid label={openLabel(row.original)} onClick={() => onOpen(row.original)} />
        ),
      }),
    },
  ];
}
