'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { fetchQuery, type GraphQLTaggedNode, graphql, useFragment, useRelayEnvironment } from 'react-relay';
import type { useSendAsSignInCheck_mailbox$key } from '@/__generated__/useSendAsSignInCheck_mailbox.graphql';
import { useIsDesktopShell } from '@/app/hooks/use-is-desktop-shell';
import { sessionPollsAllowed } from '@/lib/session-poll';
import {
  CHECK_STILL_RUNNING,
  EMAIL_SIGN_IN_PARAM,
  EMAIL_SIGN_IN_RETURN,
  emailSignInReturnOf,
  outcomeToast,
  returnToast,
  type SendAsCardForm,
  sendAsCardForm,
  withoutEmailSignIn,
} from '../../utils/send-as-presentation';

const useSendAsSignInCheckFragment = graphql`
  fragment useSendAsSignInCheck_mailbox on Mailbox {
    id
    supportAddress
    provider
    replyState
    sendAsSignIn {
      outcome
      account
    }
  }
`;

/** How often an attempt is read again. */
export const SIGN_IN_POLL_MS = 3_000;
/**
 * The client follows a check for up to 2 minutes, both providers (contract part A, Open point 13). It does not bound an
 * attempt still open in the system browser: the server ends that one.
 */
export const SIGN_IN_POLL_LIMIT_MS = 120_000;

interface UseSendAsSignInCheckArgs {
  /** Null while the mailbox is read. */
  mailbox: useSendAsSignInCheck_mailbox$key | null;
  /** The caller's query of this mailbox by `$id`, spreading what it shows; read again while an attempt is followed. */
  pollQuery: GraphQLTaggedNode;
  /** The page draws a refused Send As itself (the card's red alert); without the card it is said in a toast. */
  showsRefusal: boolean;
}

/**
 * The way back from the provider (contract part A, "Async results: polling"): reads `emailSignIn` once and drops it
 * from the address; a refusal is said at once, PENDING follows the attempt (as does an attempt found being checked
 * when the page opens) every few seconds until its outcome is set, for at most two minutes, and says how it ended.
 * The desktop shell's sign-in runs in the system browser and the provider returns there, so `emailSignIn` never comes
 * to this page: an open attempt is read from the start instead, until the server names an account or an outcome.
 * Returns whether the page is waiting for that outcome, and the card's form (null while the mailbox is read).
 */
export function useSendAsSignInCheck({ mailbox, pollQuery, showsRefusal }: UseSendAsSignInCheckArgs): {
  awaiting: boolean;
  form: SendAsCardForm | null;
} {
  const data = useFragment(useSendAsSignInCheckFragment, mailbox);
  const environment = useRelayEnvironment();
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const returned = emailSignInReturnOf(useSearchParams().get(EMAIL_SIGN_IN_PARAM));
  // The answer the page opened with: it leaves the address at once, the page keeps following it.
  const [returnedPending] = useState(returned === EMAIL_SIGN_IN_RETURN.PENDING);
  // Its outcome landed: the return is done, and an attempt with no outcome after it (Sign Out clears it) is not
  // followed for it.
  const [settled, setSettled] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const saidReturn = useRef(false);
  const told = useRef(false);
  const mailboxId = data?.id ?? null;
  const attempt = data
    ? { replyState: data.replyState, outcome: data.sendAsSignIn?.outcome, account: data.sendAsSignIn?.account }
    : null;
  const outcome = attempt?.outcome;
  const decided = outcome != null;
  if (returnedPending && decided && !settled) setSettled(true);

  // Read once: a reload or a shared link does not say it again. Not by a copy drawn while the mailbox is read (the Edit
  // page's loading form): it would take the answer off the address before the card that follows it mounts.
  useEffect(() => {
    if (!returned || !mailboxId || saidReturn.current) return;
    saidReturn.current = true;
    router.replace(`${pathname}${withoutEmailSignIn(window.location.search)}`);
    const message = returnToast(returned);
    if (message) toast(message);
  }, [returned, mailboxId, pathname, router, toast]);

  const checking = attempt != null && sendAsCardForm(attempt, false) === 'checking';
  // Ends by itself: the server reads an attempt past its expiry as EXPIRED.
  const openInBrowser = useIsDesktopShell() && data?.sendAsSignIn != null && !decided && !checking;
  const awaiting = ((returnedPending && !settled) || checking) && !gaveUp && !decided;
  // The page waited for this attempt's outcome: the one it was sent back for, one found being checked when it opened,
  // or one open in the system browser.
  const [waited, setWaited] = useState(returnedPending);
  if ((awaiting || openInBrowser) && !waited) setWaited(true);
  // This page stays through one attempt after another: a new one is followed whatever became of the last.
  if (openInBrowser && gaveUp) setGaveUp(false);

  // The outcome landed for an attempt the page waited for.
  const provider = data?.provider ?? null;
  const supportAddress = data?.supportAddress ?? null;
  const account = attempt?.account;
  useEffect(() => {
    if (openInBrowser) told.current = false;
    if (!waited || !outcome || !provider || !supportAddress || told.current) return;
    told.current = true;
    const message = outcomeToast(outcome, { provider, supportAddress, account }, showsRefusal);
    if (message) toast(message);
  }, [openInBrowser, waited, outcome, provider, supportAddress, account, showsRefusal, toast]);

  useEffect(() => {
    if (!(awaiting || openInBrowser) || !mailboxId) return undefined;
    const giveUpAt = openInBrowser ? Number.POSITIVE_INFINITY : Date.now() + SIGN_IN_POLL_LIMIT_MS;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: { unsubscribe: () => void } | undefined;

    const schedule = () => {
      if (!stopped) timer = setTimeout(read, SIGN_IN_POLL_MS);
    };
    function read() {
      if (stopped) return;
      // No read starts past the two minutes. Decided here rather than when the last read answers: an outcome that read
      // brought ends the effect before this runs, so it is not followed by "still checking".
      if (Date.now() > giveUpAt) {
        setGaveUp(true);
        toast(CHECK_STILL_RUNNING);
        return;
      }
      // A paused session (a 401 that survived a refresh, a deleted workspace) is not asked again until it comes back.
      if (!sessionPollsAllowed()) {
        schedule();
        return;
      }
      request = fetchQuery(environment, pollQuery, { id: mailboxId }, { fetchPolicy: 'network-only' }).subscribe({
        complete: schedule,
        error: schedule,
      });
    }

    schedule();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      request?.unsubscribe();
    };
  }, [awaiting, openInBrowser, mailboxId, pollQuery, environment, toast]);

  return { awaiting, form: attempt ? sendAsCardForm(attempt, awaiting) : null };
}
