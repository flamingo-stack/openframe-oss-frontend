// The send-only sign-in (contract part A, F20, F83, D45, D52): which form the card takes, every sentence it says, and
// the toasts of the way back from the provider. Figma draws the Microsoft forms (4527-132452, 4527-132509,
// 4527-132567, 4679-130269); the hint under the sign-in still says "replies come from OpenFrame", which D45 removed, so
// it takes the contract's working text (Q18). Google's lines follow Microsoft's with Google named (I32: Google is drawn
// in the archive only).

import { MailboxProvider, MailboxReplyState, SendAsSignInOutcome } from '@/generated/schema-enums';
import { knownValue, presentationFor } from '@/lib/exhaustive-map';
import { mailboxProviderPresentation } from './mailbox-presentation';

/** What the callback appends to the return URL (contract part A, callbacks). */
export const EMAIL_SIGN_IN_PARAM = 'emailSignIn';

/**
 * The callback's answers: PENDING (a token was issued and the check at consent runs now) or the name of the outcome
 * that ended the attempt there.
 */
export const EMAIL_SIGN_IN_RETURN = {
  PENDING: 'PENDING',
  CONSENT_DECLINED: SendAsSignInOutcome.CONSENT_DECLINED,
  EXPIRED: SendAsSignInOutcome.EXPIRED,
  ERROR: SendAsSignInOutcome.ERROR,
} as const;
export type EmailSignInReturn = (typeof EMAIL_SIGN_IN_RETURN)[keyof typeof EMAIL_SIGN_IN_RETURN];

export function emailSignInReturnOf(value: string | null): EmailSignInReturn | null {
  return knownValue(EMAIL_SIGN_IN_RETURN, value);
}

/**
 * A search string (`?…`, or empty) without the callback's answer: the address the page keeps, and the return it gives.
 */
export function withoutEmailSignIn(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(EMAIL_SIGN_IN_PARAM);
  const query = params.toString();
  return query ? `?${query}` : '';
}

export type SendAsCardForm = 'sign-in' | 'checking' | 'granted' | 'denied';

export interface SendAsCardInput {
  replyState: string;
  outcome: string | null | undefined;
  /** The account the provider named; set once a token is stored, before the check decides. */
  account: string | null | undefined;
}

/**
 * The card's form. CONNECTED is granted. A last attempt the check refused is denied until someone signs out or signs in
 * again. An attempt whose token is stored and whose outcome is still open is being checked, and so is one the callback
 * just answered PENDING for (`awaiting`), before its event has reached the mailbox. An attempt past its expiry reads
 * EXPIRED on the server (contract part A, read side), so its age is not judged here.
 */
export function sendAsCardForm(input: SendAsCardInput, awaiting: boolean): SendAsCardForm {
  if (input.replyState === MailboxReplyState.CONNECTED) return 'granted';
  if (input.outcome === SendAsSignInOutcome.SEND_AS_DENIED) return 'denied';
  if (input.outcome) return 'sign-in';
  return awaiting || input.account ? 'checking' : 'sign-in';
}

// The vendor as the button and the alerts name it ("Sign in with Microsoft"); its admin goes by the full name.
const SHORT_NAME = {
  [MailboxProvider.MICROSOFT_365]: 'Microsoft',
  [MailboxProvider.GOOGLE_WORKSPACE]: 'Google',
} satisfies Record<MailboxProvider, string>;

function shortNameOf(provider: string): string {
  return presentationFor(SHORT_NAME, provider) ?? mailboxProviderPresentation(provider).label;
}

export const SEND_AS_INTRO =
  'Sign in as the mailbox, or as someone with Send As permission for it. This sign-in can only send email.';

export function signInLabel(provider: string): string {
  return `Sign in with ${shortNameOf(provider)}`;
}

const SIGN_IN_HINT = {
  [MailboxReplyState.CONNECTED]: null,
  [MailboxReplyState.NOT_CONNECTED]: 'Until someone signs in, replies by email are off.',
  [MailboxReplyState.CANNOT_SEND]:
    'The sign-in stopped working. Replies by email are off until someone signs in again.',
} satisfies Record<MailboxReplyState, string | null>;

/** The line under the sign-in button: why replies by email are off now. */
export function signInHint(replyState: string): string | null {
  const hint = presentationFor(SIGN_IN_HINT, replyState);
  return hint === undefined ? SIGN_IN_HINT[MailboxReplyState.NOT_CONNECTED] : hint;
}

