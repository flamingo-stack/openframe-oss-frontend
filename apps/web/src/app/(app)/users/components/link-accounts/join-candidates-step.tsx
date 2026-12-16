'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Button,
  LoadingItems,
  SearchInput,
  Tag,
  TruncateText,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useDebounce } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useDeferredValue, useState } from 'react';
import { graphql, useFragment, useLazyLoadQuery } from 'react-relay';
import type { joinCandidatesStep_candidate$key } from '@/__generated__/joinCandidatesStep_candidate.graphql';
import type { joinCandidatesStepQuery as CandidatesQueryType } from '@/__generated__/joinCandidatesStepQuery.graphql';
import { ContentErrorBoundary, SectionLoadError, useRetryKey } from '@/app/components/shared';
import { candidateSearch, likelihoodTag, matchReasonsText, profileOriginLabel } from './join-presentation';

/**
 * Step 1 of Link accounts (CONTRACT.md 0.12 §1 `joinCandidates`; F44, F45, F124, F126, F135): the people at this
 * person's customers who may be the same person, each with its reasons, Likely or Possible, and where the profile
 * came from; then "Someone else?", a search from two characters, at most six people at the same customers.
 */
// The variable is `personId`, not `profileId`: the gateway's WAF answers 502 to a request whose variables hold a
// `profileId` key (seen on tenant-5017-50, 16 Dec 2026).
const joinCandidatesStepQuery = graphql`
  query joinCandidatesStepQuery($personId: ID!, $search: String) {
    joinCandidates(profileId: $personId, search: $search) {
      profile {
        id
      }
      ...joinCandidatesStep_candidate
    }
  }
`;

