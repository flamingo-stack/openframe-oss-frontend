'use client';

import { Link01Icon, UserXmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  GRID_MIN_WIDTH,
  type Row,
  SquareAvatar,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { routes } from '@/lib/routes';
import { JOIN_PROFILES_TITLE } from '../link-accounts/join-texts';
import { ProfileActionButton } from '../profile-action-button';
import type { DuplicatePair, DuplicateProfile } from './possible-duplicate-pair';
import { NOT_THE_SAME_PERSON_LABEL } from './use-dismiss-duplicate';

/** A row as its cells read it; every field but `id` is absent on a loading row. */
export type DuplicateRow = Pick<DuplicatePair, 'id'> & Partial<DuplicatePair>;

type DuplicateCell = { row: Row<DuplicateRow> };

/** What a row's two actions do, and what they need (RBAC). */
export interface DuplicateActions {
  onDismiss: (pair: DuplicatePair) => void;
  onJoin: (pair: DuplicatePair) => void;
  requires?: ActionRequirement;
}

const COLUMNS = {
  synced: { id: 'synced', header: 'From Directory', width: 'flex-[2] min-w-0' },
  syncedEmail: { id: 'syncedEmail', header: 'Directory Email', width: 'flex-[2] min-w-0' },
  handMade: { id: 'handMade', header: 'Added by Hand', width: 'flex-[2] min-w-0', hideAt: 'md' },
  handMadeEmail: { id: 'handMadeEmail', header: 'Email Added by Hand', width: 'flex-[2] min-w-0' },
  matches: { id: 'matches', header: 'What Matches', width: 'flex-1 min-w-0', hideAt: 'lg' },
  found: { id: 'found', header: 'Found', width: 'w-28 shrink-0', hideAt: 'lg' },
  actions: { id: 'actions', width: 'w-28 shrink-0 flex-none', align: 'right' },
  // The grid only: there every action is a column of its own.
  dismiss: { id: 'dismiss', width: 'w-12 shrink-0 flex-none', align: 'right' },
  join: { id: 'join', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

const isRead = (row: DuplicateRow): row is DuplicatePair => row.synced !== undefined;

/** A profile's name, linking to its user page. Plain while it is read. */
function ProfileLink({ profile, children }: { profile: DuplicateProfile | undefined; children: ReactNode }) {
  if (!profile) return children;
  return (
    <Link
      href={routes.users.details(profile.id)}
      data-no-row-click
      className="pointer-events-auto flex min-w-0 flex-1 hover:underline"
    >
      {children}
    </Link>
  );
}

function ProfileGridCell({ profile }: { profile: DuplicateProfile | undefined }) {
  const name = profile?.name ?? '';
  return (
    <ProfileLink profile={profile}>
      <DataTable.Cell leading={{ type: 'avatar', name }} text={name} />
    </ProfileLink>
  );
}

/** The card rows: the name over the address. */
function ProfileCard({ profile }: { profile: DuplicateProfile | undefined }) {
  const loading = useLoadingScope();
  const name = profile?.name ?? '';
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <SquareAvatar alt={name} fallback={name} size="sm" variant="round" loading={loading} />
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <ProfileLink profile={profile}>
          <TruncateText>{name}</TruncateText>
        </ProfileLink>
        <TruncateText variant="h6" tone="secondary">
          {profile ? (profile.email ?? EMPTY_VALUE) : ''}
        </TruncateText>
      </div>
    </div>
  );
}

/**
 * The height of a card row, for the table: a phone's row holds both profiles (`PairCell`), so it is as tall as they are;
 * from `content-md` it is the design's 80px.
 */
export const DUPLICATE_CARD_HEIGHT_CLASS = 'h-auto content-md:h-20';

/** A phone has one profile column: both profiles are in it, the one from the directory first. */
function PairCell({ row }: { row: DuplicateRow }) {
  return (
    <div className="flex min-w-0 flex-col gap-[var(--spacing-system-xs)] py-[var(--spacing-system-s)] content-md:py-0">
      <ProfileCard profile={row.synced} />
      <div className="content-md:hidden">
        <ProfileCard profile={row.handMade} />
      </div>
    </div>
  );
}

const emailText = (profile: DuplicateProfile | undefined) => (profile ? (profile.email ?? EMPTY_VALUE) : '');

function pairName({ synced, handMade }: DuplicateRow): string | undefined {
  if (!synced || !handMade) return undefined;
  return `${synced.name} and ${handMade.name}`;
}

function DismissButton({ row, actions, grid }: { row: DuplicateRow; actions: DuplicateActions; grid?: boolean }) {
  return (
    <ProfileActionButton
      grid={grid}
      label={NOT_THE_SAME_PERSON_LABEL}
      name={pairName(row)}
      icon={<UserXmarkIcon className="h-5 w-5" />}
      requires={actions.requires}
      onClick={() => isRead(row) && actions.onDismiss(row)}
    />
  );
}

function JoinButton({ row, actions, grid }: { row: DuplicateRow; actions: DuplicateActions; grid?: boolean }) {
  return (
    <ProfileActionButton
      grid={grid}
      label={JOIN_PROFILES_TITLE}
      name={pairName(row)}
      icon={<Link01Icon className="h-5 w-5" />}
      requires={actions.requires}
      onClick={() => isRead(row) && actions.onJoin(row)}
    />
  );
}

/** Both layouts' text columns: what the pair shares, and when it was found. */
function factColumns(): ColumnDef<DuplicateRow>[] {
  return [
    {
      id: COLUMNS.matches.id,
      header: COLUMNS.matches.header,
      cell: ({ row }: DuplicateCell) => <TruncateText>{row.original.matches ?? ''}</TruncateText>,
      enableSorting: false,
      size: 180,
      meta: liveColumnMeta(COLUMNS.matches, { label: 'What matches' }),
    },
    {
      id: COLUMNS.found.id,
      header: COLUMNS.found.header,
      cell: ({ row: { original } }: DuplicateCell) => (
        <TruncateText>{original.foundAt ? formatRelativeTime(original.foundAt) : ''}</TruncateText>
      ),
      enableSorting: false,
      size: 130,
      meta: liveColumnMeta(COLUMNS.found),
    },
  ];
}

function gridColumns(actions: DuplicateActions): ColumnDef<DuplicateRow>[] {
  const profile = (key: 'synced' | 'handMade', label: string): ColumnDef<DuplicateRow> => ({
    id: COLUMNS[key].id,
    header: COLUMNS[key].header,
    cell: ({ row }: DuplicateCell) => <ProfileGridCell profile={row.original[key]} />,
    enableSorting: false,
    size: 220,
    minSize: GRID_MIN_WIDTH.media,
    meta: liveColumnMeta(COLUMNS[key], { label }),
  });
  const email = (key: 'synced' | 'handMade', column: TableSkeletonColumn, label: string): ColumnDef<DuplicateRow> => ({
    id: column.id,
    header: column.header,
    cell: ({ row }: DuplicateCell) => <TruncateText>{emailText(row.original[key])}</TruncateText>,
    enableSorting: false,
    size: 240,
    meta: liveColumnMeta(column, { label }),
  });
  const action = (column: TableSkeletonColumn, button: (row: DuplicateRow) => ReactNode): ColumnDef<DuplicateRow> => ({
    id: column.id,
    cell: ({ row }: DuplicateCell) => button(row.original),
    enableSorting: false,
    enableHiding: false,
    size: GRID_ACTION_COLUMN_SIZE,
    meta: liveColumnMeta(column, {
      gridKind: 'action',
      gridCell: ({ row }: DuplicateCell) => button(row.original),
    }),
  });
  return [
    profile('synced', 'From directory'),
    email('synced', COLUMNS.syncedEmail, 'Directory email'),
    profile('handMade', 'Added by hand'),
    email('handMade', COLUMNS.handMadeEmail, 'Email added by hand'),
    ...factColumns(),
    action(COLUMNS.dismiss, row => <DismissButton grid row={row} actions={actions} />),
    action(COLUMNS.join, row => <JoinButton grid row={row} actions={actions} />),
  ];
}

/** The card rows: an address is the second line under its name, and both actions share the last cell. */
function cardColumns(actions: DuplicateActions): ColumnDef<DuplicateRow>[] {
  return [
    {
      id: COLUMNS.synced.id,
      header: COLUMNS.synced.header,
      cell: ({ row }: DuplicateCell) => <PairCell row={row.original} />,
      enableSorting: false,
      meta: liveColumnMeta(COLUMNS.synced),
    },
    {
      id: COLUMNS.handMade.id,
      header: COLUMNS.handMade.header,
      cell: ({ row }: DuplicateCell) => <ProfileCard profile={row.original.handMade} />,
      enableSorting: false,
      meta: liveColumnMeta(COLUMNS.handMade),
    },
    ...factColumns(),
    {
      id: COLUMNS.actions.id,
      cell: ({ row }: DuplicateCell) => (
        <div className="flex items-center justify-end gap-[var(--spacing-system-xs)]">
          <DismissButton row={row.original} actions={actions} />
          <JoinButton row={row.original} actions={actions} />
        </div>
      ),
      enableSorting: false,
      meta: liveColumnMeta(COLUMNS.actions),
    },
  ];
}

/** The columns of the pairs (Figma "IAM" 2.2): six and an action each in the grid, fewer in the card rows. */
export function duplicateColumns(actions: DuplicateActions, grid: boolean): ColumnDef<DuplicateRow>[] {
  return grid ? gridColumns(actions) : cardColumns(actions);
}
