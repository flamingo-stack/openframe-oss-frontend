'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { profileJoinNoteQuery as JoinNoteQueryType } from '@/__generated__/profileJoinNoteQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { latestJoin } from '../link-accounts/join-presentation';

/**
 * The note of a join on the profile that stayed (F137; CONTRACT.md 0.12 §2: the latest PROFILES_JOINED row of
 * accessChanges(profileId), no field of its own). A folded id reads as the kept profile, so the rows of every profile
 * joined into this one are among them.
 *
 * TODO(BE, not asked): accessChanges has no action filter, so the note reads the newest rows only; a join older than
 * them shows no note.
 */
const JOIN_NOTE_ROWS = 50;

// `personId`, not `profileId`: the gateway's WAF answers 502 to variables holding a `profileId` key.
const profileJoinNoteQuery = graphql`
  query profileJoinNoteQuery($personId: ID!, $first: Int!) {
    accessChanges(profileId: $personId, first: $first) {
      edges {
        node {
          id
          at
          action
          actor {
            firstName
            lastName
            email
          }
          details {
            key
            value
          }
        }
      }
    }
  }
`;

/** "Joined with Ana Brooks on 16/12/2026 by Kai Novak." */
export function joinNoteText(join: { foldedName: string; at: string; actorName: string | null }): string {
  const date = formatDate(parseInstant(join.at));
  return `Joined with ${join.foldedName} on ${date}${join.actorName ? ` by ${join.actorName}` : ''}.`;
}

function JoinNoteQuery({ profileId }: { profileId: string }) {
  // The note's boundary gives each visit a new key (`useRetryKey`).
  const retryKey = useRetryKey();
  const { accessChanges } = useLazyLoadQuery<JoinNoteQueryType>(
    profileJoinNoteQuery,
    { personId: profileId, first: JOIN_NOTE_ROWS },
    { fetchPolicy: 'store-and-network', fetchKey: retryKey },
  );
  const join = latestJoin(accessChanges.edges.map(edge => edge.node));
  if (!join) return null;
  return <p className="text-ods-text-secondary text-h6">{joinNoteText(join)}</p>;
}

/** Nothing while it is read: most people were never joined, so no room is held for the note. */
function JoinNoteBody({ profileId }: { profileId: string }) {
  if (useLoadingScope()) return null;
  return <JoinNoteQuery profileId={profileId} />;
}

function JoinNoteLoader({ profileId }: { profileId: string }) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <JoinNoteBody profileId={profileId} />
    </LoadingSuspense>
  );
}

/** A note that cannot be read is left out: the Overview stands without it. */
export function ProfileJoinNote({ profileId }: { profileId: string }) {
  return (
    <ContentErrorBoundary fallback={() => null}>
      <JoinNoteLoader profileId={profileId} />
    </ContentErrorBoundary>
  );
}
