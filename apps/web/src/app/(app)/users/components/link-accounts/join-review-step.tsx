'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  Alert,
  AlertDescription,
  Button,
  RadioGroup,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type {
  joinReviewStepQuery as ReviewQueryType,
  joinReviewStepQuery$data,
} from '@/__generated__/joinReviewStepQuery.graphql';
import { ContentErrorBoundary, rethrow, SectionLoadError, useRetryKey } from '@/app/components/shared';
import { ProfileField } from '@/generated/schema-enums';
import { type JoinMoveCounts, joinBlockMessage, joinSide, joinValueRule, keptProfileId } from './join-presentation';
import { JoinProfileCard } from './join-profile-card';
import { MovesCard, ValueRow } from './join-review-parts';
import { type JoinedProfiles, useJoinProfiles } from './use-join-profiles';

/**
 * Step 2 of Link accounts (CONTRACT.md 0.12 §1 `joinPreview`, `joinProfiles`; F46, F47, D10): which profile stays,
 * how the name and the title come out, and what moves, as counts. The preview writes nothing, and a clean preview is
 * not a promise: `joinProfiles` checks again, and its refusal is shown under Join.
 */
const joinReviewStepQuery = graphql`
  query joinReviewStepQuery($keepId: ID!, $foldId: ID!) {
    joinPreview(keepId: $keepId, foldId: $foldId) {
      keep {
        id
        displayName
        jobTitle
        editableFields
        linkedAccounts {
          system
          state
        }
        ...joinProfileCard_profile
      }
      fold {
        id
        displayName
        jobTitle
        editableFields
        linkedAccounts {
          system
          state
        }
        ...joinProfileCard_profile
      }
      suggestedKeepId
      blockedBy
      moves {
        directoryAccounts
        phones
        aliases
      }
    }
  }
`;

type Preview = joinReviewStepQuery$data['joinPreview'];

export const JOIN_LABEL = 'Join as One User';

/** What the Joined step shows: the join, the name of the profile that folded, and what moved. */
export interface JoinOutcome extends JoinedProfiles {
  foldedName: string;
  /** The name of the profile that stays as it was before the join: the join may have given it the other one's. */
  keptNameBefore: string;
  moves: JoinMoveCounts;
}

/** The pair of the wizard: the person the page is for, and the profile picked on step 1 or given by `?with=`. */
interface Pair {
  pageId: string;
  otherId: string;
}

interface ReviewState {
  /** The profile the technician made the one that stays; null: the backend's suggestion. */
  keepPick: string | null;
  onKeepPick: (profileId: string) => void;
  /** The profile whose name, and whose title, the technician picked; null: the kept one's. */
  namePick: string | null;
  onNamePick: (profileId: string) => void;
  titlePick: string | null;
  onTitlePick: (profileId: string) => void;
  /** Bumped when a refusal says the preview is out of date. */
  refreshKey: number;
  onStalePreview: () => void;
  onBack: () => void;
  onJoined: (outcome: JoinOutcome) => void;
}

function usePreview(keepId: string, foldId: string, refreshKey: number): Preview {
  const retryKey = useRetryKey();
  return useLazyLoadQuery<ReviewQueryType>(
    joinReviewStepQuery,
    { keepId, foldId },
    { fetchPolicy: 'store-and-network', fetchKey: `${retryKey}:${refreshKey}` },
  ).joinPreview;
}

/**
 * The preview with the page's person as `keepId`: it carries `suggestedKeepId`. When the profile that stays is the
 * other one (suggested or picked), the preview is read again the other way round, since what moves is counted on the
 * profile that folds. That read comes and goes with the pick, so it has a boundary of its own for its key; the step's
 * boundary owns the failed state of both.
 */
function PairPreview({ pair, state }: { pair: Pair; state: ReviewState }) {
  const preview = usePreview(pair.pageId, pair.otherId, state.refreshKey);
  const keepId = keptProfileId(pair, state.keepPick, preview.suggestedKeepId);
  if (keepId === pair.pageId) return <Review pair={pair} preview={preview} state={state} />;
  return (
    <ContentErrorBoundary label="SwappedPreview" fallback={rethrow}>
      <SwappedPreviewBoundary pair={pair} state={state} />
    </ContentErrorBoundary>
  );
}

function SwappedPreviewBoundary({ pair, state }: { pair: Pair; state: ReviewState }) {
  return (
    <LoadingSuspense label="Loading the join">
      <SwappedPreviewBody pair={pair} state={state} />
    </LoadingSuspense>
  );
}

function SwappedPreviewBody({ pair, state }: { pair: Pair; state: ReviewState }) {
  if (useLoadingScope()) return <ReviewSkeleton />;
  return <SwappedPreview pair={pair} state={state} />;
}

function SwappedPreview({ pair, state }: { pair: Pair; state: ReviewState }) {
  const preview = usePreview(pair.otherId, pair.pageId, state.refreshKey);
  return <Review pair={pair} preview={preview} state={state} />;
}

