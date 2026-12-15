'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  FloatingTooltip,
  SquareAvatar,
  StripCard,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { useId, useState } from 'react';
import { graphql, useLazyLoadQuery, usePaginationFragment } from 'react-relay';
import type { possibleDuplicates_list$key } from '@/__generated__/possibleDuplicates_list.graphql';
import type { possibleDuplicatesListPaginationQuery as PaginationQueryType } from '@/__generated__/possibleDuplicatesListPaginationQuery.graphql';
import type { possibleDuplicatesQuery as PossibleDuplicatesQueryType } from '@/__generated__/possibleDuplicatesQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { useListRefreshEpoch } from '@/lib/list-refresh';
import {
  type DuplicatePair,
  type DuplicateProfile,
  duplicatesCountLabel,
  toDuplicatePair,
} from './possible-duplicate-pair';
import { NOT_THE_SAME_PERSON_HINT, NOT_THE_SAME_PERSON_LABEL, useDismissDuplicate } from './use-dismiss-duplicate';

/** Pairs read at once, and added by Show More. */
export const DUPLICATES_PAGE_SIZE = 5;

export const POSSIBLE_DUPLICATES_TITLE = 'Possibly the same person';
export const REVIEW_DUPLICATES_LABEL = 'Review Them';
export const HIDE_DUPLICATES_LABEL = 'Hide';
export const LIKELY_SAME_PERSON_TITLE = 'Likely the same person';

/** The customer's possible duplicates, oldest first (the API's order), with the count the Users tab shows. */
const possibleDuplicatesQuery = graphql`
  query possibleDuplicatesQuery($organizationId: ID!, $first: Int!) {
    ...possibleDuplicates_list @arguments(organizationId: $organizationId, first: $first)
  }
`;

const listFragment = graphql`
  fragment possibleDuplicates_list on Query
  @refetchable(queryName: "possibleDuplicatesListPaginationQuery")
  @argumentDefinitions(
    organizationId: { type: "ID!" }
    first: { type: "Int", defaultValue: 5 }
    after: { type: "String" }
  ) {
    possibleDuplicates(organizationId: $organizationId, first: $first, after: $after)
      @connection(key: "possibleDuplicates_possibleDuplicates") {
      __id
      totalCount
      edges {
        node {
          ...possibleDuplicatePair_pair
        }
      }
    }
  }
`;

interface PossibleDuplicatesProps {
  /** The customer whose Users tab this is: possible duplicates are listed per customer. */
  organizationId: string;
}

/**
 * Possible duplicates on a customer's Users tab (CONTRACT.md 0.12 §1; F130): a line with the count of pairs of a
 * profile from the directory and one made by hand that may be the same person, and Review Them opening the pairs in
 * place. Nothing is drawn while the count is read, or when it is zero: no notice for a new pair either (the task's
 * scope). A failed read shows its own error here, never in place of the list below.
 *
 * TODO(FE question #8, design): the prototype (tabs 1, 2) puts the count in the list's footer and the pairs on a page
 * of their own; until a frame exists the pairs open in place above the list, in the lib's cards.
 */
export function PossibleDuplicates(props: PossibleDuplicatesProps) {
  return (
    <ContentErrorBoundary label="possible-duplicates" message="Couldn't load the possible duplicates.">
      <PossibleDuplicatesLoading {...props} />
    </ContentErrorBoundary>
  );
}

function PossibleDuplicatesLoading(props: PossibleDuplicatesProps) {
  return (
    <LoadingSuspense bare label="Loading possible duplicates">
      <PossibleDuplicatesReader {...props} />
    </LoadingSuspense>
  );
}

/** While the count is read nothing is drawn: a line that may then go would push the list down and back. */
function PossibleDuplicatesReader(props: PossibleDuplicatesProps) {
  if (useLoadingScope()) return null;
  return <PossibleDuplicatesQuery {...props} />;
}

