import { JoinBlock, LinkedSystem, ProfileOrigin } from '@/generated/schema-enums';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';
import { pluralize } from '@/lib/pluralize';
import { isLiveLink, linkedSystemName } from '../../utils/profile-presentation';
import type { JoinSideProfile, JoinValueRule } from './join-presentation';

/**
 * The words of the Join Profiles modal (Figma "IAM 20261225", screens 2.3, 2.5, 2.9, 4.2, 4.6, 10.1 and 10.5), each
 * built from the two profiles. The frames draw Microsoft 365 only: a text names the directory the account is really in.
 */

export const JOIN_PROFILES_TITLE = 'Join Profiles';

/** For every pair: the backend has no way back, whichever of the two holds the account. */
export const JOIN_UNDO_TEXT = "You can't undo this.";

/** A profile of the pair, as the modal's texts read it. */
export interface JoinProfile extends JoinSideProfile {
  readonly email: string | null | undefined;
  readonly createdBy: string;
  readonly createdAt: Instant;
  readonly notAPerson: boolean;
  readonly customers: readonly { readonly organizationId: string; readonly name: string }[];
}

// Microsoft 365 first: with two directories its account gives the name and title (CONTRACT.md A33).
const SYSTEM_ORDER: readonly string[] = [LinkedSystem.MICROSOFT_365, LinkedSystem.GOOGLE_WORKSPACE];

const systemRank = (system: string) => {
  const index = SYSTEM_ORDER.indexOf(system);
  return index === -1 ? SYSTEM_ORDER.length : index;
};

/** The directories a profile has a live account in, by name, Microsoft 365 first, each once. */
export function liveSystems(...profiles: readonly Pick<JoinSideProfile, 'linkedAccounts'>[]): string[] {
  const systems = profiles.flatMap(profile =>
    profile.linkedAccounts.filter(link => isLiveLink(link.state)).map(link => link.system),
  );
  return [...new Set(systems)].sort((a, b) => systemRank(a) - systemRank(b)).map(linkedSystemName);
}

const liveAccountCount = (...profiles: readonly JoinSideProfile[]) =>
  profiles.reduce((count, profile) => count + profile.linkedAccounts.filter(link => isLiveLink(link.state)).length, 0);

/**
 * Whether the technician picks which profile stays: only between two with no directory account (4.6). With one, the
 * directory gives the name and the title and the rest of both is kept, so either choice ends in the same person (2.3).
 */
export const picksKeptProfile = (first: JoinSideProfile, second: JoinSideProfile): boolean =>
  liveAccountCount(first, second) === 0;

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const sameName = (a: JoinSideProfile, b: JoinSideProfile) => sameText(a.displayName, b.displayName);

