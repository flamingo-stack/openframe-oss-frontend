import { graphql, readInlineData } from 'react-relay';
import type { possibleDuplicatePair_pair$key } from '@/__generated__/possibleDuplicatePair_pair.graphql';
import type {
  possibleDuplicatePair_profile$data,
  possibleDuplicatePair_profile$key,
} from '@/__generated__/possibleDuplicatePair_profile.graphql';
import { LinkedAccountState, ProfileOrigin } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { duplicateReasonLabels, linkedSystemName } from '../../utils/profile-presentation';

/**
 * A possible duplicate (CONTRACT.md 0.12 §1, `possibleDuplicates`): a profile from the directory and one made by hand
 * that may be the same person, and the keys they agree on.
 *
 * TODO(FE question #8, design): no frame draws the pair; these are the prototype's lines (tab 2) in working words.
 */
const pairFragment = graphql`
  fragment possibleDuplicatePair_pair on PossibleDuplicate @inline {
    id
    reasons
    syncedProfile {
      ...possibleDuplicatePair_profile
    }
    handMadeProfile {
      ...possibleDuplicatePair_profile
    }
  }
`;

const profileFragment = graphql`
  fragment possibleDuplicatePair_profile on Profile @inline {
    id
    displayName
    jobTitle
    email
    createdBy
    createdAt
    linkedAccounts {
      system
      state
    }
  }
`;

export interface DuplicateProfile {
  id: string;
  name: string;
  /** "Title · address", either alone, or null. */
  line: string | null;
  /** Where the profile comes from: "Synced from Microsoft 365 · 2 Sep 2026", "Added by hand · Contact". */
  origin: string;
  href: string;
}

export interface DuplicatePair {
  id: string;
  /** The keys that agree, as a line: "Same email address · Same name". */
  reasons: string;
  synced: DuplicateProfile;
  handMade: DuplicateProfile;
  /**
   * Join: the Link accounts wizard at the review of this pair, opened from the profile the directory made with the one
   * made by hand (`?with=`). The review asks the API which of the two stays (`suggestedKeepId`).
   */
  joinHref: string;
}

// How a profile with no live directory link came to be.
const HAND_MADE_ORIGINS = {
  [ProfileOrigin.HAND]: 'Added by hand',
  [ProfileOrigin.MIGRATION]: 'Moved from the customer record',
  [ProfileOrigin.TECHNICIAN_DECISION]: 'Made a person by a technician',
  [ProfileOrigin.SYNC]: 'Synced from the directory',
} satisfies Record<ProfileOrigin, string>;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Where a profile comes from. A live link names its directories and the day the profile was made; a profile whose
 * every link was unlinked by hand says so; a contact (no link at all) says how it was made.
 */
export function profileOriginLabel(
  profile: Pick<possibleDuplicatePair_profile$data, 'createdBy' | 'createdAt' | 'linkedAccounts'>,
): string {
  const live = profile.linkedAccounts.filter(account => account.state !== LinkedAccountState.UNLINKED);
  if (live.length > 0) {
    const systems = [...new Set(live.map(account => linkedSystemName(account.system)))].join(' and ');
    const since = formatDate(parseInstant(profile.createdAt));
    return since ? `Synced from ${systems} · ${since}` : `Synced from ${systems}`;
  }
  if (profile.linkedAccounts.length > 0) return 'Accounts unlinked by hand';
  const how = presentationFor(HAND_MADE_ORIGINS, profile.createdBy) ?? profile.createdBy;
  return `${how} · Contact`;
}

function toDuplicateProfile(ref: possibleDuplicatePair_profile$key): DuplicateProfile {
  const profile = readInlineData(profileFragment, ref);
  const line = [profile.jobTitle, profile.email].filter(Boolean).join(' · ');
  return {
    id: profile.id,
    name: profile.displayName,
    line: line || null,
    origin: profileOriginLabel(profile),
    href: routes.users.details(profile.id),
  };
}

export function toDuplicatePair(ref: possibleDuplicatePair_pair$key): DuplicatePair {
  const pair = readInlineData(pairFragment, ref);
  const synced = toDuplicateProfile(pair.syncedProfile);
  const handMade = toDuplicateProfile(pair.handMadeProfile);
  return {
    id: pair.id,
    reasons: duplicateReasonLabels(pair.reasons).map(capitalize).join(' · '),
    synced,
    handMade,
    joinHref: routes.users.link(synced.id, { with: handMade.id }),
  };
}

/** The block's line under its title: "2 pairs of a profile from the directory and one made by hand". */
export function duplicatesCountLabel(count: number): string {
  return `${pluralize(count, 'pair')} of a profile from the directory and one made by hand`;
}
