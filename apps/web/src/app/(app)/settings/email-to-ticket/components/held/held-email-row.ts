import { graphql, readInlineData } from 'react-relay';
import type { heldEmailRow_email$key } from '@/__generated__/heldEmailRow_email.graphql';
import type { Instant } from '@/lib/graphql-scalars';

/** One held email, as its row and the Create Ticket dialog read it (contract part D, `HeldEmail`). */
export const heldEmailRowFragment = graphql`
  fragment heldEmailRow_email on HeldEmail @inline {
    id
    subject
    senderName
    senderAddress
    reason
    heldAt
    canRelease
    forwardedForAddress
    mailboxAddress
    suggestedPerson {
      accountId
      displayName
      email
      organization {
        organizationId
        name
      }
    }
  }
`;

export interface HeldEmailSuggestion {
  /** The directory account (`org_users` id): the release's requester. */
  accountId: string;
  displayName: string;
  email: string | null;
  /** Null when no customer, or more than one, claims the person: the technician picks one. */
  organization: { id: string; name: string } | null;
}

export interface HeldEmailRow {
  /** The Relay id: what `discardHeldEmail` and `releaseHeldEmail` take. */
  id: string;
  /** Null when the email had no subject. */
  subject?: string | null;
  senderName?: string | null;
  senderAddress?: string | null;
  reason?: string;
  heldAt?: Instant;
  /** False for FAILED_DMARC: discard only. */
  canRelease?: boolean;
  /** FORWARDED_BY_HAND: the address read from the forwarded body, who the email is really from. */
  forwardedForAddress?: string | null;
  /** The mailbox it reached; still named when the mailbox was disconnected. */
  mailboxAddress?: string;
  suggestedPerson?: HeldEmailSuggestion | null;
}

export function toHeldEmailRow(ref: heldEmailRow_email$key): HeldEmailRow {
  const { suggestedPerson, ...email } = readInlineData(heldEmailRowFragment, ref);
  return {
    ...email,
    suggestedPerson: suggestedPerson
      ? {
          accountId: suggestedPerson.accountId,
          displayName: suggestedPerson.displayName,
          email: suggestedPerson.email ?? null,
          organization: suggestedPerson.organization
            ? { id: suggestedPerson.organization.organizationId, name: suggestedPerson.organization.name }
            : null,
        }
      : null,
  };
}

export const getHeldEmailRowId = (row: HeldEmailRow) => row.id;

/** Who the email is from as the row names it: the hand-forward's real sender, else the From address. */
export function heldEmailSender(row: HeldEmailRow): string {
  return row.forwardedForAddress || row.senderAddress || row.senderName || '';
}

export const NO_SUBJECT = '(no subject)';

/** The subject, or that it has none; a placeholder row (its `id` alone, no `reason`) has nothing to say yet. */
export function heldEmailSubject(row: HeldEmailRow): string {
  if (!row.reason) return '';
  return row.subject ?? NO_SUBJECT;
}
