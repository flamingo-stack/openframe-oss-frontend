'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useDataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useMemo } from 'react';
import { graphql, readInlineData, useLazyLoadQuery } from 'react-relay';
import type { joinCandidatesTable_candidate$key } from '@/__generated__/joinCandidatesTable_candidate.graphql';
import type { joinCandidatesTableQuery as CandidatesQueryType } from '@/__generated__/joinCandidatesTableQuery.graphql';
import { ContentErrorBoundary, SectionLoadError, useRetryKey } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import type { CandidateRow, CandidatesLayout } from './join-candidates-columns';
import { likelihoodTag, matchReasonsText } from './join-presentation';

/**
 * The people at this person's customers who may be the same person (CONTRACT.md 0.12 §1 `joinCandidates`): the API's
 * hints without a search, or at most six people a search finds.
 */
// The variable is `personId`, not `profileId`: the gateway's WAF answers 502 to a request whose variables hold a
// `profileId` key (seen on tenant-5017-50, 16 Dec 2026).
const joinCandidatesTableQuery = graphql`
  query joinCandidatesTableQuery($personId: ID!, $search: String, $list: Boolean!) {
    joinCandidates(profileId: $personId, search: $search) @include(if: $list) {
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
      phones {
        number
      }
    }
  }
`;

function toCandidateRow(ref: joinCandidatesTable_candidate$key): CandidateRow {
  const { profile, likelihood, reasons } = readInlineData(candidateFragment, ref);
  return {
    id: profile.id,
    name: profile.displayName,
    tag: likelihoodTag(likelihood),
    why: matchReasonsText(reasons) || EMPTY_VALUE,
    email: profile.email || EMPTY_VALUE,
    // The first one is the Users list's Phone column too.
    phone: profile.phones[0]?.number || EMPTY_VALUE,
    jobTitle: profile.jobTitle || EMPTY_VALUE,
  };
}

const getRowId = (row: CandidateRow) => row.id;

/**
 * Rows the table draws while it is read: the hints are at most 20 and a search at most 6, and a person usually has one
 * or two, so this is the typical count rather than a page.
 */
const CANDIDATE_SKELETON_ROWS = 2;

function CandidatesTable({
  rows,
  layout,
  onJoin,
}: {
  /** Null while they are read. */
  rows: readonly CandidateRow[] | null;
  layout: CandidatesLayout;
  onJoin: (profileId: string) => void;
}) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid(layout.storageKey);
  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<CandidateRow>(CANDIDATE_SKELETON_ROWS) : null),
    [loading],
  );
  const table = useDataTable<CandidateRow>({
    data: placeholderRows ?? ((rows ?? []) as CandidateRow[]),
    columns: layout.columns(onJoin, tableGrid.layout === 'grid'),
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
  /** The table the found people are listed in. */
  layout: CandidatesLayout;
  /** What stands in the table's place when no one is found. */
  empty: ReactNode;
  /** Join Profiles with the candidate of this id. */
  onJoin: (profileId: string) => void;
}

function CandidatesQuery({ personId, search, layout, empty, onJoin }: JoinCandidatesProps) {
  const retryKey = useRetryKey();
  // A candidate someone else joined meanwhile leaves the list: the join that found it out marks the users changed.
  const changed = useListRefreshEpoch('directoryUsers');
  const { joinCandidates } = useLazyLoadQuery<CandidatesQueryType>(
    joinCandidatesTableQuery,
    { personId, search, list: true },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${changed}` },
  );
  const rows = useMemo(() => (joinCandidates ?? []).map(toCandidateRow), [joinCandidates]);
  return rows.length === 0 ? empty : <CandidatesTable rows={rows} layout={layout} onJoin={onJoin} />;
}

/** In a loading scope the table draws its loading rows; out of it, the read. */
function CandidatesReader(props: JoinCandidatesProps) {
  if (useLoadingScope()) return <CandidatesTable rows={null} layout={props.layout} onJoin={props.onJoin} />;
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
export function JoinCandidates({
  errorMessage,
  onRetry,
  ...props
}: JoinCandidatesProps & {
  errorMessage: string;
  /** Ran with Retry, for a page that reads the same answer (`useSuggestions`). */
  onRetry?: () => void;
}) {
  return (
    <ContentErrorBoundary
      resetKey={`${props.personId}:${props.search ?? ''}`}
      onRetry={onRetry}
      fallback={retry => <SectionLoadError message={errorMessage} onRetry={retry} />}
    >
      <CandidatesLoader {...props} />
    </ContentErrorBoundary>
  );
}

/**
 * Whether the API has no one to suggest for this person (4.4); false until it answers. For the page's own line, which
 * `PageLayout` takes as a plain string, so it cannot sit behind the table's boundary. It reads the answer the table
 * reads: Relay sends the two identical requests as one.
 */
export function useSuggestions(personId: string) {
  const { data, refetch } = useNonSuspendingQuery<CandidatesQueryType>(joinCandidatesTableQuery, {
    personId,
    search: null,
    list: true,
  });
  return {
    none: data.joinCandidates?.length === 0,
    /** Asks again after a failure: the table's own Retry does not reach this read. */
    retry: () => void refetch().catch(() => undefined),
  };
}