const joinCandidateFragment = graphql`
  fragment joinCandidatesStep_candidate on JoinCandidate {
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

const ROW_CLASSES =
  'flex flex-col gap-[var(--spacing-system-xs)] p-[var(--spacing-system-m)] content-md:flex-row content-md:items-center';
const LIST_CLASSES = 'flex flex-col divide-y divide-ods-border rounded-md border border-ods-border bg-ods-card';

/**
 * Rows the list draws while it is read: the hints are at most 20 and a search at most 6, and a person usually has one
 * or two, so this is the typical count rather than a page.
 */
const CANDIDATE_SKELETON_ROWS = 2;

/** One row as the list draws it. */
interface CandidateRowData {
  id: string;
  name: string;
  facts: string;
  origin: string;
  tag: ReturnType<typeof likelihoodTag>;
  why: string;
}

/** A candidate: who, where the profile came from, why it may be this person, and the pick. Null: a row being read. */
function CandidateRowView({
  row,
  pickLabel,
  onPick,
}: {
  row: CandidateRowData | null;
  pickLabel: string;
  onPick: (profileId: string) => void;
}) {
  const loading = useLoadingScope() || row === null;
  return (
    <li className={ROW_CLASSES} data-loading-item>
      <div className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-xxs)]">
        <TruncateText loading={loading}>{row?.name ?? ''}</TruncateText>
        <TruncateText variant="h6" tone="secondary" loading={loading}>
          {row?.origin ?? ''}
        </TruncateText>
        {row?.facts && (
          <span data-loading-optional className="truncate text-ods-text-secondary text-h6">
            {row.facts}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[var(--spacing-system-xxs)]">
        {row?.tag && (
          <span data-loading-optional className="self-start">
            <Tag label={row.tag.label} variant={row.tag.variant} />
          </span>
        )}
        <TruncateText variant="h6" tone="secondary" loading={loading}>
          {row ? row.why || 'Found by search, no shared detail' : ''}
        </TruncateText>
      </div>
      <Button
        variant="outline"
        className="shrink-0"
        disabled={loading}
        aria-label={row ? `${pickLabel}: ${row.name}` : pickLabel}
        onClick={() => row && onPick(row.id)}
      >
        {pickLabel}
      </Button>
    </li>
  );
}

function CandidateRow({
  candidate: candidateKey,
  pickLabel,
  onPick,
}: {
  candidate: joinCandidatesStep_candidate$key;
  pickLabel: string;
  onPick: (profileId: string) => void;
}) {
  const { likelihood, reasons, profile } = useFragment(joinCandidateFragment, candidateKey);
  const row: CandidateRowData = {
    id: profile.id,
    name: profile.displayName,
    facts: [profile.jobTitle, profile.email].filter(Boolean).join(' · '),
    origin: profileOriginLabel(profile.createdBy),
    tag: likelihoodTag(likelihood),
    why: matchReasonsText(reasons),
  };
  return <CandidateRowView row={row} pickLabel={pickLabel} onPick={onPick} />;
}

interface CandidateListProps {
  profileId: string;
  search: string | null;
  /** What a list with no one in it says. */
  empty: string;
  pickLabel: string;
  onPick: (profileId: string) => void;
}

function CandidateList({ profileId, search, empty, pickLabel, onPick }: CandidateListProps) {
  const retryKey = useRetryKey();
  const { joinCandidates } = useLazyLoadQuery<CandidatesQueryType>(
    joinCandidatesStepQuery,
    { personId: profileId, search },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  if (joinCandidates.length === 0) {
    return <p className="p-[var(--spacing-system-m)] text-center text-ods-text-secondary text-h6">{empty}</p>;
  }
  return (
    <ul className={LIST_CLASSES}>
      {joinCandidates.map(candidate => (
        <CandidateRow key={candidate.profile.id} candidate={candidate} pickLabel={pickLabel} onPick={onPick} />
      ))}
    </ul>
  );
}

/** In a loading scope the list draws its rows' loading form; out of it, the read. */
function CandidateListBody(props: CandidateListProps) {
  if (useLoadingScope()) {
    return (
      <ul className={LIST_CLASSES}>
        <LoadingItems count={CANDIDATE_SKELETON_ROWS}>
          {() => <CandidateRowView row={null} pickLabel={props.pickLabel} onPick={props.onPick} />}
        </LoadingItems>
      </ul>
    );
  }
  return <CandidateList {...props} />;
}

function CandidateListLoader(props: CandidateListProps) {
  return (
    <LoadingSuspense label="Loading people">
      <CandidateListBody {...props} />
    </LoadingSuspense>
  );
}

function CandidateListIsland({ errorMessage, ...props }: CandidateListProps & { errorMessage: string }) {
  return (
    <ContentErrorBoundary
      resetKey={`${props.profileId}:${props.search ?? ''}`}
      fallback={retry => <SectionLoadError message={errorMessage} onRetry={retry} />}
    >
      <CandidateListLoader {...props} />
    </ContentErrorBoundary>
  );
}

export function JoinCandidatesStep({
  profileId,
  firstName,
  onPick,
}: {
  profileId: string;
  /** The person's first name: "This Is Ana" on each row. */
  firstName: string;
  onPick: (otherId: string) => void;
}) {
  const [input, setInput] = useState('');
  const debounced = useDebounce(input, 300);
  // A new search re-suspends the list: deferred, it keeps the last answer until the next one lands.
  const search = useDeferredValue(candidateSearch(debounced));
  const pickLabel = `This Is ${firstName}`;

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <section className="flex flex-col gap-[var(--spacing-system-s)]">
        <h2 className="text-ods-text-primary text-h4">{`Who else may be ${firstName}`}</h2>
        <p className="text-ods-text-secondary text-h6">
          People at the same customers who share a detail with this profile. These are hints, not matches: you decide,
          and the join is recorded with your name.
        </p>
        <CandidateListIsland
          profileId={profileId}
          search={null}
          empty={`No one else looks like ${firstName}. You can still pick a profile by hand below.`}
          errorMessage="Couldn't read who else may be this person."
          pickLabel={pickLabel}
          onPick={onPick}
        />
      </section>
      <section className="flex flex-col gap-[var(--spacing-system-s)]">
        <h2 className="text-ods-text-primary text-h4">Someone else?</h2>
        <p className="text-ods-text-secondary text-h6">
          Search by name or email among the people at the same customers.
        </p>
        <SearchInput
          value={input}
          onChange={setInput}
          placeholder="Search by name or email"
          showDropdown={false}
          aria-label="Search for someone else"
        />
        {search ? (
          <CandidateListIsland
            profileId={profileId}
            search={search}
            empty="No one at the same customers matches."
            errorMessage="Couldn't search for people."
            pickLabel={pickLabel}
            onPick={onPick}
          />
        ) : (
          input.trim().length > 0 &&
          !candidateSearch(input) && <p className="text-ods-text-secondary text-h6">Type two characters or more.</p>
        )}
      </section>
    </div>
  );
}
