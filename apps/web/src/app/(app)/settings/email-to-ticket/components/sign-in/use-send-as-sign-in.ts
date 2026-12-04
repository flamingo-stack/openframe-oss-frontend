'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useSendAsSignInSignOutMutation as SignOutMutationType } from '@/__generated__/useSendAsSignInSignOutMutation.graphql';
import type { useSendAsSignInStartMutation as StartMutationType } from '@/__generated__/useSendAsSignInStartMutation.graphql';
import { getRelayErrorCodes } from '@/lib/handle-api-error';
import { isAppShell } from '@/lib/platform';
import { mailboxRequestErrorMessage, mailboxUserErrorMessage } from '../../utils/mailbox-errors';
import { signInReturnUrl } from '../../utils/send-as-presentation';

const startMutation = graphql`
  mutation useSendAsSignInStartMutation($input: StartSendAsSignInInput!) {
    startSendAsSignIn(input: $input) {
      authorizeUrl
      mailbox {
        id
        ...sendAsSignInCard_mailbox
      }
      userErrors {
        ...mailboxErrors_userError
      }
    }
  }
`;

const signOutMutation = graphql`
  mutation useSendAsSignInSignOutMutation($input: MailboxIdInput!) {
    signOutSendAs(input: $input) {
      mailbox {
        id
        actions
        ...sendAsSignInCard_mailbox
        ...mailboxSummaryCard_mailbox
      }
      userErrors {
        ...mailboxErrors_userError
      }
    }
  }
`;

/**
 * A top-level failure of the server: the provider's client not set up on this workspace's backend (contract part A),
 * or any other failure of its own. The code does not tell them apart, so the message names both.
 */
const SERVER_FAILED = 'INTERNAL_ERROR';

/**
 * Sign in and Sign Out of the send-only sign-in (contract part A, `startSendAsSignIn`, `signOutSendAs`). Sign in opens
 * an attempt and leaves for the provider's consent page in this window; the provider sends the admin back to this page
 * with `emailSignIn`, which `useSendAsSignInCheck` reads. The button keeps spinning until the page is gone, except in
 * an app shell, whose page stays.
 */
export function useSendAsSignIn(mailboxId: string | null) {
  const { toast } = useToast();
  const [commitStart, isStarting] = useMutation<StartMutationType>(startMutation);
  const [commitSignOut, isSigningOut] = useMutation<SignOutMutationType>(signOutMutation);
  const [leaving, setLeaving] = useState(false);
  // Back from the provider's page, a page the browser kept comes back as it was left, spinning.
  useEffect(() => {
    const back = (event: PageTransitionEvent) => {
      if (event.persisted) setLeaving(false);
    };
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  const start = () => {
    if (!mailboxId) return;
    const fail = (description: string) => {
      toast({ title: 'Could not start the sign-in', description, variant: 'destructive' });
    };
    // An app shell takes the server's default return: its own origin is no OpenFrame host (Android's is
    // `https://localhost`), and the mobile shells hand the provider's page to the system browser, so this page stays.
    const shell = isAppShell();
    const returnUrl = shell ? null : signInReturnUrl(window.location);
    commitStart({
      variables: { input: { mailboxId, ...(returnUrl ? { returnUrl } : {}) } },
      onCompleted: ({ startSendAsSignIn: { authorizeUrl, userErrors } }) => {
        const [refusal] = userErrors;
        if (refusal) {
          fail(mailboxUserErrorMessage(refusal));
          return;
        }
        if (!authorizeUrl) {
          fail('Try again in a moment.');
          return;
        }
        if (!shell) setLeaving(true);
        window.location.assign(authorizeUrl);
      },
      onError: error =>
        fail(
          getRelayErrorCodes(error).includes(SERVER_FAILED)
            ? 'Try again in a moment. If it keeps failing, sign-in for this provider may not be set up on this workspace yet.'
            : mailboxRequestErrorMessage(error),
        ),
    });
  };

  const signOut = () => {
    if (!mailboxId) return;
    const fail = (description: string) => {
      toast({ title: 'Could not sign out', description, variant: 'destructive' });
    };
    commitSignOut({
      variables: { input: { mailboxId } },
      onCompleted: ({ signOutSendAs: { userErrors } }) => {
        const [refusal] = userErrors;
        if (refusal) {
          fail(mailboxUserErrorMessage(refusal));
          return;
        }
        toast({
          title: 'Signed out',
          description: 'Replies by email are off until someone signs in again.',
          variant: 'success',
        });
      },
      onError: error => fail(mailboxRequestErrorMessage(error)),
    });
  };

  return { start, signOut, isStarting: isStarting || leaving, isSigningOut };
}
