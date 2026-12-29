import { addDays } from 'date-fns';
import {
  LinkedAccountState,
  LinkedSystem,
  LinkMatch,
  OrgUserStatus,
  PhoneType,
  TopAdminState,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate } from '@/lib/format-date';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';
import { CONTACT_TAG, deprovisionedTag, linkedSystemName, phoneTypeLabel } from './profile-presentation';
import { firstAndCount, topAdminRole, userStatusTag } from './user-presentation';

/**
 * The words of a person's page (17tkuw6j0au; Figma "IAM 20261225", 3.1 to 3.12 and 7.1 to 7.5): the user page and the
 * contact page.
 */

/** The label of a phone's own cell, "Work Phone"; "Mobile" says it is a phone by itself. */
export function phoneCellLabel(type: string): string {
  const label = phoneTypeLabel(type);
  return type === PhoneType.MOBILE ? label : `${label} Phone`;
}

/** "Priya R. +1": the first of several, counted; null when there are none. */
export function firstPlusMore(names: readonly string[]): string | null {
  if (names.length === 0) return null;
  const { first, more } = firstAndCount(names);
  return more > 0 ? `${first} +${more}` : first;
}

/** The line under the name: "Operations Manager at Northwind Logistics", or the part of it that is known. */
export function personSubtitle(
  jobTitle: string | null | undefined,
  customers: readonly { readonly name: string }[],
): string | undefined {
  const customer = firstPlusMore(customers.map(({ name }) => name));
  if (jobTitle && customer) return `${jobTitle} at ${customer}`;
  return jobTitle || customer || undefined;
}

/** A person with no directory link in any state, the unlinked ones included: added by hand, or moved from a customer. */
export function isContact(linkedAccounts: readonly unknown[]): boolean {
  return linkedAccounts.length === 0;
}

/** "Microsoft 365", "Microsoft 365 and Google Workspace"; each directory once. */
export function directoryNames(systems: readonly string[]): string {
  return [...new Set(systems)].map(linkedSystemName).join(' and ');
}

/** How long a directory keeps a deleted account that can still be restored. */
const RESTORE_DAYS = {
  [LinkedSystem.MICROSOFT_365]: 30,
  [LinkedSystem.GOOGLE_WORKSPACE]: 20,
} satisfies Record<LinkedSystem, number>;

/**
 * The notice of a deprovisioned person: where and when the account went, and that restoring it brings the person back
 * to this profile, while the directory still can (`restore` is null once it cannot).
 */
export function deletedNotice(
  person: { readonly name: string; readonly since: Instant; readonly systems: readonly string[] },
  now: Date = new Date(),
): { title: string; restore: string | null } {
  const since = parseInstant(person.since);
  const systems = [...new Set(person.systems)];
  const where = systems.length > 0 ? directoryNames(systems) : 'the directory';
  const open = systems.flatMap(system => {
    const days = presentationFor(RESTORE_DAYS, system);
    return days !== undefined && since && now < addDays(since, days)
      ? [`in ${linkedSystemName(system)} within ${days} days`]
      : [];
  });
  return {
    title: `Deleted in ${where} on ${formatDate(since)}`,
    restore:
      open.length > 0
        ? `If the account is restored ${open.join(' or ')}, ${person.name} returns to this same profile.`
        : null,
  };
}

const HOW_LINKED = {
  [LinkMatch.AUTO]: 'Auto',
  [LinkMatch.HAND]: 'Manually',
} satisfies Record<LinkMatch, string>;

/** How Linked: by the sync, or by a technician. */
export function howLinkedLabel(matchedBy: string): string {
  return presentationFor(HOW_LINKED, matchedBy) ?? matchedBy;
}

/** A link the page draws a row for: every one but an unlinked account, which is under Left out. */
export function isKeptLink(state: string): boolean {
  return state !== LinkedAccountState.UNLINKED;
}

/**
 * A linked account's status is its account's in the directory. A link whose account is gone from there has no account
 * to ask, and one whose account the answer does not hold says what the link knows.
 */
export function linkedAccountStatus(linkState: string, accountStatus: string | null | undefined): string {
  if (linkState === LinkedAccountState.GONE) return userStatusTag(OrgUserStatus.DEPROVISIONED).label;
  if (accountStatus) return userStatusTag(accountStatus).label;
  return userStatusTag(
    linkState === LinkedAccountState.BLOCKED_IN_SYSTEM ? OrgUserStatus.SUSPENDED : OrgUserStatus.ACTIVE,
  ).label;
}

/** Whether a directory account still lives in its directory: the ones with a card, groups and licences to show. */
export function isLiveAccount(account: { readonly status: string }): boolean {
  return account.status !== OrgUserStatus.DEPROVISIONED;
}

/** Summary's Status, only when it is not a plain user's: the account's own status is on its directory's card. */
export function personStatus(person: {
  readonly notAPerson: boolean;
  readonly deprovisionedSince: unknown;
  readonly linkedAccounts: readonly unknown[];
}): string | null {
  if (person.notAPerson) return 'Left out';
  if (person.deprovisionedSince) return deprovisionedTag().label;
  return isContact(person.linkedAccounts) ? CONTACT_TAG.label : null;
}

const NOT_AVAILABLE = 'Not available';

/**
 * A value the directory is asked for live (Department, Manager): null where it has none, and "Not available" where
 * `details` is absent, as the read failed.
 */
export function liveDetailValue(details: object | null | undefined, value: string | null | undefined): string | null {
  return details ? value || null : NOT_AVAILABLE;
}

/**
 * Admin Role: every admin role the account holds, the provider's top one first. `details` is the live read of the
 * others: absent (failed, or the provider did not answer), the value is what is stored, or that it is not available.
 */
export function adminRoleValue(
  topAdmin: string,
  source: string,
  details: { readonly otherAdminRoles: readonly string[] | null | undefined } | null | undefined,
): string {
  const top = topAdminRole(topAdmin, source);
  const roles = [...(top ? [top] : []), ...(details?.otherAdminRoles ?? [])];
  if (roles.length > 0) return roles.join(', ');
  if (!details) return NOT_AVAILABLE;
  return topAdmin === TopAdminState.NOT_READABLE || !details.otherAdminRoles ? 'Not readable' : 'None';
}
