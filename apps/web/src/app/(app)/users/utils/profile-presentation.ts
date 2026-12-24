import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  DuplicateReason,
  FieldSource,
  LeftOutReason,
  LinkedAccountState,
  LinkedSystem,
  LinkEvidence,
  LinkMatch,
  OrgUserStatus,
  PhoneType,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate } from '@/lib/format-date';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';
import { userStatusTag } from './user-presentation';

/**
 * The words of client identity, phase 1 (CONTRACT.md 0.12 §2 and §3). No source gives the copy (FE question #8), so
 * these are working words, to be replaced by design's.
 */

type TagVariant = NonNullable<TagProps['variant']>;

const PHONE_TYPES = {
  [PhoneType.MOBILE]: 'Mobile',
  [PhoneType.WORK]: 'Work',
  [PhoneType.HOME]: 'Home',
  [PhoneType.OTHER]: 'Other',
} satisfies Record<PhoneType, string>;

export function phoneTypeLabel(type: string): string {
  return presentationFor(PHONE_TYPES, type) ?? type;
}

/** Whether a phone, or another field, was added in OpenFrame rather than copied from a directory. */
export function isAddedByHand(source: string): boolean {
  return source === FieldSource.HAND;
}

// TODO(CONTRACT.md O7, design): whether a Left out row shows its reason, and the words for PENDING.
const LEFT_OUT_REASONS = {
  [LeftOutReason.NOT_A_PERSON]: 'Marked not a person',
  [LeftOutReason.UNLINKED]: 'Unlinked by hand',
  [LeftOutReason.GUEST]: 'Guest account',
  [LeftOutReason.SIGN_IN_BLOCKED]: 'Sign-in blocked',
  [LeftOutReason.NO_LICENSE]: 'No licence',
  [LeftOutReason.PENDING]: 'Gets a profile at the next sync',
} satisfies Record<LeftOutReason, string>;

/** Why a directory account has no profile: one reason per row, the first that applies. */
export function leftOutReasonLabel(reason: string): string {
  return presentationFor(LEFT_OUT_REASONS, reason) ?? reason;
}

const SYSTEM_NAMES = {
  [LinkedSystem.MICROSOFT_365]: 'Microsoft 365',
  [LinkedSystem.GOOGLE_WORKSPACE]: 'Google Workspace',
} satisfies Record<LinkedSystem, string>;

/** The directory a linked account lives in: "Microsoft 365". */
export function linkedSystemName(system: string): string {
  return presentationFor(SYSTEM_NAMES, system) ?? system;
}

// TODO(FE question #8, design): the words for the keys a possible duplicate agrees on.
const DUPLICATE_REASONS = {
  [DuplicateReason.ADDRESS_MATCH]: { phrase: 'same email address', word: 'address' },
  [DuplicateReason.NAME_MATCH]: { phrase: 'same name', word: 'name' },
  [DuplicateReason.PHONE_MATCH]: { phrase: 'same phone', word: 'phone' },
} satisfies Record<DuplicateReason, { phrase: string; word: string }>;

const DUPLICATE_REASON_ORDER: readonly string[] = [
  DuplicateReason.ADDRESS_MATCH,
  DuplicateReason.NAME_MATCH,
  DuplicateReason.PHONE_MATCH,
];

/**
 * The keys a possible duplicate agrees on, in lower case to sit inside a sentence, as phrases ("same email address",
 * "same name") or as words ("address", "name"): address, name, phone, each once, a key this build does not know as its
 * code, last.
 */
export function duplicateReasonLabels(reasons: readonly string[], form: 'phrase' | 'word' = 'phrase'): string[] {
  const rank = (reason: string) => {
    const index = DUPLICATE_REASON_ORDER.indexOf(reason);
    return index === -1 ? DUPLICATE_REASON_ORDER.length : index;
  };
  return [...new Set(reasons)]
    .sort((a, b) => rank(a) - rank(b))
    .map(reason => presentationFor(DUPLICATE_REASONS, reason)?.[form] ?? reason);
}

export const LEFT_OUT_TAG = { label: 'Left out', variant: 'grey' } as const satisfies {
  label: string;
  variant: TagVariant;
};

