import type { TagProps } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isSameDay } from 'date-fns';
import { deletedLabel } from '@/app/(app)/cloud-tenant-management/utils/tenant-presentation';
import {
  DirectoryFeed,
  DirectoryReadability,
  OrgUserSource,
  OrgUserStatus,
  OrgUserStatusReason,
  SecondFactorState,
  TopAdminState,
} from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate } from '@/lib/format-date';
import { type Instant, parseInstant } from '@/lib/graphql-scalars';

type TagVariant = NonNullable<TagProps['variant']>;

const STATUS_TAGS = {
  [OrgUserStatus.ACTIVE]: { label: 'Active', variant: 'success' },
  [OrgUserStatus.PROVISIONED]: { label: 'Provisioned', variant: 'grey' },
  [OrgUserStatus.SUSPENDED]: { label: 'Suspended', variant: 'warning' },
  [OrgUserStatus.DEPROVISIONED]: { label: 'Deprovisioned', variant: 'error' },
} satisfies Record<OrgUserStatus, { label: string; variant: TagVariant }>;

/** The status tag; a status this build does not know yet renders as itself in grey. */
export function userStatusTag(status: string): { label: string; variant: TagVariant } {
  return presentationFor(STATUS_TAGS, status) ?? { label: status, variant: 'grey' };
}

/** A tag is for a status that needs attention (design, 28 Dec 2026): Active and Provisioned are plain words. */
export function statusNeedsTag(status: string): boolean {
  return status !== OrgUserStatus.ACTIVE && status !== OrgUserStatus.PROVISIONED;
}

const STATUS_REASONS = {
  [OrgUserStatusReason.SIGN_IN_BLOCKED]: 'Sign-in blocked',
  [OrgUserStatusReason.SUSPENDED_BY_ADMIN]: 'Suspended by an admin',
  [OrgUserStatusReason.SUSPENDED_BY_PROVIDER]: 'Suspended by Google',
  [OrgUserStatusReason.ARCHIVED]: 'Archived',
  [OrgUserStatusReason.DISABLED]: 'Disabled',
  [OrgUserStatusReason.INVITATION_PENDING]: 'Invitation not accepted yet',
  [OrgUserStatusReason.NEVER_SIGNED_IN]: 'Never signed in',
} satisfies Record<OrgUserStatusReason, string>;

/**
 * The status tag's tooltip: what the provider did, then its own words for it (Google's `suspensionReason`), or null
 * when there is nothing to add to the tag.
 */
export function userStatusTooltip(reason: string | null | undefined, detail: string | null | undefined): string | null {
  const parts = [presentationFor(STATUS_REASONS, reason) ?? reason, detail].filter(Boolean);
  return parts.length > 0 ? parts.join(': ') : null;
}

/** Why a last sign-in is empty, when it is not "never" (contract §2). */
function unreadableSignIn(signInData: string): string | null {
  if (signInData === DirectoryReadability.NEEDS_ENTRA_P1) return 'Needs Entra ID P1';
  if (signInData === DirectoryReadability.NOT_CONSENTED) return 'Not permitted';
  return null;
}

/** "5 min" / "3 h" within a day (Figma 733:99047), the calendar date after. */
function relativeSignIn(at: Date, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`;
  return formatDate(at);
}

/** "Today" on the day itself (Figma 1014:1222), the calendar date otherwise. */
function calendarSignIn(at: Date, now: Date): string {
  return isSameDay(at, now) ? 'Today' : formatDate(at);
}

/**
 * The last sign-in as a row or the user page shows it. Null when the provider holds none: "Needs Entra ID P1" or
 * "Not permitted" when it could not be read, "Never" when it was read and is empty.
 */
export function lastSignInLabel(
  lastSignInAt: Instant | null | undefined,
  signInData: string,
  form: 'relative' | 'calendar',
  now: Date = new Date(),
): string {
  const at = lastSignInAt ? parseInstant(lastSignInAt) : null;
  if (at) return form === 'relative' ? relativeSignIn(at, now) : calendarSignIn(at, now);
  return unreadableSignIn(signInData) ?? 'Never';
}

const TOP_ADMIN_ROLES = {
  [OrgUserSource.MICROSOFT_365]: 'Global admin',
  [OrgUserSource.GOOGLE_WORKSPACE]: 'Super admin',
  [OrgUserSource.OPENFRAME]: null,
} satisfies Record<OrgUserSource, string | null>;

/** The role tag under the name: only the provider's top admin role, named as the provider names it. */
export function topAdminRole(topAdmin: string, source: string): string | null {
  return topAdmin === TopAdminState.YES ? (presentationFor(TOP_ADMIN_ROLES, source) ?? null) : null;
}

/** The user page's "Top admin": No when not held, never "not an admin" — other roles are not read (brief). */
export function topAdminValue(topAdmin: string, source: string): string {
  if (topAdmin === TopAdminState.NOT_READABLE) return 'Not readable';
  return topAdminRole(topAdmin, source) ?? 'No';
}

const SECOND_FACTOR = {
  [SecondFactorState.ENROLLED]: 'Registered',
  [SecondFactorState.NOT_ENROLLED]: 'No second factor registered',
  [SecondFactorState.NOT_READABLE]: 'Not readable',
} satisfies Record<SecondFactorState, string>;

export function secondFactorValue(state: string): string {
  return presentationFor(SECOND_FACTOR, state) ?? state;
}

/**
 * The line under an account's name: its mailbox, else the name it signs in with. A Microsoft 365 account without a
 * mailbox has no email but still a user principal name; a Google account's sign-in name is its primary email anyway.
 */
export function accountAddress(account: {
  readonly email?: string | null;
  readonly signInName?: string | null;
}): string | null {
  return account.email ?? account.signInName ?? null;
}

/** The mark in front of an account's name says which console it lives in: none for a user added in OpenFrame (brief). */
export function providerMarks(source: string): string[] {
  return source === OrgUserSource.OPENFRAME ? [] : [source];
}

/**
 * A group a stored membership still names after the provider deleted it. The reference keeps no name, so its id,
 * marked as a deleted rule value is.
 */
export function groupRefName(group: { readonly id: string; readonly name: string | null | undefined }): string {
  return group.name ?? deletedLabel(group.id);
}

/** "Name +2": the first of several, counted. The empty mark when there are none. */
export function firstAndCount(names: readonly string[]): { first: string; more: number } {
  return names.length === 0 ? { first: EMPTY_VALUE, more: 0 } : { first: names[0], more: names.length - 1 };
}

const FEED_TAGS = {
  [DirectoryFeed.PUSH]: { label: 'Live', variant: 'success' },
  // D8: no live feed is not an error, so not red.
  [DirectoryFeed.AUDIT_STREAM]: { label: 'No push', variant: 'grey' },
  [DirectoryFeed.POLLING]: { label: 'Polling', variant: 'grey' },
} satisfies Record<DirectoryFeed, { label: string; variant: TagVariant }>;

/** How a group's changes reach OpenFrame (per connection, contract §3). */
export function groupFeedTag(feed: string): { label: string; variant: TagVariant } {
  return presentationFor(FEED_TAGS, feed) ?? { label: feed, variant: 'grey' };
}
