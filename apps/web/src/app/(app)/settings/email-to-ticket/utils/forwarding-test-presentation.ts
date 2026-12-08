// What a forwarding test run reads as (contract part A, S6, F14, F15): the tag beside the test button, the button's own
// label, and, for a failed run, the alert under them (on the setup page) or under the card (on the Mailbox page). Tables are keyed by the schema enums with `satisfies`, so a widened
// enum stops type-checking until it has an answer; values reach the UI as plain strings, read through `presentationFor`.

import type { forwardingTestFailure_test$data } from '@/__generated__/forwardingTestFailure_test.graphql';
import {
  ForwardingTestCheckKind,
  ForwardingTestCheckResult,
  ForwardingTestFailureReason,
  ForwardingTestState,
} from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';

export type ForwardingTestTone = 'waiting' | 'success' | 'error';

interface StatePresentation {
  /** The tag beside the button; IDLE (no run yet) has none. */
  tag: { label: string; tone: ForwardingTestTone } | null;
}

// Labels are the contract's (`ForwardingTestState`), drawn in Figma 4527-132373 / 132412 / 132452.
const STATE_PRESENTATION = {
  [ForwardingTestState.IDLE]: { tag: null },
  [ForwardingTestState.WAITING]: { tag: { label: 'Waiting for the test email', tone: 'waiting' } },
  [ForwardingTestState.PASSED]: { tag: { label: 'Forwarding works', tone: 'success' } },
  [ForwardingTestState.FAILED]: { tag: { label: 'Forwarding failed', tone: 'error' } },
} satisfies Record<ForwardingTestState, StatePresentation>;

export function forwardingTestTag(state: string | null | undefined): StatePresentation['tag'] {
  return presentationFor(STATE_PRESENTATION, state)?.tag ?? null;
}

/** "Send Test Email" before the first run (Figma 4527-132336), "Send Again" once one exists. */
export function forwardingTestButtonLabel(state: string | null | undefined): string {
  return state == null || state === ForwardingTestState.IDLE ? 'Send Test Email' : 'Send Again';
}

/** The hint under the test row (Figma 4527-132336). */
export function forwardingTestHint(supportAddress: string): string {
  return `OpenFrame sends a test email to ${supportAddress} and waits up to a minute for it to come back here.`;
}

/** A failed run as the alert reads it: its cause, and whether the test email left at all (the SENT check). */
export type FailedTest = Pick<forwardingTestFailure_test$data, 'failureReason' | 'ndrStatus' | 'evidence'> & {
  notSent: boolean;
};

export interface ForwardingTestFailure {
  title: string;
  description: string;
}

/**
 * Where the alert is read. The setup page shows the provider's numbered steps beside it, so its fix points at them;
 * the Mailbox page has no steps, so its fix names what to check: the forwarding rule, the address under Forwards to,
 * the spam folder (QA 2026-12-01, Q7).
 */
export type FailureContext = 'setup' | 'mailbox';

/** What went wrong, then what to do about it in each context. */
interface FailureCopy {
  title: string;
  cause: string;
  fix: Record<FailureContext, string>;
}

const DID_NOT_COME_BACK = "The test email didn't come back";
const CHECK_AGAIN = 'then run Check Forwarding.';

function failureText({ cause, fix }: Pick<FailureCopy, 'cause' | 'fix'>, where: FailureContext): string {
  return [cause, fix[where]].filter(Boolean).join(' ');
}

// Working copy of the contract (`ForwardingTestFailureReason`, Q18: the PM may still change it). The 5.7.520 line is
// Figma's (4527-132412). ORIGINAL_SENDER_LOST has no copy in the contract; this one says what step 3 of the Microsoft
// steps says. The Mailbox page's fixes are ours (Q7).
const NDR_COPY: Record<string, Pick<FailureCopy, 'cause' | 'fix'>> = {
  '5.7.520': {
    cause: '5.7.520: your organisation blocks forwarding to outside addresses.',
    fix: {
      setup: 'Allow it as in step 2, then test again.',
      mailbox: `Allow forwarding to outside addresses in the Microsoft 365 admin center, ${CHECK_AGAIN}`,
    },
  },
};

const SUPPRESSED_COPY: Pick<FailureCopy, 'cause' | 'fix'> = {
  cause: 'Tests to the support address are stopped because an earlier test bounced.',
  fix: {
    setup: 'Check the address, then test again.',
    mailbox: `Check that the support address exists and takes email, ${CHECK_AGAIN}`,
  },
};

/** A bounce, or a run whose cause this build does not know: check the forwarding and its target. */
const CHECK_FORWARDING_FIX: FailureCopy['fix'] = {
  setup: 'Check steps 1 and 2, then test again.',
  mailbox: `Check that the forwarding rule is on and forwards to the address under Forwards to, ${CHECK_AGAIN}`,
};

