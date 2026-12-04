'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type {
  sendAsSignInCard_mailbox$data,
  sendAsSignInCard_mailbox$key,
} from '@/__generated__/sendAsSignInCard_mailbox.graphql';
import { mailboxProviderPresentation } from '../../utils/mailbox-presentation';
import {
  checkingAlert,
  deniedAlert,
  grantedAlert,
  type SendAsCardForm,
  sendAsCardForm,
  signInHint,
  signInLabel,
} from '../../utils/send-as-presentation';
import { type SendAsAlert, SendAsSignInView } from './send-as-sign-in-view';
import { useSendAsSignIn } from './use-send-as-sign-in';
import { useSendAsSignInCheck } from './use-send-as-sign-in-check';

const sendAsSignInCardFragment = graphql`
  fragment sendAsSignInCard_mailbox on Mailbox {
    id
    supportAddress
    provider
    replyState
    signedInAccount
    sendAsSignIn {
      outcome
      account
    }
  }
`;

// Read again while a sign-in is checked: the card's own record (the reply state, the alert).
const sendAsSignInCardPollQuery = graphql`
  query sendAsSignInCardPollQuery($id: ID!) {
    mailbox(id: $id) {
      ...sendAsSignInCard_mailbox
    }
  }
`;

type CardData = sendAsSignInCard_mailbox$data;

function alertOf(form: SendAsCardForm, data: CardData): SendAsAlert | null {
  const input = {
    provider: data.provider,
    supportAddress: data.supportAddress,
    account: form === 'granted' ? data.signedInAccount : data.sendAsSignIn?.account,
  };
  if (form === 'granted') return { ...grantedAlert(input), tone: 'success', signOut: true };
  if (form === 'denied') return { ...deniedAlert(input), tone: 'error', signOut: true };
  if (form === 'checking') return { ...checkingAlert(input), tone: 'progress', signOut: false };
  return null;
}

interface SendAsSignInCardProps {
  mailbox: sendAsSignInCard_mailbox$key | null;
  /** The page around it is saving or leaving. */
  disabled?: boolean;
  loading?: boolean;
}

/**
 * The send-only sign-in of a mailbox (contract part A, F20, F83): sign in with the provider, follow the check at consent
 * when the provider sends the admin back, sign out. Used on the setup page and on Edit Mailbox.
 */
export function SendAsSignInCard({ mailbox, disabled = false, loading: loadingProp = false }: SendAsSignInCardProps) {
  const scoped = useLoadingScope();
  const fragment = useFragment(sendAsSignInCardFragment, mailbox);
  const data = scoped || loadingProp ? null : fragment;
  const { start, signOut, isStarting, isSigningOut } = useSendAsSignIn(data?.id ?? null);
  const stored = data
    ? { replyState: data.replyState, outcome: data.sendAsSignIn?.outcome, account: data.sendAsSignIn?.account }
    : null;
  const { awaiting } = useSendAsSignInCheck({
    mailboxId: data?.id ?? null,
    supportAddress: data?.supportAddress ?? null,
    pollQuery: sendAsSignInCardPollQuery,
    outcome: data?.sendAsSignIn?.outcome,
    checking: stored ? sendAsCardForm(stored, false) === 'checking' : false,
    showsRefusal: true,
  });
  const form = stored ? sendAsCardForm(stored, awaiting) : null;
  // Denied keeps its alert and the hint; Sign Out on it brings the sign-in back (Figma 4527:132567).
  const offersSignIn = form === 'sign-in';
  const replyOff = form === 'sign-in' || form === 'denied';
  const provider = data ? mailboxProviderPresentation(data.provider) : null;

  return (
    <SendAsSignInView
      alert={data && form ? alertOf(form, data) : null}
      signIn={
        data && provider && offersSignIn
          ? { label: signInLabel(data.provider), icon: <provider.Logo size={20} aria-hidden /> }
          : null
      }
      hint={data && replyOff ? signInHint(data.replyState) : null}
      loading={data == null}
      disabled={disabled}
      starting={isStarting}
      signingOut={isSigningOut}
      onSignIn={start}
      onSignOut={signOut}
    />
  );
}
