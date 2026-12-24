'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { Link01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  Tag,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useMemo } from 'react';
import { graphql, readInlineData, useLazyLoadQuery } from 'react-relay';
import type { joinCandidatesTable_candidate$key } from '@/__generated__/joinCandidatesTable_candidate.graphql';
import type { joinCandidatesTableQuery as CandidatesQueryType } from '@/__generated__/joinCandidatesTableQuery.graphql';
import {
  ContentErrorBoundary,
  liveColumnMeta,
  SectionLoadError,
  type TableSkeletonColumn,
  useRetryKey,
} from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { routes } from '@/lib/routes';
import { ProfileActionButton } from '../profile-action-button';
import { likelihoodTag, matchReasonsText, profileOriginLabel } from './join-presentation';
import { JOIN_PROFILES_TITLE } from './join-texts';

/**
 * The people at this person's customers who may be the same person (CONTRACT.md 0.12 §1 `joinCandidates`): the API's
 * hints without a search, or at most six people a search finds.
 */
// The variable is `personId`, not `profileId`: the gateway's WAF answers 502 to a request whose variables hold a
// `profileId` key (seen on tenant-5017-50, 16 Dec 2026).
const joinCandidatesTableQuery = graphql`
  query joinCandidatesTableQuery($personId: ID!, $search: String) {
    joinCandidates(profileId: $personId, search: $search) {
      ...joinCandidatesTable_candidate
    }
  }
`;

const candidateFragment = graphql`
  fragment joinCandidatesTable_candidate on JoinCandidate @inline {
    likelihood
    reasons
    profile {
      id
      displayName
      jobTitle
      email
      createdBy
    }
  }
`;

/** A row as its cells read it; every field but `id` is absent on a loading row. */
interface CandidateRow {
  id: string;
  name?: string;
  /** What tells two people of one name apart: "Accountant · ana@acme.com · Added by hand". */
  detail?: string;
  /** Likely or Possible; null for a person a search found with no shared detail. */
  tag?: ReturnType<typeof likelihoodTag>;
  why?: string;
}

function toCandidateRow(ref: joinCandidatesTable_candidate$key): CandidateRow {
  const { profile, likelihood, reasons } = readInlineData(candidateFragment, ref);
  return {
    id: profile.id,
    name: profile.displayName,
    detail: [profile.jobTitle, profile.email, profileOriginLabel(profile.createdBy)].filter(Boolean).join(' · '),
    tag: likelihoodTag(likelihood),
    why: matchReasonsText(reasons) || EMPTY_VALUE,
  };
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
function candidateColumns(onJoin: (profileId: string) => void, grid: boolean): ColumnDef<CandidateRow>[] {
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

const getRowId = (row: CandidateRow) => row.id;

/**
 * Rows the table draws while it is read: the hints are at most 20 and a search at most 6, and a person usually has one
 * or two, so this is the typical count rather than a page.
 */
const CANDIDATE_SKELETON_ROWS = 2;

function CandidatesTable({
  rows,
  onJoin,
}: {
  /** Null while they are read. */
  rows: readonly CandidateRow[] | null;
  onJoin: (profileId: string) => void;
}) {
  const loading = useLoadingScope();
  // One saved layout for the hints and the search under them: the same table, asked two ways.
  const tableGrid = useTableGrid('join-candidates');
  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<CandidateRow>(CANDIDATE_SKELETON_ROWS) : null),
    [loading],
  );
  const table = useDataTable<CandidateRow>({
    data: placeholderRows ?? ((rows ?? []) as CandidateRow[]),
    columns: candidateColumns(onJoin, tableGrid.layout === 'grid'),
    getRowId,
    enableSorting: false,
  });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      skeletonRows={CANDIDATE_SKELETON_ROWS}
      loadingCells={loading}
      itemName="result"
    />
  );
}

interface JoinCandidatesProps {
  /** The person the page is of. */
  personId: string;
  /** What to search for, or null for the API's hints. */
  search: string | null;
  /** What stands in the table's place when no one is found. */
  empty: ReactNode;
  /** Join Profiles with the candidate of this id. */
  onJoin: (profileId: string) => void;
}

function CandidatesQuery({ personId, search, empty, onJoin }: JoinCandidatesProps) {
  const retryKey = useRetryKey();
  // A candidate someone else joined meanwhile leaves the list: the join that found it out marks the users changed.
  const changed = useListRefreshEpoch('directoryUsers');
  const { joinCandidates } = useLazyLoadQuery<CandidatesQueryType>(
    joinCandidatesTableQuery,
    { personId, search },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  const rows = useMemo(() => joinCandidates.map(toCandidateRow), [joinCandidates]);
  return rows.length === 0 ? empty : <CandidatesTable rows={rows} onJoin={onJoin} />;
}

/** In a loading scope the table draws its loading rows; out of it, the read. */
function CandidatesReader(props: JoinCandidatesProps) {
  if (useLoadingScope()) return <CandidatesTable rows={null} onJoin={props.onJoin} />;
  return <CandidatesQuery {...props} />;
}

function CandidatesLoader(props: JoinCandidatesProps) {
  return (
    <LoadingSuspense label="Loading profiles">
      <CandidatesReader {...props} />
    </LoadingSuspense>
  );
}

/** The candidates table (Figma "IAM" 4.1, 4.5), with a failed read of its own: the rest of the page stays. */
export function JoinCandidates({ errorMessage, ...props }: JoinCandidatesProps & { errorMessage: string }) {
  return (
    <ContentErrorBoundary
      resetKey={`${props.personId}:${props.search ?? ''}`}
      fallback={retry => <SectionLoadError message={errorMessage} onRetry={retry} />}
    >
      <CandidatesLoader {...props} />
    </ContentErrorBoundary>
  );
}
