'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { fetchQuery, type GraphQLTaggedNode, useRelayEnvironment } from 'react-relay';
import { sessionPollsAllowed } from '@/lib/session-poll';
import {
  CHECK_STILL_RUNNING,
  EMAIL_SIGN_IN_PARAM,
  EMAIL_SIGN_IN_RETURN,
  emailSignInReturnOf,
  outcomeToast,
  returnToast,
} from '../../utils/send-as-presentation';

/** How often an attempt being checked is read again. */
export const SIGN_IN_POLL_MS = 3_000;
/** The client follows a sign-in for up to 2 minutes, both providers (contract part A, Open point 13). */
export const SIGN_IN_POLL_LIMIT_MS = 120_000;

interface UseSendAsSignInCheckArgs {
  mailboxId: string | null;
  supportAddress: string | null;
  /** A query of this mailbox taking `$id`, read again while the check runs: the caller's, spreading what it shows. */
  pollQuery: GraphQLTaggedNode;
  /** The stored attempt's outcome: null while it runs. */
  outcome: string | null | undefined;
  /** The stored attempt is being checked (its token is in, no outcome yet). */
  checking: boolean;
  /** The page draws a refused Send As itself (the card's red alert); without the card it is said in a toast. */
  showsRefusal: boolean;
}

/**
 * The way back from the provider (contract part A, "Async results: polling"): reads `emailSignIn` once and drops it
 * from the address; a refusal is said at once, PENDING follows the attempt (as does an attempt found being checked
 * when the page opens) every few seconds until its outcome is set, for at most two minutes, and says how it ended.
 * Returns whether the page is waiting for that outcome.
 */
export function useSendAsSignInCheck({
  mailboxId,
  supportAddress,
  pollQuery,
  outcome,
  checking,
  showsRefusal,
}: UseSendAsSignInCheckArgs) {
  const environment = useRelayEnvironment();
  const { toast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const returned = emailSignInReturnOf(useSearchParams().get(EMAIL_SIGN_IN_PARAM));
  // The answer the page opened with: it leaves the address at once, the page keeps following it.
  const [returnedPending] = useState(returned === EMAIL_SIGN_IN_RETURN.PENDING);
  const [gaveUp, setGaveUp] = useState(false);
  const told = useRef(false);

  // Read once: a reload or a shared link does not say it again.
  useEffect(() => {
    if (!returned) return;
    const params = new URLSearchParams(window.location.search);
    params.delete(EMAIL_SIGN_IN_PARAM);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname);
    const message = returnToast(returned);
    if (message) toast(message);
  }, [returned, pathname, router, toast]);

  const decided = outcome != null;
  const following = (returnedPending || checking) && !gaveUp;

  // The outcome landed while the page followed the attempt it was sent back for.
  useEffect(() => {
    if (!returnedPending || !outcome || told.current) return;
    told.current = true;
    const message = outcomeToast(outcome, supportAddress ?? 'the mailbox', showsRefusal);
    if (message) toast(message);
  }, [returnedPending, outcome, supportAddress, showsRefusal, toast]);

  useEffect(() => {
    if (!following || decided || !mailboxId) return undefined;
    const giveUpAt = Date.now() + SIGN_IN_POLL_LIMIT_MS;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: { unsubscribe: () => void } | undefined;

    const schedule = () => {
      if (stopped) return;
      // No read starts past the two minutes.
      if (Date.now() + SIGN_IN_POLL_MS > giveUpAt) {
        setGaveUp(true);
        toast(CHECK_STILL_RUNNING);
        return;
      }
      timer = setTimeout(read, SIGN_IN_POLL_MS);
    };
    // A paused session (a 401 that survived a refresh, a deleted workspace) is not asked again until it comes back.
    function read() {
      if (stopped) return;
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
  }, [following, decided, mailboxId, pollQuery, environment, toast]);

  return { awaiting: following && !decided };
}
