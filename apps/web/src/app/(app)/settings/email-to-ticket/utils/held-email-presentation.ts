// What a held email reads as (contract part D): the reason tag, the reason funnel, the waiting-for-review notice and
// the sentences of a refused release or discard. Tables are keyed by the schema enums with `satisfies`, so a widened
// enum stops type-checking until it has an answer; values reach the UI as plain strings, read through
// `presentationFor`.

import type { Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ComponentProps } from 'react';
import { HeldEmailReason } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { pluralNoun } from '@/lib/pluralize';

type TagVariant = NonNullable<ComponentProps<typeof Tag>['variant']>;

interface ReasonPresentation {
  label: string;
  variant: TagVariant;
}

// The tag of the STATUS column (Figma settings 6236-119813): every reason is one a technician has to act on.
const REASON_PRESENTATION = {
  [HeldEmailReason.UNKNOWN_SENDER]: { label: 'Unknown sender', variant: 'error' },
  [HeldEmailReason.NO_CUSTOMER]: { label: 'No customer', variant: 'error' },
  [HeldEmailReason.FAILED_DMARC]: { label: 'Failed DMARC', variant: 'error' },
  [HeldEmailReason.FORWARDED_BY_HAND]: { label: 'Forwarded by hand', variant: 'error' },
  [HeldEmailReason.LOOP]: { label: 'Loop', variant: 'error' },
  [HeldEmailReason.UNVERIFIED_SENDER]: { label: 'Unverified sender', variant: 'error' },
  [HeldEmailReason.SCAN_FAILED]: { label: 'Scan failed', variant: 'error' },
} satisfies Record<HeldEmailReason, ReasonPresentation>;

export function heldEmailReasonTag(reason: string | null | undefined): ReasonPresentation {
  return presentationFor(REASON_PRESENTATION, reason) ?? { label: reason ?? '', variant: 'grey' };
}

// What a reason means, where its label alone does not say (QA 2026-12-01, Q9). The forward prefixes are English only
// for now (backend CU-17tkuw6be6q, Q9): name them all here when the server takes more.
const REASON_HINT = {
  [HeldEmailReason.UNKNOWN_SENDER]: null,
  [HeldEmailReason.NO_CUSTOMER]: null,
  [HeldEmailReason.FAILED_DMARC]: null,
  [HeldEmailReason.LOOP]: null,
  // Stage 7, sender authenticity (saas-lib #1241): no verified stamp of the mailbox's provider, or a DNS error while
  // checking it. The email can still be released.
  [HeldEmailReason.UNVERIFIED_SENDER]:
    "The email did not come through the mailbox's provider (Microsoft 365 or Google Workspace), so OpenFrame cannot verify who sent it. Check that the mailbox is forwarded by the provider itself, not by a rule or another service. Create a ticket only if you trust the sender.",
  // Malware scan of the attachments (backend CU-17tkuw6dt1y): no verdict from the scanner, or an attachment it cannot
  // look into. Malware itself is dropped and never held.
  [HeldEmailReason.SCAN_FAILED]:
    'The attachments could not be checked for malware: the scanner did not answer, or an attachment is encrypted or has macros. Create a ticket only if you trust the attachments. Create Ticket scans it again.',
  [HeldEmailReason.FORWARDED_BY_HAND]:
    "A technician forwarded it by hand: the subject starts with Fw: or Fwd:, the body has the original sender's From: line, and the sender is an active technician of this workspace. Pick the customer and the requester when you create the ticket. A forward that belongs to an open ticket is added to that ticket instead.",
} satisfies Record<HeldEmailReason, string | null>;

/** The hint beside a reason's tag, for the reasons that need one. */
export function heldEmailReasonHint(reason: string | null | undefined): string | null {
  return presentationFor(REASON_HINT, reason) ?? null;
}

