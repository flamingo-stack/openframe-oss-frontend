'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useSendAsSignInSignOutMutation as SignOutMutationType } from '@/__generated__/useSendAsSignInSignOutMutation.graphql';
import type { useSendAsSignInStartMutation as StartMutationType } from '@/__generated__/useSendAsSignInStartMutation.graphql';
import { getRelayErrorCodes } from '@/lib/handle-api-error';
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

/** The provider's client is not set up on this workspace's backend (contract part A, a top-level 5xx). */
const NOT_CONFIGURED = 'INTERNAL_ERROR';

/**
 * Sign in and Sign Out of the send-only sign-in (contract part A, `startSendAsSignIn`, `signOutSendAs`). Sign in opens
 * an attempt and leaves for the provider's consent page in this window; the provider sends the admin back to this page
 * with `emailSignIn`, which `useSendAsSignInCheck` reads. The button keeps spinning until the page is gone.
 */
export function useSendAsSignIn(mailboxId: string | null) {
  const { toast } = useToast();
  const [commitStart, isStarting] = useMutation<StartMutationType>(startMutation);
  const [commitSignOut, isSigningOut] = useMutation<SignOutMutationType>(signOutMutation);
  const [leaving, setLeaving] = useState(false);

  const start = () => {
    if (!mailboxId) return;
    const fail = (description: string) => {
      toast({ title: 'Could not start the sign-in', description, variant: 'destructive' });
    };
    const returnUrl = signInReturnUrl(window.location);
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
        setLeaving(true);
        window.location.assign(authorizeUrl);
      },
      onError: error =>
        fail(
          getRelayErrorCodes(error).includes(NOT_CONFIGURED)
            ? 'Sign-in for this provider is not set up on this workspace yet.'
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