/** "A", "A and B", "A, B and C". */
export function listText(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Whether the profile was typed in by a person: a contact, or one moved from the customer record. */
const madeByHand = (profile: JoinProfile) =>
  profile.createdBy === ProfileOrigin.HAND || profile.createdBy === ProfileOrigin.MIGRATION;

/** Where a profile stands, to follow "profile": "in Microsoft 365", "added by hand", "with no directory account". */
function originText(profile: JoinProfile): string {
  const systems = liveSystems(profile);
  if (systems.length > 0) return `in ${listText(systems)}`;
  return madeByHand(profile) ? 'added by hand' : 'with no directory account';
}

/**
 * The customers a person's profiles are at, for "at {customer}": one by name, two by both names, more as "A and 3 other
 * customers". Null when there is none.
 */
export function customersText(customers: readonly { readonly name: string }[]): string | null {
  const [first] = customers;
  if (!first) return null;
  if (customers.length <= 2) return listText(customers.map(customer => customer.name));
  return `${first.name} and ${pluralize(customers.length - 1, 'other customer')}`;
}

/** Who becomes one, where, and that nothing is lost. A pair is joined only at a customer both are at. */
export function joinIntro(first: JoinProfile, second: JoinProfile): string {
  const common = first.customers.filter(customer =>
    second.customers.some(other => other.organizationId === customer.organizationId),
  );
  const where = customersText(common);
  const at = where ? ` at ${where}` : '';
  const who = sameName(first, second)
    ? `The two ${first.displayName} profiles become one${at}.`
    : `${first.displayName} and ${second.displayName} become one profile${at}.`;
  const what = picksKeptProfile(first, second) ? 'all phones' : 'the accounts, phones';
  return `${who} It keeps ${what}, emails, devices and tickets of both.`;
}

/** A profile's option of "Join into": its name, and which of the two was there first. */
export function joinIntoOption(profile: JoinProfile, other: JoinProfile): string {
  const made = parseInstant(profile.createdAt)?.getTime();
  const otherMade = parseInstant(other.createdAt)?.getTime();
  const first = made !== undefined && otherMade !== undefined && made < otherMade;
  return first ? `${profile.displayName} (added first)` : profile.displayName;
}

/** The name and title nobody picks: they are the directory's. Null when neither is fixed. */
export function fixedValuesText(
  nameRule: JoinValueRule,
  titleRule: JoinValueRule,
  profiles: readonly JoinProfile[],
): string | null {
  const fixed = [
    { rule: nameRule, label: 'name', missing: 'no name' },
    { rule: titleRule, label: 'job title', missing: 'no job title' },
  ].flatMap(({ rule, label, missing }) =>
    rule.kind === 'fixed' ? [{ label, value: rule.value?.trim() || missing, profileId: rule.profileId }] : [],
  );
  if (fixed.length === 0) return null;
  const source = profiles.find(profile => profile.id === fixed[0].profileId);
  const [system] = source ? liveSystems(source) : [];
  const subject = listText(fixed.map(({ label }) => label));
  const values = fixed.map(({ value }) => value).join(', ');
  const verb = fixed.length === 1 ? 'comes' : 'come';
  return `${subject.charAt(0).toUpperCase()}${subject.slice(1)} ${verb} from ${system ?? 'the directory'}: ${values}.`;
}

const withEmail = (profile: JoinProfile) =>
  profile.email ? `${profile.displayName} (${profile.email})` : profile.displayName;

/** The directory both profiles have an account in, by name; a mix reads "directory". */
function sharedSystem(first: JoinProfile, second: JoinProfile): string {
  const others = liveSystems(second);
  const shared = liveSystems(first).filter(system => others.includes(system));
  return shared.length === 1 ? shared[0] : 'directory';
}

/**
 * Why this pair cannot be joined; null when the preview reports no block. The two that turn on an account name both
 * profiles with their addresses (2.5, 2.9), the others say what is wrong of the two (10.1).
 */
export function joinBlockText(
  blockedBy: string | null | undefined,
  first: JoinProfile,
  second: JoinProfile,
): string | null {
  if (!blockedBy) return null;
  const pair = `${withEmail(first)} and ${withEmail(second)} can't be joined`;
  switch (blockedBy) {
    case JoinBlock.SAME_DIRECTORY:
      return `${pair}: each has their own ${sharedSystem(first, second)} account. To join them, unlink one of the accounts on its user page first.`;
    case JoinBlock.NOT_A_PERSON:
      return "One of them is marked Not a person, so they can't be joined.";
    case JoinBlock.NO_COMMON_CUSTOMER:
      return "These two people are at different customers, so they can't be joined.";
    case JoinBlock.BOTH_HAVE_SIGN_IN:
      return `${pair}: each has a separate sign-in to Fae. They stay two profiles.`;
    default:
      return `${pair}.`;
  }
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

/** The refusals the preview reports too: both say it in the same words. */
const REFUSED_BLOCKS: Readonly<Record<string, JoinBlock>> = {
  JOIN_SAME_DIRECTORY: JoinBlock.SAME_DIRECTORY,
  JOIN_NOT_A_PERSON: JoinBlock.NOT_A_PERSON,
  JOIN_NO_COMMON_CUSTOMER: JoinBlock.NO_COMMON_CUSTOMER,
  JOIN_BOTH_HAVE_SIGN_IN: JoinBlock.BOTH_HAVE_SIGN_IN,
};

export function joinRefusal(errors: readonly JoinUserError[], first: JoinProfile, second: JoinProfile): JoinRefusal {
  if (errors.some(error => PAIR_GONE_CODES.has(error.code))) return { kind: 'gone' };
  if (errors.some(error => error.code === 'JOIN_CHANGED_MEANWHILE')) {
    return { kind: 'refused', message: 'One of them changed while joining. Nothing was saved. Try again.' };
  }
  const texts = errors.map(({ code, message }) => joinBlockText(REFUSED_BLOCKS[code], first, second) ?? message.trim());
  const message = [...new Set(texts.filter(Boolean))].join(' ');
  return { kind: 'refused', message: message || 'Nothing was saved. Try again.' };
}

/** The toast of a join that landed: whose profile is part of whose now, by the names they had before it. */
export function joinedText(keep: JoinProfile, fold: JoinProfile, keptName: string): string {
  if (!sameText(fold.displayName, keptName)) return `${fold.displayName} is now part of ${keptName}.`;
  // Two contacts: "added by hand" is true of both and tells neither.
  if (picksKeptProfile(keep, fold)) return `The other ${fold.displayName} profile is now part of ${keptName}.`;
  return `The ${fold.displayName} profile ${originText(fold)} is now part of ${keptName}.`;
}
