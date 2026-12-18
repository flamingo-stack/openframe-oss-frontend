import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  AccessChangeAction,
  JoinBlock,
  JoinSide,
  LinkedSystem,
  MatchHint,
  MatchLikelihood,
  ProfileField,
  ProfileOrigin,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatCount } from '@/lib/format-number';
import { pluralNoun } from '@/lib/pluralize';
import { isLiveLink } from '../../utils/profile-presentation';

/**
 * The words and rules of the Link accounts wizard (CONTRACT.md 0.12 §1 `joinCandidates`, `joinPreview`,
 * `joinProfiles`; §2 "Possible duplicates, join, Access changes"; §4). No source gives the copy (FE question #16 for
 * the refusals, #17 for the way back), so these are working words, to be replaced by design's.
 */

type TagVariant = NonNullable<TagProps['variant']>;

/** "Someone else?" searches from two characters (CONTRACT.md 0.12 §1; one character is an empty list). */
export const SEARCH_MIN_LENGTH = 2;

/** The search term the API is asked for, or null while it is shorter than the API answers. */
export function candidateSearch(input: string): string | null {
  const term = input.trim();
  return term.length >= SEARCH_MIN_LENGTH ? term : null;
}

const LIKELIHOODS = {
  [MatchLikelihood.LIKELY]: { label: 'Likely the same person', variant: 'success' },
  [MatchLikelihood.POSSIBLE]: { label: 'Possibly the same person', variant: 'warning' },
} satisfies Record<MatchLikelihood, { label: string; variant: TagVariant }>;

/** Likely (two reasons or more) or Possible (one); null for a person the search found with no reason. */
export function likelihoodTag(likelihood: string | null | undefined): { label: string; variant: TagVariant } | null {
  return presentationFor(LIKELIHOODS, likelihood) ?? null;
}

const MATCH_HINTS = {
  [MatchHint.SURNAME]: 'Same surname',
  [MatchHint.FIRST_NAME_SHORT_FORM]: 'Same first name or a short form of it',
  [MatchHint.ADDRESS_LOCAL_PART]: 'Same address before the @',
  [MatchHint.ALIAS]: 'Same address or alias',
  [MatchHint.PHONE]: 'Same phone number',
  [MatchHint.DEVICE]: 'Same device',
} satisfies Record<MatchHint, string>;

/** Each reason two profiles may be one person, in words ("Same surname"); a hint this build does not know as its code. */
export function matchReasonLabels(reasons: readonly string[]): string[] {
  return reasons.map(reason => presentationFor(MATCH_HINTS, reason) ?? reason);
}

/** Why a candidate may be this person: "Same surname · Same phone number". Empty for a search result with no reason. */
export function matchReasonsText(reasons: readonly string[]): string {
  return matchReasonLabels(reasons).join(' · ');
}

const ORIGINS = {
  [ProfileOrigin.SYNC]: 'Synced from the directory',
  [ProfileOrigin.HAND]: 'Added by hand',
  [ProfileOrigin.MIGRATION]: 'Moved from the customer record',
  [ProfileOrigin.TECHNICIAN_DECISION]: 'Made from a Left out account',
} satisfies Record<ProfileOrigin, string>;

/** Where a profile came from (F135). */
export function profileOriginLabel(createdBy: string): string {
  return presentationFor(ORIGINS, createdBy) ?? createdBy;
}

// The working messages of the matching refusals (CONTRACT.md 0.12 §4), and the way out the backend owner gave on the
// design doc (reply to comment 159) for the same directory.
// TODO(FE question #16, PM): the copy for each block and refusal.
const BLOCKS = {
  [JoinBlock.NOT_A_PERSON]: 'One of them is marked Not a person.',
  [JoinBlock.NO_COMMON_CUSTOMER]: 'These two are at different customers.',
  [JoinBlock.SAME_DIRECTORY]: 'Each has an account in the same directory. Unlink one of the two accounts, then join.',
  [JoinBlock.BOTH_HAVE_SIGN_IN]: 'Both can sign in, so they stay separate.',
} satisfies Record<JoinBlock, string>;

/** Why Join is disabled for this pair; null when the preview reports no block. */
export function joinBlockMessage(blockedBy: string | null | undefined): string | null {
  if (!blockedBy) return null;
  return presentationFor(BLOCKS, blockedBy) ?? 'These two cannot be joined.';
}

/** A refusal as `joinProfiles` returns it in `userErrors` (CONTRACT.md 0.12 §4). */
export interface JoinUserError {
  readonly code: string;
  readonly message: string;
}

