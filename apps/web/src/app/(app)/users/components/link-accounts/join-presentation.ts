import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  AccessChangeAction,
  JoinSide,
  LinkedSystem,
  MatchHint,
  MatchLikelihood,
  ProfileField,
  ProfileOrigin,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { isLiveLink } from '../../utils/profile-presentation';

/**
 * The rules of joining two profiles of one person (CONTRACT.md 0.12 §1 `joinCandidates`, `joinPreview`,
 * `joinProfiles`; §2 "Possible duplicates, join, Access changes"; §4), and the words of the Link Accounts page's
 * matches (Figma "IAM", 4.1 and 4.5). The Join Profiles modal's own words are in `join-texts.ts`.
 */

type TagVariant = NonNullable<TagProps['variant']>;

/** "Someone else at…" searches from two characters (CONTRACT.md 0.12 §1; one character is an empty list). */
export const SEARCH_MIN_LENGTH = 2;

/** The search term the API is asked for, or null while it is shorter than the API answers. */
export function candidateSearch(input: string): string | null {
  const term = input.trim();
  return term.length >= SEARCH_MIN_LENGTH ? term : null;
}

const LIKELIHOODS = {
  [MatchLikelihood.LIKELY]: { label: 'Likely', variant: 'warning' },
  [MatchLikelihood.POSSIBLE]: { label: 'Possible', variant: 'grey' },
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
  [MatchHint.PHONE]: 'Same phone',
  [MatchHint.DEVICE]: 'Same device',
} satisfies Record<MatchHint, string>;

/** Each reason two profiles may be one person, in words ("Same surname"); a hint this build does not know as its code. */
export function matchReasonLabels(reasons: readonly string[]): string[] {
  return reasons.map(reason => presentationFor(MATCH_HINTS, reason) ?? reason);
}

/** Why a candidate may be this person: "Same phone, same surname". Empty for a search result with no reason. */
export function matchReasonsText(reasons: readonly string[]): string {
  return matchReasonLabels(reasons)
    .map((label, index) => (index === 0 ? label : `${label.charAt(0).toLowerCase()}${label.slice(1)}`))
    .join(', ');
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

/** A refusal as `joinProfiles` returns it in `userErrors` (CONTRACT.md 0.12 §4). */
export interface JoinUserError {
  readonly code: string;
  readonly message: string;
}

/**
 * What a refused join means for the modal:
 * - `gone`: one of the two was joined or removed meanwhile, so there is no pair left to join;
 * - `refused`: the pair is still there; its preview is read again, since it says what changed or what stands in the way.
 */
export type JoinRefusal = { readonly kind: 'gone' } | { readonly kind: 'refused'; readonly message: string };

const PAIR_GONE_CODES: ReadonlySet<string> = new Set(['PROFILE_FOLDED', 'PROFILE_NOT_FOUND', 'JOIN_SAME_PROFILE']);

export function joinRefusal(errors: readonly JoinUserError[]): JoinRefusal {
  if (errors.some(error => PAIR_GONE_CODES.has(error.code))) {
    return { kind: 'gone' };
  }
  if (errors.some(error => error.code === 'JOIN_CHANGED_MEANWHILE')) {
    return { kind: 'refused', message: 'One of them changed while joining. Nothing was saved. Try again.' };
  }
  const messages = [...new Set(errors.map(error => error.message.trim()).filter(Boolean))].join(' ');
  return { kind: 'refused', message: messages || 'Nothing was saved. Try again.' };
}

/** What the rules need of each of the two profiles to tell how the name and the title come out. */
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
  pair: { readonly firstId: string; readonly secondId: string },
  picked: string | null,
  suggestedKeepId: string | null | undefined,
): string {
  const ids = [pair.firstId, pair.secondId];
  if (picked && ids.includes(picked)) return picked;
  if (suggestedKeepId && ids.includes(suggestedKeepId)) return suggestedKeepId;
  return pair.firstId;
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
