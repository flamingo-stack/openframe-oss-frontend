import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { fetchQuery, graphql } from 'react-relay';
import type { Environment } from 'relay-runtime';
import type {
  readDuplicateDecisionQuery as DecisionQueryType,
  readDuplicateDecisionQuery$data,
} from '@/__generated__/readDuplicateDecisionQuery.graphql';
import { AccessChangeAction } from '@/generated/schema-enums';
import type { DuplicatePair } from './possible-duplicate-pair';

// `personId`, not `profileId`: the gateway's WAF answers 502 to variables holding a `profileId` key.
const duplicateDecisionQuery = graphql`
  query readDuplicateDecisionQuery($personId: ID!, $first: Int!) {
    accessChanges(profileId: $personId, first: $first) {
      edges {
        node {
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

/** The decision is minutes old when it is looked for: the pair was on this technician's screen a moment ago. */
const DECISION_ROWS = 20;

/**
 * "Dana Moss decided 1m ago that these are two different people.", from the synced profile's newest access changes: the
 * row of a dismissed pair is among them, and names the profile added by hand. Null when there is no such row.
 */
export function duplicateDecisionText(data: readDuplicateDecisionQuery$data, handMadeId: string): string | null {
  const row = data.accessChanges.edges
    .map(edge => edge.node)
    .find(
      ({ action, details }) =>
        action === AccessChangeAction.POSSIBLE_DUPLICATE_DISMISSED &&
        details.some(({ key, value }) => key === 'otherProfileId' && value === handMadeId),
    );
  if (!row) return null;
  const { actor, at } = row;
  const who = actor && ([actor.firstName, actor.lastName].filter(Boolean).join(' ') || actor.email);
  const ago = formatRelativeTime(at);
  // The one label written to start a line of its own.
  return `${who ?? 'Someone'} decided ${ago === 'Just now' ? 'just now' : ago} that these are two different people.`;
}

/**
 * Who kept the pair as two before this technician did, from the synced profile's access changes. Null when they do not
 * say (the pair was joined instead), or cannot be read: the toast then says only that it is decided.
 */
export async function readDuplicateDecision(
  environment: Environment,
  { synced, handMade }: Pick<DuplicatePair, 'synced' | 'handMade'>,
): Promise<string | null> {
  try {
    const data = await fetchQuery<DecisionQueryType>(
      environment,
      duplicateDecisionQuery,
      { personId: synced.id, first: DECISION_ROWS },
      { fetchPolicy: 'network-only' },
    ).toPromise();
    return data ? duplicateDecisionText(data, handMade.id) : null;
  } catch {
    return null;
  }
}
