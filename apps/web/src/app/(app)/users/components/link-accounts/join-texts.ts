import { JoinBlock, LinkedSystem, ProfileOrigin } from '@/generated/schema-enums';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';
import { pluralize } from '@/lib/pluralize';
import { isLiveLink, linkedSystemName } from '../../utils/profile-presentation';
import type { JoinSideProfile, JoinValueRule } from './join-presentation';

/**
 * The words of the Join Profiles modal (Figma "IAM", screens 2.3, 2.5, 4.2, 4.6 and 10.5), each built from the two
 * profiles. Two things go past the frames, which draw Microsoft 365 only and one kind of refusal: a text names the
 * directory the account is really in, and every block reads as one sentence of the form of 2.5.
 */

export const JOIN_PROFILES_TITLE = 'Join Profiles';

/** A profile of the pair, as the modal's texts read it. */
export interface JoinProfile extends JoinSideProfile {
  readonly email: string | null | undefined;
  readonly createdBy: string;
  readonly createdAt: Instant;
  readonly notAPerson: boolean;
  readonly customers: readonly { readonly organizationId: string; readonly name: string }[];
}

/** What comes over from the profile that folds (`JoinPreview.moves`). */
export interface JoinMoves {
  readonly directoryAccounts: number;
  readonly phones: number;
  readonly aliases: number;
  readonly devices: number;
  readonly tickets: number;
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

const hasLiveAccount = (profile: JoinSideProfile) => liveAccountCount(profile) > 0;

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
  const accounts = liveAccountCount(first, second) > 0 ? 'accounts, ' : '';
  return `${who} It keeps all ${accounts}phones, emails, devices and tickets of both.`;
}

/** Two contacts: neither has an account to tell them by, so the modal says what becomes of the other one's address. */
export function joinLinksNote(first: JoinProfile, second: JoinProfile): string | null {
  return liveAccountCount(first, second) === 0 ? 'Links to the other profile will open this one.' : null;
}

/** The label of the choice of the profile that stays: it names the suggestion only when an account is the reason. */
export function joinIntoLabel(
  first: JoinProfile,
  second: JoinProfile,
  suggestedKeepId: string | null | undefined,
): string {
  const suggested = [first, second].find(profile => profile.id === suggestedKeepId);
  const other = suggested && (suggested.id === first.id ? second : first);
  if (!suggested || !other || !hasLiveAccount(suggested) || hasLiveAccount(other)) return 'Join into';
  const systems = liveSystems(suggested);
  return `Join into (the ${systems.length === 1 ? systems[0] : 'directory'} profile is suggested)`;
}

/** A profile's option of "Join into": its name, and what tells it from the other one. */
export function joinIntoOption(profile: JoinProfile, other: JoinProfile): string {
  const name = profile.displayName;
  if (hasLiveAccount(profile)) {
    if (!hasLiveAccount(other)) return name;
    const systems = listText(liveSystems(profile));
    // Two tenants of one directory: the system does not tell them apart, the address does.
    return `${name} (${systems === listText(liveSystems(other)) && profile.email ? profile.email : systems})`;
  }
  if (hasLiveAccount(other)) return `${name} (${madeByHand(profile) ? 'by hand' : 'no account'})`;
  const made = parseInstant(profile.createdAt)?.getTime();
  const otherMade = parseInstant(other.createdAt)?.getTime();
  return made !== undefined && otherMade !== undefined && made < otherMade ? `${name} (added first)` : name;
}

/** The name and title nobody picks: the directory's stay. Null when neither is fixed. */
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
  const verb = fixed.length === 1 ? 'stays' : 'stay';
  return `${subject.charAt(0).toUpperCase()}${subject.slice(1)} ${verb} as in ${system ?? 'the directory'}: ${values}.`;
}