function Review({ pair, preview, state }: { pair: Pair; preview: Preview; state: ReviewState }) {
  const { keep, fold, blockedBy, moves } = preview;
  const { join, isJoining, refusal } = useJoinProfiles({
    onJoined: joined =>
      state.onJoined({ ...joined, foldedName: fold.displayName, keptNameBefore: keep.displayName, moves }),
    onStalePreview: state.onStalePreview,
  });
  const nameRule = joinValueRule(ProfileField.DISPLAY_NAME, keep, fold);
  const titleRule = joinValueRule(ProfileField.JOB_TITLE, keep, fold);
  const block = joinBlockMessage(blockedBy);
  // The page's person first, whichever stays, so the cards do not swap places when the pick changes.
  const cards = keep.id === pair.pageId ? [keep, fold] : [fold, keep];

  const handleJoin = () =>
    join({
      keepId: keep.id,
      foldId: fold.id,
      displayNameFrom: joinSide(nameRule, state.namePick, fold.id),
      jobTitleFrom: joinSide(titleRule, state.titlePick, fold.id),
    });

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <section className="flex flex-col gap-[var(--spacing-system-s)]">
        <h2 className="text-ods-text-primary text-h4">Which profile stays</h2>
        <p className="text-ods-text-secondary text-h6">
          Everything the other profile holds moves onto the one that stays. The one with more linked directory accounts
          is picked for you.
        </p>
        <RadioGroup
          value={keep.id}
          onValueChange={state.onKeepPick}
          aria-label="Which profile stays"
          className="grid grid-cols-1 gap-[var(--spacing-system-m)] content-md:grid-cols-2"
        >
          {cards.map(profile => (
            <JoinProfileCard key={profile.id} profile={profile} stays={profile.id === keep.id} />
          ))}
        </RadioGroup>
      </section>

      {block && (
        <Alert variant="warning">
          <AlertDescription>{`Join is off: ${block}`}</AlertDescription>
        </Alert>
      )}

      <section className="flex flex-col gap-[var(--spacing-system-s)]">
        <h2 className="text-ods-text-primary text-h4">One profile, after</h2>
        <div className="flex flex-col gap-[var(--spacing-system-m)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)]">
          <ValueRow
            label="Name"
            rule={nameRule}
            picked={state.namePick}
            keepId={keep.id}
            fixedNote="From the directory: the sync keeps it. The other name stays as another known name, and search finds both."
            onPick={state.onNamePick}
          />
          <ValueRow
            label="Job title"
            rule={titleRule}
            picked={state.titlePick}
            keepId={keep.id}
            fixedNote="From the directory: the sync keeps it."
            onPick={state.onTitlePick}
          />
          {nameRule.kind === 'choice' && (
            <span className="text-ods-text-secondary text-h6">
              The name you do not pick stays as another known name, and search finds both.
            </span>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-[var(--spacing-system-s)]">
        <h2 className="text-ods-text-primary text-h4">{`What moves onto ${keep.displayName}`}</h2>
        <MovesCard moves={moves} />
        {/* TODO(FE question #17, PM and design): the way back after a join. No undo is promised: an unlinked account
            goes to Left out and the sync never links it again, so the prototype's "the next sync brings it back" is
            not said here. */}
        <p className="text-ods-text-secondary text-h6">
          A join cannot be undone here. It is recorded in Access changes with your name.
        </p>
      </section>

      {refusal && (
        <Alert variant="error">
          <AlertDescription>{refusal}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap justify-end gap-[var(--spacing-system-s)]">
        <Button variant="outline" onClick={state.onBack} disabled={isJoining}>
          Back
        </Button>
        <Button variant="accent" onClick={handleJoin} disabled={!!block || isJoining} loading={isJoining}>
          {JOIN_LABEL}
        </Button>
      </div>
    </div>
  );
}

function ReviewSkeleton() {
  return <div className="min-h-[24rem] rounded-md border border-ods-border bg-ods-card" aria-hidden />;
}

function PairPreviewBody(props: { pair: Pair; state: ReviewState }) {
  if (useLoadingScope()) return <ReviewSkeleton />;
  return <PairPreview {...props} />;
}

function PairPreviewLoader(props: { pair: Pair; state: ReviewState }) {
  return (
    <LoadingSuspense live label="Loading the join">
      <PairPreviewBody {...props} />
    </LoadingSuspense>
  );
}

/**
 * Mounted per pair: the picks start over for another pair. The picks are profile ids, so they keep their meaning when
 * the profile that stays changes.
 */
export function JoinReviewStep({
  pageId,
  otherId,
  onBack,
  onJoined,
}: {
  pageId: string;
  otherId: string;
  onBack: () => void;
  onJoined: (outcome: JoinOutcome) => void;
}) {
  const [keepPick, setKeepPick] = useState<string | null>(null);
  const [namePick, setNamePick] = useState<string | null>(null);
  const [titlePick, setTitlePick] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const state: ReviewState = {
    keepPick,
    onKeepPick: setKeepPick,
    namePick,
    onNamePick: setNamePick,
    titlePick,
    onTitlePick: setTitlePick,
    refreshKey,
    onStalePreview: () => setRefreshKey(key => key + 1),
    onBack,
    onJoined,
  };
  return (
    <ContentErrorBoundary
      resetKey={`${pageId}:${otherId}`}
      fallback={retry => <SectionLoadError message="Couldn't read what the join would do." onRetry={retry} />}
    >
      <PairPreviewLoader pair={{ pageId, otherId }} state={state} />
    </ContentErrorBoundary>
  );
}