function PossibleDuplicatesQuery({ organizationId }: PossibleDuplicatesProps) {
  const retryKey = useRetryKey();
  // A decision elsewhere on the list (This is a person, Not a person, Unlink) can make or end a pair.
  const listEpoch = useListRefreshEpoch('directoryUsers');
  const data = useLazyLoadQuery<PossibleDuplicatesQueryType>(
    possibleDuplicatesQuery,
    { organizationId, first: DUPLICATES_PAGE_SIZE },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${listEpoch}` },
  );
  const {
    data: list,
    loadNext,
    hasNext,
    isLoadingNext,
  } = usePaginationFragment<PaginationQueryType, possibleDuplicates_list$key>(listFragment, data);
  const { __id: connectionId, totalCount, edges } = list.possibleDuplicates;
  if (totalCount === 0 || edges.length === 0) return null;
  return (
    <PossibleDuplicatesBlock
      connectionId={connectionId}
      totalCount={totalCount}
      pairs={edges.map(edge => toDuplicatePair(edge.node))}
      hasMore={hasNext}
      loadingMore={isLoadingNext}
      onShowMore={() => loadNext(DUPLICATES_PAGE_SIZE)}
    />
  );
}

interface PossibleDuplicatesBlockProps {
  connectionId: string;
  totalCount: number;
  pairs: readonly DuplicatePair[];
  hasMore: boolean;
  loadingMore: boolean;
  onShowMore: () => void;
}

function PossibleDuplicatesBlock({
  connectionId,
  totalCount,
  pairs,
  hasMore,
  loadingMore,
  onShowMore,
}: PossibleDuplicatesBlockProps) {
  const [open, setOpen] = useState(false);
  const { dismiss, dismissingId } = useDismissDuplicate(connectionId);
  const titleId = useId();
  const listId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-[var(--spacing-system-s)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-s)] content-md:p-[var(--spacing-system-m)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-[var(--spacing-system-s)]">
        <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
          <UsersIcon size={24} className="shrink-0 text-ods-text-secondary" />
          <div className="flex min-w-0 flex-col">
            <h3 id={titleId} className="text-ods-text-primary text-h4">
              {POSSIBLE_DUPLICATES_TITLE}
            </h3>
            <p className="text-ods-text-secondary text-h6">{duplicatesCountLabel(totalCount)}</p>
          </div>
        </div>
        <Button variant="outline" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
          {open ? HIDE_DUPLICATES_LABEL : REVIEW_DUPLICATES_LABEL}
        </Button>
      </div>
      {open && (
        <div id={listId} className="flex flex-col gap-[var(--spacing-system-s)]">
          <ul className="flex flex-col gap-[var(--spacing-system-s)]">
            {pairs.map(pair => (
              <li key={pair.id}>
                <DuplicatePairCard pair={pair} dismissing={dismissingId === pair.id} onDismiss={() => dismiss(pair)} />
              </li>
            ))}
          </ul>
          {hasMore && (
            <Button variant="outline" className="self-start" loading={loadingMore} onClick={onShowMore}>
              Show More
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

interface DuplicatePairCardProps {
  pair: DuplicatePair;
  dismissing: boolean;
  onDismiss: () => void;
}

/**
 * One pair: the keys that agree, the profile from the directory over the one made by hand, and Not the Same Person.
 *
 * TODO(17tkuw6e7w1): Join opens the join preview (`joinPreview`, `joinProfiles`), in the Link accounts ticket. Until
 * then a pair has only Not the Same Person.
 */
function DuplicatePairCard({ pair, dismissing, onDismiss }: DuplicatePairCardProps) {
  return (
    <StripCard title={LIKELY_SAME_PERSON_TITLE} caption={pair.reasons} titleAs="h4" density="roomy">
      <div className="flex flex-col gap-[var(--spacing-system-s)]">
        <DuplicateProfileLine profile={pair.synced} />
        <DuplicateProfileLine profile={pair.handMade} />
        <div className="flex flex-wrap justify-end gap-[var(--spacing-system-xs)]">
          <FloatingTooltip content={NOT_THE_SAME_PERSON_HINT} side="top" triggerClassName="flex">
            <Button variant="outline" loading={dismissing} disabled={dismissing} onClick={onDismiss}>
              {NOT_THE_SAME_PERSON_LABEL}
            </Button>
          </FloatingTooltip>
        </div>
      </div>
    </StripCard>
  );
}

function DuplicateProfileLine({ profile }: { profile: DuplicateProfile }) {
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-s)]">
      <SquareAvatar alt={profile.name} fallback={profile.name} size="sm" variant="round" />
      <div className="flex min-w-0 flex-col">
        <Link href={profile.href} className="truncate text-ods-text-primary text-h5 hover:text-ods-accent">
          {profile.name}
        </Link>
        {profile.line && <span className="truncate text-ods-text-secondary text-h6">{profile.line}</span>}
        <span className="truncate text-ods-text-secondary text-h6">{profile.origin}</span>
      </div>
    </div>
  );
}