export interface SendAsAlertCopy {
  title: string;
  description: string;
}

interface AlertInput {
  provider: string;
  supportAddress: string;
  account: string | null | undefined;
}

export function grantedAlert({ provider, supportAddress, account }: AlertInput): SendAsAlertCopy {
  return {
    title: `Signed in as ${account ?? 'the mailbox account'}`,
    description: `${shortNameOf(provider)} confirmed Send As on ${supportAddress}.`,
  };
}

export function deniedAlert({ provider, supportAddress, account }: AlertInput): SendAsAlertCopy {
  return {
    title: `${account ?? 'This account'} can't send as ${supportAddress}`,
    description: `Ask your ${mailboxProviderPresentation(provider).label} admin to give this account Send As permission for the mailbox, then sign in again.`,
  };
}

export function checkingAlert({ provider, supportAddress, account }: AlertInput): SendAsAlertCopy {
  return {
    title: 'Checking the sign-in',
    description: `${shortNameOf(provider)} is confirming that ${account ?? 'the account'} can send as ${supportAddress}. This takes up to two minutes.`,
  };
}

export interface SignInToast extends SendAsAlertCopy {
  variant: 'success' | 'destructive' | 'default';
}

const DECLINED: SignInToast = {
  title: 'Sign-in cancelled',
  description: 'Permission to send was not given, so replies by email stay off.',
  variant: 'default',
};
const EXPIRED: SignInToast = {
  title: 'Sign-in expired',
  description:
    'It was not finished within 10 minutes, or your admin has to approve the OpenFrame send app first. Sign in again.',
  variant: 'destructive',
};
const FAILED: SignInToast = {
  title: 'Sign-in failed',
  description: 'The sign-in could not be completed. Try again in a moment.',
  variant: 'destructive',
};

const RETURN_TOAST = {
  [EMAIL_SIGN_IN_RETURN.PENDING]: null,
  [EMAIL_SIGN_IN_RETURN.CONSENT_DECLINED]: DECLINED,
  [EMAIL_SIGN_IN_RETURN.EXPIRED]: EXPIRED,
  [EMAIL_SIGN_IN_RETURN.ERROR]: FAILED,
} satisfies Record<EmailSignInReturn, SignInToast | null>;

/** What the page says when the callback lands back on it; PENDING says nothing yet (the check runs). */
export function returnToast(value: EmailSignInReturn): SignInToast | null {
  return RETURN_TOAST[value];
}

const OUTCOME_TOAST = {
  [SendAsSignInOutcome.GRANTED]: ({ supportAddress }) => ({
    title: 'Signed in',
    description: `Replies by email now leave as ${supportAddress}.`,
    variant: 'success',
  }),
  [SendAsSignInOutcome.SEND_AS_DENIED]: input => ({ ...deniedAlert(input), variant: 'destructive' }),
  [SendAsSignInOutcome.CONSENT_DECLINED]: () => DECLINED,
  [SendAsSignInOutcome.EXPIRED]: () => EXPIRED,
  [SendAsSignInOutcome.ERROR]: () => FAILED,
} satisfies Record<SendAsSignInOutcome, (input: AlertInput) => SignInToast>;

/**
 * What the page says when the check it waited for decides. A refused Send As is said by the card's red alert where the
 * page has the card (`showsRefusal`); the Mailbox page has none, so it says it here.
 */
export function outcomeToast(outcome: string, input: AlertInput, showsRefusal: boolean): SignInToast | null {
  if (showsRefusal && outcome === SendAsSignInOutcome.SEND_AS_DENIED) return null;
  return presentationFor(OUTCOME_TOAST, outcome)?.(input) ?? null;
}

export const CHECK_STILL_RUNNING: SignInToast = {
  title: 'Still checking the sign-in',
  description: 'Reload the page in a minute to see the result.',
  variant: 'default',
};

/**
 * Where the provider sends the admin back: this page as it is, without a previous answer. Only an https page is a
 * return the server accepts; elsewhere (local development) the server's default, the mailbox page, is used.
 */
export function signInReturnUrl(
  location: Pick<Location, 'protocol' | 'origin' | 'pathname' | 'search'>,
): string | null {
  if (location.protocol !== 'https:') return null;
  return `${location.origin}${location.pathname}${withoutEmailSignIn(location.search)}`;
}
