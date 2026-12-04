// The send-only sign-in (contract part A, F20, F83, D45, D52): which form the card takes and every sentence it and its
// toasts say. Figma draws the Microsoft forms (4527:132452, 4527:132509, 4527:132567, 4679:130269); the hint under
// the sign-in still says "replies come from OpenFrame", which D45 removed, so it takes the contract's working text
// (Q18). Google's lines follow Microsoft's with Google named (I32: Google is drawn in the archive only).

import { MailboxProvider, MailboxReplyState, SendAsSignInOutcome } from '@/generated/schema-enums';

/** What the callback appends to the return URL (contract part A, callbacks). */
export const EMAIL_SIGN_IN_PARAM = 'emailSignIn';

/** The callback's answers: PENDING = a token was issued and the check at consent runs now. */
export const EMAIL_SIGN_IN_RETURN = {
  PENDING: 'PENDING',
  CONSENT_DECLINED: 'CONSENT_DECLINED',
  EXPIRED: 'EXPIRED',
  ERROR: 'ERROR',
} as const;
export type EmailSignInReturn = (typeof EMAIL_SIGN_IN_RETURN)[keyof typeof EMAIL_SIGN_IN_RETURN];

export function emailSignInReturnOf(value: string | null): EmailSignInReturn | null {
  return value && Object.hasOwn(EMAIL_SIGN_IN_RETURN, value) ? (value as EmailSignInReturn) : null;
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

const VENDOR = {
  [MailboxProvider.MICROSOFT_365]: { short: 'Microsoft', admin: 'Microsoft 365' },
  [MailboxProvider.GOOGLE_WORKSPACE]: { short: 'Google', admin: 'Google Workspace' },
} satisfies Record<MailboxProvider, { short: string; admin: string }>;

function vendorOf(provider: string) {
  return provider === MailboxProvider.GOOGLE_WORKSPACE
    ? VENDOR[MailboxProvider.GOOGLE_WORKSPACE]
    : VENDOR[MailboxProvider.MICROSOFT_365];
}

export const SEND_AS_INTRO =
  'Sign in as the mailbox, or as someone with Send As permission for it. This sign-in can only send email.';

export function signInLabel(provider: string): string {
  return `Sign in with ${vendorOf(provider).short}`;
}

/** The line under the sign-in button: why replies by email are off now. */
export function signInHint(replyState: string): string {
  return replyState === MailboxReplyState.CANNOT_SEND
    ? 'The sign-in stopped working. Replies by email are off until someone signs in again.'
    : 'Until someone signs in, replies by email are off.';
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
    description: `${vendorOf(provider).short} confirmed Send As on ${supportAddress}.`,
  };
}

export function deniedAlert({ provider, supportAddress, account }: AlertInput): SendAsAlertCopy {
  return {
    title: `${account ?? 'This account'} can't send as ${supportAddress}`,
    description: `Ask your ${vendorOf(provider).admin} admin to give this account Send As permission for the mailbox, then sign in again.`,
  };
}

export function checkingAlert({ provider, supportAddress, account }: AlertInput): SendAsAlertCopy {
  return {
    title: 'Checking the sign-in',
    description: `${vendorOf(provider).short} is confirming that ${account ?? 'the account'} can send as ${supportAddress}. This takes up to two minutes.`,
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

/** What the page says when the callback lands back on it; PENDING says nothing yet (the check runs). */
export function returnToast(value: EmailSignInReturn): SignInToast | null {
  if (value === EMAIL_SIGN_IN_RETURN.CONSENT_DECLINED) return DECLINED;
  if (value === EMAIL_SIGN_IN_RETURN.EXPIRED) return EXPIRED;
  if (value === EMAIL_SIGN_IN_RETURN.ERROR) return FAILED;
  return null;
}

/**
 * What the page says when the check it waited for decides. A refused Send As is said by the card's red alert where the
 * page has the card (`showsRefusal`); the Mailbox page has none, so it says it here.
 */
export function outcomeToast(outcome: string, supportAddress: string, showsRefusal: boolean): SignInToast | null {
  if (outcome === SendAsSignInOutcome.GRANTED) {
    return { title: 'Signed in', description: `Replies by email now leave as ${supportAddress}.`, variant: 'success' };
  }
  if (outcome === SendAsSignInOutcome.SEND_AS_DENIED) {
    return showsRefusal
      ? null
      : {
          title: `This account can't send as ${supportAddress}`,
          description: 'Ask your admin to give it Send As permission for the mailbox, then sign in again.',
          variant: 'destructive',
        };
  }
  if (outcome === SendAsSignInOutcome.CONSENT_DECLINED) return DECLINED;
  if (outcome === SendAsSignInOutcome.EXPIRED) return EXPIRED;
  if (outcome === SendAsSignInOutcome.ERROR) return FAILED;
  return null;
}

export const CHECK_STILL_RUNNING: SignInToast = {
  title: 'Still checking the sign-in',
  description: 'Reload the page in a minute to see the result.',
  variant: 'default',
};

/**
 * Where the provider sends the admin back: this page as it is, without a previous answer. Only an https page is a
 * return the server accepts; elsewhere (local development, an app shell's own scheme) the server's default, the
 * mailbox page, is used.
 */
export function signInReturnUrl(
  location: Pick<Location, 'protocol' | 'origin' | 'pathname' | 'search'>,
): string | null {
  if (location.protocol !== 'https:') return null;
  const params = new URLSearchParams(location.search);
  params.delete(EMAIL_SIGN_IN_PARAM);
  const query = params.toString();
  return `${location.origin}${location.pathname}${query ? `?${query}` : ''}`;
}