const REASON_COPY = {
  [ForwardingTestFailureReason.FORWARDING_BOUNCED]: null,
  [ForwardingTestFailureReason.NOTHING_ARRIVED]: {
    title: DID_NOT_COME_BACK,
    cause:
      'Nothing arrived within a minute. Forwarding may be off, go to another address, or be blocked for outside addresses by your organisation.',
    fix: {
      setup: 'Check steps 1 and 2, then test again.',
      mailbox:
        'Check that the forwarding rule is on and forwards to the address under Forwards to, that your organisation allows forwarding to outside addresses, and that the test email is not in the spam folder. Then run Check Forwarding.',
    },
  },
  [ForwardingTestFailureReason.GOOGLE_CONFIRMED_NO_EMAIL]: {
    title: DID_NOT_COME_BACK,
    cause: "Google's confirmation code arrived and OpenFrame confirmed it, but no email followed.",
    fix: {
      setup: 'Turn on Forward a copy in Gmail settings, as in step 2, then test again.',
      mailbox: `Turn on Forward a copy to the address under Forwards to in Gmail settings, ${CHECK_AGAIN}`,
    },
  },
  [ForwardingTestFailureReason.ORIGINAL_SENDER_LOST]: {
    title: 'The test email came back without its sender',
    cause: 'It was sent on as a new email from your address, so OpenFrame cannot tell who wrote it.',
    fix: {
      setup: 'Forward the mailbox as in step 1, not with a rule, then test again.',
      mailbox: `Forward the mailbox itself, not with an Outlook rule or a mail filter, ${CHECK_AGAIN}`,
    },
  },
} satisfies Record<ForwardingTestFailureReason, FailureCopy | null>;

/** A bounce: the known SMTP status gets its sentence, any other carries the delivery report's own text. */
function bounceFailure({ ndrStatus, evidence, notSent }: FailedTest, where: FailureContext): ForwardingTestFailure {
  // Postmark refused to send at all (406, the support address suppressed after an earlier bounce).
  if (notSent) return { title: DID_NOT_COME_BACK, description: failureText(SUPPRESSED_COPY, where) };
  const known = ndrStatus ? NDR_COPY[ndrStatus] : undefined;
  if (known) return { title: DID_NOT_COME_BACK, description: failureText(known, where) };
  const report = evidence?.trim();
  if (!report) {
    return {
      title: DID_NOT_COME_BACK,
      description: failureText({ cause: 'The test email bounced.', fix: CHECK_FORWARDING_FIX }, where),
    };
  }
  // The delivery report says what went wrong; the setup page has the steps beside it, the Mailbox page gets the fix.
  const cause = ndrStatus ? `${ndrStatus}: ${report}` : report;
  return {
    title: DID_NOT_COME_BACK,
    description: where === 'setup' ? cause : failureText({ cause, fix: CHECK_FORWARDING_FIX }, where),
  };
}

/** The alert of a FAILED run; a reason newer than the SDL still says the email did not come back. */
export function forwardingTestFailure(test: FailedTest, where: FailureContext = 'setup'): ForwardingTestFailure {
  if (test.failureReason === ForwardingTestFailureReason.FORWARDING_BOUNCED) return bounceFailure(test, where);
  const copy = presentationFor(REASON_COPY, test.failureReason);
  if (copy) return { title: copy.title, description: failureText(copy, where) };
  return { title: DID_NOT_COME_BACK, description: failureText({ cause: '', fix: CHECK_FORWARDING_FIX }, where) };
}

export type ForwardingTestCheckOutcome = 'passed' | 'failed' | 'unknown';

export interface ForwardingTestCheckLine {
  kind: string;
  label: string;
  outcome: ForwardingTestCheckOutcome;
  /** The outcome in words, for a screen reader: the icon says it to everyone else. */
  outcomeLabel: string;
}

// The run's three checks (contract part A, `ForwardingTestCheckKind`), in the order the test makes them.
const CHECK_LABEL = {
  [ForwardingTestCheckKind.SENT]: 'Test email sent',
  [ForwardingTestCheckKind.CAME_BACK]: 'Came back through forwarding',
  [ForwardingTestCheckKind.ORIGINAL_SENDER_KEPT]: 'Original sender kept',
} satisfies Record<ForwardingTestCheckKind, string>;

// The order the alert lists them in is CHECK_LABEL's own: a new kind has a label, so it has a place.
const CHECK_ORDER: readonly string[] = Object.keys(CHECK_LABEL);

const CHECK_OUTCOME = {
  [ForwardingTestCheckResult.PASSED]: { outcome: 'passed', outcomeLabel: 'passed' },
  [ForwardingTestCheckResult.FAILED]: { outcome: 'failed', outcomeLabel: 'failed' },
  [ForwardingTestCheckResult.UNKNOWN]: { outcome: 'unknown', outcomeLabel: 'not checked' },
} satisfies Record<ForwardingTestCheckResult, Pick<ForwardingTestCheckLine, 'outcome' | 'outcomeLabel'>>;

function checkRank(kind: string): number {
  const rank = CHECK_ORDER.indexOf(kind);
  return rank === -1 ? CHECK_ORDER.length : rank;
}

/** A run's checks as the alert lists them: each with what it proves and whether it passed. */
export function forwardingTestChecks(checks: readonly { kind: string; result: string }[]): ForwardingTestCheckLine[] {
  return [...checks]
    .sort((a, b) => checkRank(a.kind) - checkRank(b.kind))
    .map(({ kind, result }) => ({
      kind,
      label: presentationFor(CHECK_LABEL, kind) ?? kind,
      ...(presentationFor(CHECK_OUTCOME, result) ?? CHECK_OUTCOME[ForwardingTestCheckResult.UNKNOWN]),
    }));
}