/** The working messages of §4, for a refusal that comes back with no message of its own. */
const REFUSALS: Record<string, string> = {
  JOIN_SAME_PROFILE: 'Pick two different people.',
  PROFILE_NOT_FOUND: 'This person no longer exists.',
  PROFILE_FOLDED: 'This person was joined with another. Open the other profile.',
  JOIN_NOT_A_PERSON: 'One of them is marked Not a person.',
  JOIN_NO_COMMON_CUSTOMER: 'These two are at different customers.',
  JOIN_SAME_DIRECTORY: 'Each has an account in the same directory.',
  JOIN_BOTH_HAVE_SIGN_IN: 'Both can sign in, so they stay separate.',
  JOIN_KEEP_MUST_HAVE_SIGN_IN: 'The profile the person signs in with stays.',
  JOIN_CHANGED_MEANWHILE: 'One of them changed during the join. Try again.',
};

const UNKNOWN_REFUSAL = 'The two profiles were not joined. Try again.';

/**
 * The words for a refusal of `joinProfiles`: the backend's working message (§4), the contract's for its code when it
 * sends none. Each code once: a refusal is one `UserError`, but two of one code would say the same twice.
 */
export function joinRefusalMessage(errors: readonly JoinUserError[]): string {
  const messages = errors.map(error => error.message.trim() || REFUSALS[error.code] || UNKNOWN_REFUSAL);
  return [...new Set(messages)].join(' ') || UNKNOWN_REFUSAL;
}

/**
 * Refusals after which the preview is out of date and is read again: a profile changed or went away while the
 * technician looked at it. `JOIN_CHANGED_MEANWHILE` reads as "try again", so Join stays on.
 */
export function refusalNeedsNewPreview(errors: readonly JoinUserError[]): boolean {
  return errors.some(error =>
    ['JOIN_CHANGED_MEANWHILE', 'PROFILE_FOLDED', 'PROFILE_NOT_FOUND', 'JOIN_NOT_A_PERSON'].includes(error.code),
  );
}

/** What the review needs of each of the two profiles to tell how the name and the title come out. */
export interface JoinSideProfile {
  readonly id: string;
  readonly displayName: string;
  readonly jobTitle: string | null | undefined;
  readonly editableFields: readonly string[];
  readonly linkedAccounts: readonly { readonly system: string; readonly state: string }[];
}

/**
 * How one value (the name or the title) of the joined profile comes out (CONTRACT.md 0.12 §1, "Name and title"):
 * - `choice`: neither profile has a live directory account, so the technician picks which value stays;
 * - `fixed`: the joined profile will have a live directory account, so the directory's value stays, whatever is asked;
 * - `same`: both hold the same value, so there is nothing to pick.
 */
export type JoinValueRule =
  | { kind: 'choice'; options: readonly { profileId: string; value: string | null }[] }
  | { kind: 'fixed'; profileId: string; value: string | null }
  | { kind: 'same'; value: string | null };

/** The profile whose live directory account gives the name and title: Microsoft 365 before Google Workspace (A33). */
function directoryProfile(keep: JoinSideProfile, fold: JoinSideProfile): JoinSideProfile | null {
  const live = (profile: JoinSideProfile, system?: string) =>
    profile.linkedAccounts.some(link => isLiveLink(link.state) && (!system || link.system === system));
  for (const system of [LinkedSystem.MICROSOFT_365, LinkedSystem.GOOGLE_WORKSPACE, undefined]) {
    if (live(keep, system)) return keep;
    if (live(fold, system)) return fold;
  }
  return null;
}

/**
 * The rule for the name (`DISPLAY_NAME`) or the title (`JOB_TITLE`). A profile whose `editableFields` lacks the field
 * has a live directory account (CONTRACT.md 0.12 §1): then the joined profile has one too, and the directory's value
 * is shown as fixed. With both locked, the first account's directory wins, Microsoft 365 first.
 */
export function joinValueRule(
  field: typeof ProfileField.DISPLAY_NAME | typeof ProfileField.JOB_TITLE,
  keep: JoinSideProfile,
  fold: JoinSideProfile,
): JoinValueRule {
  const value = (profile: JoinSideProfile) =>
    field === ProfileField.DISPLAY_NAME ? profile.displayName : (profile.jobTitle ?? null);
  const locked = [keep, fold].filter(profile => !profile.editableFields.includes(field));
  if (locked.length > 0) {
    const source = locked.length === 1 ? locked[0] : (directoryProfile(keep, fold) ?? keep);
    return { kind: 'fixed', profileId: source.id, value: value(source) };
  }
  if ((value(keep) ?? '').trim().toLowerCase() === (value(fold) ?? '').trim().toLowerCase()) {
    return { kind: 'same', value: value(keep) };
  }
  return {
    kind: 'choice',
    options: [
      { profileId: keep.id, value: value(keep) },
      { profileId: fold.id, value: value(fold) },
    ],
  };
}

/** The side `joinProfiles` takes for a value: the kept profile's, unless the technician picked the other one's. */
export function joinSide(rule: JoinValueRule, pickedProfileId: string | null, foldId: string): JoinSide {
  return rule.kind === 'choice' && pickedProfileId === foldId ? JoinSide.OTHER_PROFILE : JoinSide.KEPT_PROFILE;
}

