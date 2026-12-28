'use client';

import { Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  Tag,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { routes } from '@/lib/routes';
import { ProfileActionButton } from '../profile-action-button';
import type { likelihoodTag } from './join-presentation';
import { JOIN_PROFILES_TITLE } from './join-texts';

/** A row as its cells read it; every field but `id` is absent on a loading row. */
export interface CandidateRow {
  id: string;
  name?: string;
  /** Likely or Possible, and what the two share. */
  tag?: ReturnType<typeof likelihoodTag>;
  why?: string;
  email?: string;
  phone?: string;
  jobTitle?: string;
}

const CANDIDATE_COLUMNS = {
  profile: { id: 'profile', header: 'Profile', width: 'flex-[2] min-w-0' },
  match: { id: 'match', header: 'Match', width: 'flex-none content-md:w-32 content-md:shrink-0' },
  why: { id: 'why', header: 'Why', width: 'flex-[2] min-w-0', hideAt: 'md' },
  email: { id: 'email', header: 'Email', width: 'flex-[2] min-w-0', hideAt: 'md' },
  phone: { id: 'phone', header: 'Phone', width: 'flex-1 min-w-0', hideAt: 'md' },
  jobTitle: { id: 'jobTitle', header: 'Job Title', width: 'flex-1 min-w-0', hideAt: 'lg' },
  actions: { id: 'actions', width: 'w-28 shrink-0 flex-none', align: 'right' },
  // The grid only: there every action is a column of its own, so Join leaves the card rows' shared `actions` cell.
  join: { id: 'join', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

type CandidateCell = { row: Row<CandidateRow> };

/** The name; on a phone, where the next columns are hidden, the first of them is under it. */
function ProfileCell({ name, under }: { name: string | undefined; under: string | undefined }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{name ?? ''}</TruncateText>
      {under && under !== EMPTY_VALUE && (
        <div data-loading-optional className="min-w-0 content-md:hidden">
          <TruncateText variant="h6" tone="secondary">
            {under}
          </TruncateText>
        </div>
      )}
    </div>
  );
}

function MatchCell({ row }: { row: CandidateRow }) {
  if (row.tag === null) return <TruncateText>{EMPTY_VALUE}</TruncateText>;
  return (
    <Tag
      label={row.tag?.label ?? 'Likely'}
      variant={row.tag?.variant ?? 'grey'}
      loading={row.tag === undefined}
      className="w-fit"
    />
  );
}

const openLabel = (row: CandidateRow) => `Open ${row.name ?? 'the profile'} in new tab`;

function JoinButton({ row, onJoin, grid }: { row: CandidateRow; onJoin: (profileId: string) => void; grid?: boolean }) {
  return (
    <ProfileActionButton
      grid={grid}
      label={JOIN_PROFILES_TITLE}
      name={row.name}
      icon={<Link01Icon className="h-5 w-5" />}
      onClick={() => onJoin(row.id)}
    />
  );
}

/** Join Profiles and open: one cell of the card rows, a column each in the grid. */
function actionColumns(onJoin: (profileId: string) => void, grid: boolean): ColumnDef<CandidateRow>[] {
  if (!grid) {
    return [
      {
        id: CANDIDATE_COLUMNS.actions.id,
        cell: ({ row }: CandidateCell) => (
          <div className="flex items-center justify-end gap-[var(--spacing-system-xs)]">
            <JoinButton row={row.original} onJoin={onJoin} />
            <OpenRowButton
              label={openLabel(row.original)}
              onClick={openInNewTab(routes.users.details(row.original.id))}
            />
          </div>
        ),
        enableSorting: false,
        meta: liveColumnMeta(CANDIDATE_COLUMNS.actions),
      },
    ];
  }
  return [
    {
      id: CANDIDATE_COLUMNS.join.id,
      cell: ({ row }: CandidateCell) => <JoinButton row={row.original} onJoin={onJoin} grid />,
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      enableHiding: false,
      meta: liveColumnMeta(CANDIDATE_COLUMNS.join, {
        gridKind: 'action',
        gridCell: ({ row }: CandidateCell) => <JoinButton row={row.original} onJoin={onJoin} grid />,
      }),
    },
    openRowColumn<CandidateRow>(CANDIDATE_COLUMNS.actions, row => ({
      label: openLabel(row),
      href: routes.users.details(row.id),
    })),
  ];
}

function profileColumn(under: 'why' | 'email', size: number): ColumnDef<CandidateRow> {
  return {
    id: CANDIDATE_COLUMNS.profile.id,
    header: CANDIDATE_COLUMNS.profile.header,
    cell: ({ row }: CandidateCell) => <ProfileCell name={row.original.name} under={row.original[under]} />,
    enableSorting: false,
    size,
    meta: liveColumnMeta(CANDIDATE_COLUMNS.profile, {
      gridCell: ({ row }: CandidateCell) => <TruncateText>{row.original.name ?? ''}</TruncateText>,
    }),
  };
}

function textColumn(key: 'why' | 'email' | 'phone' | 'jobTitle', size: number): ColumnDef<CandidateRow> {
  return {
    id: CANDIDATE_COLUMNS[key].id,
    header: CANDIDATE_COLUMNS[key].header,
    cell: ({ row }: CandidateCell) => <TruncateText>{row.original[key] ?? ''}</TruncateText>,
    enableSorting: false,
    size,
    meta: liveColumnMeta(CANDIDATE_COLUMNS[key]),
  };
}

/** The API's suggestions (4.1): how likely each is the same person, and why. */
function suggestionColumns(onJoin: (profileId: string) => void, grid: boolean): ColumnDef<CandidateRow>[] {
  return [
    profileColumn('why', 280),
    {
      id: CANDIDATE_COLUMNS.match.id,
      header: CANDIDATE_COLUMNS.match.header,
      cell: ({ row }: CandidateCell) => <MatchCell row={row.original} />,
      enableSorting: false,
      size: 130,
      meta: liveColumnMeta(CANDIDATE_COLUMNS.match),
    },
    textColumn('why', 480),
    ...actionColumns(onJoin, grid),
  ];
}

/** The people a search finds (4.5): there may be nothing they share, so the columns say who each one is. */
function searchColumns(onJoin: (profileId: string) => void, grid: boolean): ColumnDef<CandidateRow>[] {
  return [
    profileColumn('email', 220),
    // Two profiles can differ only after the @, so there is room for an `…onmicrosoft.com` address.
    textColumn('email', 390),
    textColumn('phone', 180),
    textColumn('jobTitle', 200),
    ...actionColumns(onJoin, grid),
  ];
}

/** A candidates table: its columns, and the key its layout is saved under. */
export interface CandidatesLayout {
  storageKey: string;
  columns: (onJoin: (profileId: string) => void, grid: boolean) => ColumnDef<CandidateRow>[];
}

export const SUGGESTIONS_LAYOUT: CandidatesLayout = { storageKey: 'join-candidates', columns: suggestionColumns };
export const SEARCH_LAYOUT: CandidatesLayout = { storageKey: 'join-candidates-search', columns: searchColumns };