/** The STATUS funnel's options, in the order the reasons read. */
export const HELD_REASON_FILTER_OPTIONS = [
  HeldEmailReason.UNKNOWN_SENDER,
  HeldEmailReason.NO_CUSTOMER,
  HeldEmailReason.FORWARDED_BY_HAND,
  HeldEmailReason.FAILED_DMARC,
  HeldEmailReason.UNVERIFIED_SENDER,
  HeldEmailReason.SCAN_FAILED,
  HeldEmailReason.LOOP,
].map(reason => ({ id: reason, label: REASON_PRESENTATION[reason].label, value: reason }));

/**
 * The funnel's selection as the API takes it: `heldEmails(reason:)` filters by one reason (contract part D, Open point
 * 8). The funnel holds one pick itself (`single`); this is the guard for a hand-written URL that names several: the
 * reason just picked replaces them, and every reason at once is no filter at all.
 */
export function pickOneReason(current: readonly string[], next: readonly string[]): string[] {
  if (next.length >= HELD_REASON_FILTER_OPTIONS.length) return [];
  const added = next.find(reason => !current.includes(reason));
  const picked = added ?? next[0];
  return picked ? [picked] : [];
}

export const TICKETS_ON_HOLD_TITLE = 'Tickets on Hold';

/** The notice over the mailbox list and the tickets board (Figma settings 6236-119721, service desk 9288-47241). */
export function heldEmailsNotice(count: number): { title: string; description: string } {
  return {
    title: `${count} ${pluralNoun(count, 'email')} ${count === 1 ? 'is' : 'are'} waiting for review`,
    description:
      'They were forwarded but did not become tickets: an unknown sender, no customer, forwarded by hand, failed DMARC, an unverified sender, or attachments that could not be scanned.',
  };
}

/** Why Create Ticket is off for a row (`canRelease` false): a failed DMARC check can only be discarded [F74]. */
export const RELEASE_UNAVAILABLE_HINT = 'This email failed DMARC: it can only be discarded.';

// The contract leaves the copy to the PM (Q18): the codes a person can act on get a sentence, the rest fall back to
// the server's message.
const HELD_EMAIL_ERROR_COPY: Record<string, string> = {
  HELD_EMAIL_NOT_FOUND: 'This email is no longer held: it expired or was removed.',
  HELD_EMAIL_ALREADY_RESOLVED: 'Someone has already created a ticket from this email or discarded it.',
  HELD_EMAIL_DMARC_DISCARD_ONLY: RELEASE_UNAVAILABLE_HINT,
  HELD_EMAIL_REQUESTER_NOT_FOUND: 'This person is no longer in the directory. Pick another one.',
  ORGANIZATION_NOT_FOUND: 'This customer no longer exists. Pick another one.',
  HELD_EMAIL_MALWARE_DETECTED: 'This email contains malware and was discarded.',
  HELD_EMAIL_SCAN_FAILED: 'The attachments could not be checked right now. Try again in a few minutes.',
};

// An archived customer is refused with ORGANIZATION_NOT_FOUND as well; only the server's message tells it apart
// (`Customer is archived: <id>`, backend CU-17tkuw6be6q, Q8).
const ARCHIVED_CUSTOMER_MESSAGE = /^Customer is archived\b/i;
const ARCHIVED_CUSTOMER_COPY = 'This customer is archived. Restore it in Customers, or pick another one.';

/** The sentence for a release or discard the server refused (`userErrors`), from its code. */
export function heldEmailErrorMessage(error: { code?: string | null; message?: string | null }): string {
  if (error.code === 'ORGANIZATION_NOT_FOUND' && ARCHIVED_CUSTOMER_MESSAGE.test(error.message ?? '')) {
    return ARCHIVED_CUSTOMER_COPY;
  }
  return (error.code ? HELD_EMAIL_ERROR_COPY[error.code] : undefined) ?? (error.message || 'Try again in a moment.');
}

/**
 * The codes after which the row is gone from the queue: the list is read again. Malware found by the scan on release
 * discards the row on the server; a scan with no verdict keeps it held.
 */
export const HELD_EMAIL_GONE_CODES: readonly string[] = [
  'HELD_EMAIL_NOT_FOUND',
  'HELD_EMAIL_ALREADY_RESOLVED',
  'HELD_EMAIL_MALWARE_DETECTED',
];
