// What Email Customer says (CU-17tkuw6fwgt), in the style of Reply by Email's `reply-errors.ts`. No design exists for
// this form: the copy is working text until the PM's. The send only queues the email, so a refusal here is the
// server's answer before queueing (its `extensions.code`); a mailbox or a recipient it cannot use ends later, as a
// "Customer email not sent" line in What Was Done.

import type { OutboundEmailUnavailableReason } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { getRelayGraphqlErrors } from '@/lib/handle-api-error';
import { SessionGoneError } from '@/lib/session-health';
import { UpdateRequiredError } from '@/lib/version-check';
import { NO_MAILBOX_CONNECTED } from '../../tickets/email/reply-channels';

export interface CustomerEmailToast {
  title: string;
  description: string;
  variant: 'success' | 'destructive';
}

const UNAVAILABLE_COPY: Record<OutboundEmailUnavailableReason, string> = {
  NO_MAILBOX: NO_MAILBOX_CONNECTED,
  MAILBOX_CANNOT_SEND: 'Email is off: nobody has signed in to send from a support mailbox.',
  NO_RECIPIENT: 'No contact of this customer has an email address.',
};

/** Why no email can be sent to the customer now (`outboundEmailOptions.unavailableReason`). */
export function unavailableCopy(reason: string | null): string {
  return presentationFor(UNAVAILABLE_COPY, reason) ?? 'No email can be sent to this customer now.';
}

const REFUSAL_COPY = {
  VALIDATION_ERROR: 'Check the recipients, the subject and the text, then send again.',
  NOT_FOUND: 'This incident no longer exists.',
  FORBIDDEN: 'Only an admin or the owner can email the customer.',
  UNAUTHORIZED: 'Only a signed-in technician can email the customer.',
  INVALID_ID: 'This incident or the mailbox could not be found. Reload the page and try again.',
} satisfies Record<string, string>;

export function queuedToast(to: readonly string[]): CustomerEmailToast {
  // A toast shows three lines of its text: a list of addresses would push out where the result shows.
  const recipients = to.length === 1 ? to[0] : `${to.length} contacts`;
  return {
    title: 'Email queued',
    description: `Email queued to ${recipients}. Its result shows in What Was Done.`,
    variant: 'success',
  };
}

/** The send ended without an answer that says the email was not queued: it may be in the queue all the same. */
const UNCONFIRMED_TOAST: CustomerEmailToast = {
  title: 'Send not confirmed',
  description: 'The email may have been queued. Check What Was Done before sending it again.',
  variant: 'destructive',
};

interface SendFailure {
  toast: CustomerEmailToast;
  /** Not known to be refused: What Was Done reads its history again, and the user checks it before resending. */
  mayBeQueued: boolean;
}

const notSent = (description: string): SendFailure => ({
  toast: { title: 'Email not sent', description, variant: 'destructive' },
  mayBeQueued: false,
});

/**
 * What a failed send says. Only two failures are known to have queued nothing: a refusal the server gives before
 * queueing (a code in `REFUSAL_COPY`), and a request the app stopped before or at the gateway (a bundle too old, a
 * workspace gone). Anything else (no answer, a timeout, another server error) may have come after the email was queued.
 */
export function sendFailure(error: unknown): SendFailure {
  if (error instanceof UpdateRequiredError || error instanceof SessionGoneError) return notSent(error.message);
  const refusal = getRelayGraphqlErrors(error)
    .map(({ code }) => presentationFor(REFUSAL_COPY, code))
    .find(copy => copy != null);
  return refusal == null ? { toast: UNCONFIRMED_TOAST, mayBeQueued: true } : notSent(refusal);
}
