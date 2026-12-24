'use client';

import { Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  DataTable,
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
  /** What tells two people of one name apart: "Accountant · ana@acme.com · Added by hand". */
  detail?: string;
  /** Likely or Possible; null for a person a search found with no shared detail. */
  tag?: ReturnType<typeof likelihoodTag>;
  why?: string;
}

const CANDIDATE_COLUMNS = {
  profile: { id: 'profile', header: 'Profile', width: 'flex-[2] min-w-0' },
  match: { id: 'match', header: 'Match', width: 'flex-none content-md:w-32 content-md:shrink-0' },
  why: { id: 'why', header: 'Why', width: 'flex-[2] min-w-0', hideAt: 'md' },
  actions: { id: 'actions', width: 'w-28 shrink-0 flex-none', align: 'right' },
  // The grid only: there every action is a column of its own, so Join leaves the card rows' shared `actions` cell.
  join: { id: 'join', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

type CandidateCell = { row: Row<CandidateRow> };

/** The name over what tells the person from another of that name; a phone, with no Why column, says why here. */
function ProfileCell({ row }: { row: CandidateRow }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{row.name ?? ''}</TruncateText>
      <TruncateText variant="h6" tone="secondary">
        {row.detail ?? ''}
      </TruncateText>
      {row.why && row.why !== EMPTY_VALUE && (
        <div data-loading-optional className="min-w-0 content-md:hidden">
          <TruncateText variant="h6" tone="secondary">
            {row.why}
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

/**
 * The columns. The card rows hold both actions in one last cell; the grid draws a column per action, so there Join
 * Profiles and open are two.
 */
export function candidateColumns(onJoin: (profileId: string) => void, grid: boolean): ColumnDef<CandidateRow>[] {
  const actions: ColumnDef<CandidateRow>[] = grid
    ? [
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
      ]
    : [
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
  return [
    {
      id: CANDIDATE_COLUMNS.profile.id,
      header: CANDIDATE_COLUMNS.profile.header,
      cell: ({ row }: CandidateCell) => <ProfileCell row={row.original} />,
      enableSorting: false,
      size: 420,
      meta: liveColumnMeta(CANDIDATE_COLUMNS.profile, {
        gridSecondLine: true,
        gridCell: ({ row }: CandidateCell) => (
          <DataTable.Cell text={row.original.name ?? ''} secondary={row.original.detail} />
        ),
      }),
    },
    {
      id: CANDIDATE_COLUMNS.match.id,
      header: CANDIDATE_COLUMNS.match.header,
      cell: ({ row }: CandidateCell) => <MatchCell row={row.original} />,
      enableSorting: false,
      size: 130,
      meta: liveColumnMeta(CANDIDATE_COLUMNS.match),
    },
    {
      id: CANDIDATE_COLUMNS.why.id,
      header: CANDIDATE_COLUMNS.why.header,
      cell: ({ row }: CandidateCell) => <TruncateText>{row.original.why ?? ''}</TruncateText>,
      enableSorting: false,
      size: 360,
      meta: liveColumnMeta(CANDIDATE_COLUMNS.why),
    },
    ...actions,
  ];
}