/** A profile a technician marked Not a person: off the Users list, its accounts under Left out. */
export const NOT_A_PERSON_TAG = {
  label: 'Not a person',
  variant: 'grey',
  tooltip: 'Off the Users list: its accounts are under Left out. This is a person on one of them takes it back.',
} as const satisfies { label: string; variant: TagVariant; tooltip: string };

/** A person with no directory account: a contact, added by hand or moved from the customer record. */
export const CONTACT_TAG = { label: 'Contact', variant: 'grey' } as const satisfies {
  label: string;
  variant: TagVariant;
};

/**
 * The Deprovisioned mark: every directory account of the person is deprovisioned or gone. The red tag of Tenant
 * Management's list, with the date in its tooltip.
 *
 * TODO(FE question #9, design): the Deprovisioned tag with its date and the "restore within 30 days" text exist only as
 * brief text; this is Tenant Management's tag until a frame exists.
 */
export function deprovisionedTag(): { label: string; variant: TagVariant } {
  return userStatusTag(OrgUserStatus.DEPROVISIONED);
}

export function deprovisionedSinceLabel(since: Instant): string {
  return `Deprovisioned since ${formatDate(parseInstant(since))}`;
}

// The person's status over their directory accounts: the most active one, as Tenant Management merges a person.
const STATUS_ORDER: readonly string[] = [
  OrgUserStatus.ACTIVE,
  OrgUserStatus.PROVISIONED,
  OrgUserStatus.SUSPENDED,
  OrgUserStatus.DEPROVISIONED,
];

/**
 * The status a person's row shows: the most active of their directory accounts' statuses (a status this build does
 * not know comes last).
 *
 * TODO(CONTRACT.md O7, design): one Status cell for a person with two directory accounts in different states. Until
 * design draws it, the cell shows the most active one and its tooltip names each account's.
 */
export function mergedStatus(statuses: readonly string[]): string | null {
  const rank = (status: string) => {
    const index = STATUS_ORDER.indexOf(status);
    return index === -1 ? STATUS_ORDER.length : index;
  };
  return [...statuses].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

const LINK_MATCHES = {
  [LinkMatch.AUTO]: 'Automatically',
  [LinkMatch.HAND]: 'By hand',
} satisfies Record<LinkMatch, string>;

// Each reads after "Automatically," / "By hand,", so each brings its own preposition.
const LINK_EVIDENCE = {
  [LinkEvidence.VERIFIED_EMAIL]: 'by verified email address',
  [LinkEvidence.SYNC_CREATED]: 'when the sync created the profile',
  [LinkEvidence.TECHNICIAN_DECISION]: 'by a technician’s decision',
  [LinkEvidence.JOIN]: 'when two profiles were joined',
} satisfies Record<LinkEvidence, string>;

/** How an account was matched to the person: "Automatically, by verified email address". */
export function linkMatchLabel(matchedBy: string, evidence: string): string {
  const how = presentationFor(LINK_MATCHES, matchedBy) ?? matchedBy;
  const why = presentationFor(LINK_EVIDENCE, evidence) ?? evidence;
  return `${how}, ${why}`;
}

const LINK_STATES = {
  [LinkedAccountState.ACTIVE]: { label: 'Linked', variant: 'success' },
  [LinkedAccountState.BLOCKED_IN_SYSTEM]: { label: 'Blocked in the directory', variant: 'warning' },
  [LinkedAccountState.GONE]: { label: 'Gone from the directory', variant: 'error' },
  [LinkedAccountState.UNLINKED]: { label: 'Unlinked', variant: 'grey' },
} satisfies Record<LinkedAccountState, { label: string; variant: TagVariant }>;

export function linkStateTag(state: string): { label: string; variant: TagVariant } {
  return presentationFor(LINK_STATES, state) ?? { label: state, variant: 'grey' };
}

/** A link that still names a live account of this directory: the "Not linked" row is not drawn for its directory. */
export function isLiveLink(state: string): boolean {
  return state === LinkedAccountState.ACTIVE || state === LinkedAccountState.BLOCKED_IN_SYSTEM;
}
