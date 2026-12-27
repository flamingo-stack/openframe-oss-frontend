import { Link01Icon, XmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  Tag,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared';
import { ValueGridCell } from '@/app/components/shared/value-grid-cell';
import { ProfileActionButton } from '../profile-action-button';
import { LINK_ACCOUNTS_LABEL, type LinkedAccountRow } from './linked-accounts-rows';
import { UNLINK_LABEL, type UnlinkTarget } from './use-unlink-account';

const LINKED_ACCOUNT_COLUMNS = {
  directory: { id: 'directory', header: 'Directory', width: 'flex-[1.5] min-w-0' },
  signsInAs: { id: 'signsInAs', header: 'Signs In As', width: 'flex-[1.5] min-w-0', hideAt: 'md' },
  howLinked: { id: 'howLinked', header: 'How Linked', width: 'flex-1 min-w-0', hideAt: 'lg' },
  status: { id: 'status', header: 'Status', width: 'flex-none content-md:w-36 content-md:shrink-0' },
  linkedOn: { id: 'linkedOn', header: 'Linked On', width: 'flex-1 min-w-0', hideAt: 'lg' },
  action: { id: 'action', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

type LinkedAccountCell = { row: Row<LinkedAccountRow> };

/** The directory; a phone, with no column for it, has the sign-in name under it. */
function DirectoryCell({ row }: { row: LinkedAccountRow }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{row.directory ?? ''}</TruncateText>
      <div data-loading-optional className="min-w-0 content-md:hidden">
        <TruncateText variant="h6" tone="secondary">
          {row.signsInAs ?? ''}
        </TruncateText>
      </div>
    </div>
  );
}

const NotLinkedTag = () => <Tag label="Not linked" variant="grey" className="w-fit" />;

function StatusCell({ row }: { row: LinkedAccountRow }) {
  if (row.status === null) return <NotLinkedTag />;
  return <TruncateText tone="secondary">{row.status ?? ''}</TruncateText>;
}

export interface LinkedAccountActions {
  onUnlink: (target: UnlinkTarget) => void;
  /** An unlink is on its way. */
  unlinking: boolean;
  onLink: () => void;
  /** What both need (Manage on Cloud tenants, RBAC): unmet, the icon is disabled and its tooltip says why. */
  requires: ActionRequirement;
}

function ActionCell({ row, actions, grid }: { row: LinkedAccountRow; actions: LinkedAccountActions; grid?: boolean }) {
  const { action } = row;
  if (action === null) return null;
  if (action?.kind === 'link') {
    return (
      <ProfileActionButton
        grid={grid}
        label={LINK_ACCOUNTS_LABEL}
        name={row.directory}
        icon={<Link01Icon className="h-5 w-5" />}
        onClick={actions.onLink}
        requires={actions.requires}
      />
    );
  }
  return (
    <ProfileActionButton
      grid={grid}
      label={UNLINK_LABEL}
      name={action?.target.signInName ?? row.directory}
      icon={<XmarkIcon className="h-5 w-5" />}
      onClick={() => {
        if (action) actions.onUnlink(action.target);
      }}
      requires={actions.requires}
      loading={actions.unlinking}
    />
  );
}

/** The Linked Accounts table's columns (Figma IAM, 3.2, 3.9, 7.2). */
export function linkedAccountColumns(actions: LinkedAccountActions): ColumnDef<LinkedAccountRow>[] {
  return [
    {
      id: LINKED_ACCOUNT_COLUMNS.directory.id,
      header: LINKED_ACCOUNT_COLUMNS.directory.header,
      cell: ({ row }: LinkedAccountCell) => <DirectoryCell row={row.original} />,
      enableSorting: false,
      size: 300,
      meta: liveColumnMeta(LINKED_ACCOUNT_COLUMNS.directory, {
        gridCell: ({ row }: LinkedAccountCell) => <DataTable.Cell text={row.original.directory ?? ''} />,
      }),
    },
    {
      id: LINKED_ACCOUNT_COLUMNS.signsInAs.id,
      header: LINKED_ACCOUNT_COLUMNS.signsInAs.header,
      cell: ({ row }: LinkedAccountCell) => <TruncateText>{row.original.signsInAs ?? ''}</TruncateText>,
      enableSorting: false,
      size: 240,
      meta: liveColumnMeta(LINKED_ACCOUNT_COLUMNS.signsInAs),
    },
    {
      id: LINKED_ACCOUNT_COLUMNS.howLinked.id,
      header: LINKED_ACCOUNT_COLUMNS.howLinked.header,
      cell: ({ row }: LinkedAccountCell) => <TruncateText>{row.original.howLinked ?? ''}</TruncateText>,
      enableSorting: false,
      size: 130,
      meta: liveColumnMeta(LINKED_ACCOUNT_COLUMNS.howLinked),
    },
    {
      id: LINKED_ACCOUNT_COLUMNS.status.id,
      header: LINKED_ACCOUNT_COLUMNS.status.header,
      cell: ({ row }: LinkedAccountCell) => <StatusCell row={row.original} />,
      enableSorting: false,
      size: 150,
      meta: liveColumnMeta(LINKED_ACCOUNT_COLUMNS.status, {
        gridCell: ({ row }: LinkedAccountCell) =>
          row.original.status === null ? (
            <DataTable.Cell tag={<NotLinkedTag />} />
          ) : (
            <ValueGridCell value={row.original.status} tone="secondary" />
          ),
      }),
    },
    {
      id: LINKED_ACCOUNT_COLUMNS.linkedOn.id,
      header: LINKED_ACCOUNT_COLUMNS.linkedOn.header,
      cell: ({ row }: LinkedAccountCell) => <TruncateText tone="secondary">{row.original.linkedOn ?? ''}</TruncateText>,
      enableSorting: false,
      size: 190,
      meta: liveColumnMeta(LINKED_ACCOUNT_COLUMNS.linkedOn, {
        gridCell: ({ row }: LinkedAccountCell) => <ValueGridCell value={row.original.linkedOn} tone="secondary" />,
      }),
    },
    {
      id: LINKED_ACCOUNT_COLUMNS.action.id,
      cell: ({ row }: LinkedAccountCell) => <ActionCell row={row.original} actions={actions} />,
      enableSorting: false,
      enableHiding: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(LINKED_ACCOUNT_COLUMNS.action, {
        gridKind: 'action',
        gridCell: ({ row }: LinkedAccountCell) => <ActionCell row={row.original} actions={actions} grid />,
      }),
    },
  ];
}