/** The profile whose value the joined profile shows under a rule, given the pick (the kept one when nothing is picked). */
export function shownProfileId(rule: JoinValueRule, pickedProfileId: string | null, keepId: string): string {
  if (rule.kind === 'fixed') return rule.profileId;
  if (rule.kind === 'choice' && pickedProfileId && rule.options.some(option => option.profileId === pickedProfileId)) {
    return pickedProfileId;
  }
  return keepId;
}

/**
 * Which profile stays when the technician has not picked: the backend's suggestion, the profile with more live
 * directory accounts, then the older one (A18). A suggestion that names neither of the two is ignored.
 */
export function keptProfileId(
  pair: { readonly pageId: string; readonly otherId: string },
  picked: string | null,
  suggestedKeepId: string | null | undefined,
): string {
  const ids = [pair.pageId, pair.otherId];
  if (picked && ids.includes(picked)) return picked;
  if (suggestedKeepId && ids.includes(suggestedKeepId)) return suggestedKeepId;
  return pair.pageId;
}

/** The counts of `JoinPreview.moves` that phase 1 fills. */
export interface JoinMoveCounts {
  readonly directoryAccounts: number;
  readonly phones: number;
  readonly aliases: number;
}

const plural = (count: number, one: string, many: string) => `${formatCount(count)} ${pluralNoun(count, one, many)}`;

/**
 * What moves onto the profile that stays, one line per kind, counts of 0 shown as 0 (CONTRACT.md 0.12 §2).
 *
 * TODO(17tkuw64b11, 17tkuw64b10): devices and tickets. `moves.devices` and `moves.tickets` are 0 until "Every device
 * has a primary user" and "Every ticket knows who raised it", so phase 1 leaves both lines out.
 */
export function moveLines(
  moves: JoinMoveCounts,
  tense: 'preview' | 'done' = 'preview',
): { key: string; label: string; value: string }[] {
  const done = tense === 'done';
  return [
    {
      key: 'directoryAccounts',
      label: 'Directory accounts',
      value: done
        ? plural(moves.directoryAccounts, 'account moved over', 'accounts moved over')
        : plural(moves.directoryAccounts, 'account moves over', 'accounts move over'),
    },
    {
      key: 'phones',
      label: 'Phones',
      value: done
        ? plural(moves.phones, 'number added', 'numbers added')
        : plural(moves.phones, 'number is added', 'numbers are added'),
    },
    {
      key: 'aliases',
      label: 'Addresses',
      value: done
        ? plural(moves.aliases, 'address became an alias', 'addresses became aliases')
        : plural(moves.aliases, 'address becomes an alias', 'addresses become aliases'),
    },
  ];
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The Joined step's banner. The two profiles go by the names they had before the join: the profile that stays may
 * have taken the other one's name, and "Joanna Joincheck and Joanna Joincheck are one profile now" names nobody.
 */
export function joinedSummary(outcome: {
  readonly foldedName: string;
  readonly keptNameBefore: string;
  readonly keptName: string;
}): { title: string; description: string } {
  const title = sameName(outcome.foldedName, outcome.keptNameBefore)
    ? `The two profiles of ${outcome.keptName} are one now`
    : `${outcome.foldedName} and ${outcome.keptNameBefore} are one profile now`;
  const oldLinks = sameName(outcome.foldedName, outcome.keptName)
    ? `Old links to the profile that moved open ${outcome.keptName}.`
    : `Old links to ${outcome.foldedName} open ${outcome.keptName}.`;
  return { title, description: `Recorded in Access changes with your name. ${oldLinks}` };
}

/** The first name the wizard addresses the person by: "This Is Ana" on a candidate row. */
export function firstNameOf(profile: { readonly firstName?: string | null; readonly displayName: string }): string {
  return profile.firstName?.trim() || profile.displayName.trim().split(/\s+/)[0] || profile.displayName;
}

/** An Access changes row as the note of a join reads it (CONTRACT.md 0.12 §5: `PROFILES_JOINED` details). */
export interface AccessChangeRow {
  readonly action: string;
  readonly at: string;
  readonly actor?: {
    readonly firstName?: string | null;
    readonly lastName?: string | null;
    readonly email: string;
  } | null;
  readonly details: readonly { readonly key: string; readonly value: string }[];
}

/** The note of a join on the kept profile (F137): the newest `PROFILES_JOINED` row, newest first as the API lists. */
export function latestJoin(
  rows: readonly AccessChangeRow[],
): { foldedName: string; at: string; actorName: string | null } | null {
  const row = rows.find(candidate => candidate.action === AccessChangeAction.PROFILES_JOINED);
  if (!row) return null;
  const foldedName = row.details.find(detail => detail.key === 'foldedName')?.value?.trim() || 'another profile';
  const actor = row.actor;
  const actorName = actor ? [actor.firstName, actor.lastName].filter(Boolean).join(' ') || actor.email : null;
  return { foldedName, at: row.at, actorName };
}