/** What the profile that stays gets from the other one; a kind with nothing to bring is left out. */
export function joinMovesText(keep: JoinProfile, fold: JoinProfile, moves: JoinMoves): string {
  const parts = (
    [
      [moves.directoryAccounts, 'account'],
      [moves.phones, 'phone'],
      [moves.aliases, 'email'],
      [moves.devices, 'device'],
      [moves.tickets, 'ticket'],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, noun]) => pluralize(count, noun));
  const what = listText(parts) || 'nothing new';
  const contacts = liveAccountCount(keep, fold) === 0;
  if (contacts && sameName(keep, fold)) return `From the other ${fold.displayName} profile: ${what}.`;
  if (contacts) return `From ${fold.displayName}, ${keep.displayName} gets ${what}.`;
  return `From the ${fold.displayName} profile ${originText(fold)}: ${what}.`;
}

/**
 * The way back. Not the drawn text ("To undo, unlink the account, then mark it as a person"): the backend gives a
 * marked account a new, empty profile (`markAccountAsPerson`), so what came over never goes back.
 *
 * TODO(CU-17tkuw6hqk3, PM): the copy.
 */
export function joinUndoText(keptName: string, keep: JoinProfile, fold: JoinProfile): string {
  const accounts = liveAccountCount(keep, fold);
  if (accounts === 0) return "You can't undo this. Neither profile has a directory account to unlink.";
  const account = accounts === 1 ? `The ${liveSystems(keep, fold)[0]} account` : 'A directory account';
  return (
    `You can't fully undo this. ${account} can be unlinked on ${keptName}'s page and marked as a person, but it gets ` +
    `a new, empty profile: phones, notes, tickets and devices stay with ${keptName}.`
  );
}

const withEmail = (profile: JoinProfile) =>
  profile.email ? `${profile.displayName} (${profile.email})` : profile.displayName;

/** The directory both profiles have an account in, by name; a mix reads "directory". */
function sharedSystem(first: JoinProfile, second: JoinProfile): string {
  const others = liveSystems(second);
  const shared = liveSystems(first).filter(system => others.includes(system));
  return shared.length === 1 ? shared[0] : 'directory';
}

function markedNotAPerson(first: JoinProfile, second: JoinProfile): string {
  const marked = [first, second].filter(profile => profile.notAPerson);
  if (marked.length === 1 && !sameName(first, second)) return `${marked[0].displayName} is marked as not a person`;
  return marked.length === 2 ? 'both are marked as not a person' : 'one of them is marked as not a person';
}

/**
 * Why this pair cannot be joined, both named with their addresses; null when the preview reports no block. Only the
 * same-directory one is drawn (2.5).
 *
 * TODO(CU-17tkuw6hqk3, PM): the copy of the other three.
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
      return `${pair}: ${markedNotAPerson(first, second)}.`;
    case JoinBlock.NO_COMMON_CUSTOMER:
      return `${pair}: they have no customer in common.`;
    case JoinBlock.BOTH_HAVE_SIGN_IN:
      return `${pair}: both can sign in, so they stay separate.`;
    default:
      return `${pair}.`;
  }
}

/** One profile of a pair that cannot be joined: who it is, and the account that stands in the way. */
export function blockedOption(profile: JoinProfile): { label: string; description: string } {
  const systems = liveSystems(profile);
  const where = customersText(profile.customers);
  const at = where ? ` at ${where}` : '';
  if (systems.length === 0) {
    return {
      label: `${profile.displayName}, ${originText(profile)}`,
      description: `${profile.email ? `${profile.email}, no` : 'No'} directory account${at}.`,
    };
  }
  const accounts = `${listText(systems)} ${liveAccountCount(profile) === 1 ? 'account' : 'accounts'}`;
  return {
    label: `${profile.displayName}, from ${listText(systems)}`,
    description: `${[profile.email, accounts].filter(Boolean).join(', ')}${at}.`,
  };
}

/** The toast of a join that landed: whose profile is part of whose now, by the names they had before it. */
export function joinedText(keep: JoinProfile, fold: JoinProfile, keptName: string): string {
  if (!sameText(fold.displayName, keptName)) return `${fold.displayName} is now part of ${keptName}.`;
  // Two contacts: "added by hand" is true of both and tells neither.
  if (liveAccountCount(keep, fold) === 0) return `The other ${fold.displayName} profile is now part of ${keptName}.`;
  return `The ${fold.displayName} profile ${originText(fold)} is now part of ${keptName}.`;
}
