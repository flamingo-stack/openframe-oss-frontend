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
} satisfies Record<HeldEmailReason, ReasonPresentation>;

export function heldEmailReasonTag(reason: string | null | undefined): ReasonPresentation {
  return presentationFor(REASON_PRESENTATION, reason) ?? { label: reason ?? '', variant: 'grey' };
}

/** The STATUS funnel's options, in the order the reasons read. */
export const HELD_REASON_FILTER_OPTIONS = [
  HeldEmailReason.UNKNOWN_SENDER,
  HeldEmailReason.NO_CUSTOMER,
  HeldEmailReason.FORWARDED_BY_HAND,
  HeldEmailReason.FAILED_DMARC,
  HeldEmailReason.LOOP,
].map(reason => ({ id: reason, label: REASON_PRESENTATION[reason].label, value: reason }));

/**
 * The funnel's selection as the API takes it: `heldEmails(reason:)` filters by one reason (contract part D, Open point
 * 8), so a tick replaces the one before it, and Select All (every reason) is no filter at all.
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
      'They were forwarded but did not become tickets: an unknown sender, no customer, forwarded by hand or failed DMARC.',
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
};

/** The sentence for a release or discard the server refused (`userErrors`), from its code. */
export function heldEmailErrorMessage(error: { code?: string | null; message?: string | null }): string {
  return (error.code ? HELD_EMAIL_ERROR_COPY[error.code] : undefined) ?? (error.message || 'Try again in a moment.');
}

/** The codes after which the row is gone from the queue: the list is read again. */
export const HELD_EMAIL_GONE_CODES: readonly string[] = ['HELD_EMAIL_NOT_FOUND', 'HELD_EMAIL_ALREADY_RESOLVED'];
