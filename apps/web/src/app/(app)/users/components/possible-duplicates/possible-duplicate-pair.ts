import { graphql, readInlineData } from 'react-relay';
import type { possibleDuplicatePair_pair$key } from '@/__generated__/possibleDuplicatePair_pair.graphql';
import type { possibleDuplicatePair_profile$key } from '@/__generated__/possibleDuplicatePair_profile.graphql';
import { DuplicateReason } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import type { Instant } from '@/lib/graphql-scalars';
import { pluralize } from '@/lib/pluralize';

/**
 * A possible duplicate (CONTRACT.md 0.12 §1, `possibleDuplicates`): a profile from the directory and one made by hand
 * that may be the same person, and what they share (Figma "IAM" 2.1, 2.2, 2.7).
 */
const pairFragment = graphql`
  fragment possibleDuplicatePair_pair on PossibleDuplicate @inline {
    id
    reasons
    createdAt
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
    email
  }
`;

export interface DuplicateProfile {
  id: string;
  name: string;
  email: string | null;
}

export interface DuplicatePair {
  id: string;
  /** The profile the directory made. */
  synced: DuplicateProfile;
  /** The one made by hand. */
  handMade: DuplicateProfile;
  /** What the two share: "Address", "Name and phone". */
  matches: string;
  foundAt: Instant;
}

const REASONS = {
  [DuplicateReason.ADDRESS_MATCH]: 'address',
  [DuplicateReason.NAME_MATCH]: 'name',
  [DuplicateReason.PHONE_MATCH]: 'phone',
} satisfies Record<DuplicateReason, string>;

const REASON_ORDER: readonly string[] = Object.keys(REASONS);

/** What a pair shares, as one line: "Address, name and phone". A key this build does not know is its code, last. */
export function whatMatches(reasons: readonly string[]): string {
  const known = REASON_ORDER.filter(reason => reasons.includes(reason));
  const unknown = [...new Set(reasons)].filter(reason => !REASON_ORDER.includes(reason));
  const labels = [...known, ...unknown].map(reason => presentationFor(REASONS, reason) ?? reason);
  const text = labels.length < 2 ? (labels[0] ?? '') : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function toDuplicateProfile(ref: possibleDuplicatePair_profile$key): DuplicateProfile {
  const { id, displayName, email } = readInlineData(profileFragment, ref);
  return { id, name: displayName, email: email ?? null };
}

export function toDuplicatePair(ref: possibleDuplicatePair_pair$key): DuplicatePair {
  const { id, reasons, createdAt, syncedProfile, handMadeProfile } = readInlineData(pairFragment, ref);
  return {
    id,
    synced: toDuplicateProfile(syncedProfile),
    handMade: toDuplicateProfile(handMadeProfile),
    matches: whatMatches(reasons),
    foundAt: createdAt,
  };
}

/** The banner's title: "2 possible duplicates at Northwind Logistics"; the customer left out while its name is read. */
export function duplicatesCountText(count: number, customerName: string | undefined): string {
  const title = pluralize(count, 'possible duplicate');
  return customerName ? `${title} at ${customerName}` : title;
}

/**
 * The directory the pairs' synced profiles are from, for "A profile from {system}": its name when it is one for all of
 * them, "a directory" for a mix, or while part of the pairs is not read.
 */
export function duplicatesDirectory(systems: readonly (readonly string[])[], allRead: boolean): string {
  const names = [...new Set(systems.flat())];
  return allRead && names.length === 1 ? names[0] : 'a directory';
}
