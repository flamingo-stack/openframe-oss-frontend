'use client';

import { Login01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type GraphQLTaggedNode, graphql, useFragment } from 'react-relay';
import type { useSignInAction_mailbox$key } from '@/__generated__/useSignInAction_mailbox.graphql';
import { MailboxAction } from '@/generated/schema-enums';
import { sendAsCardForm } from '../../utils/send-as-presentation';
import { useSendAsSignIn } from './use-send-as-sign-in';
import { useSendAsSignInCheck } from './use-send-as-sign-in-check';

const useSignInActionFragment = graphql`
  fragment useSignInAction_mailbox on Mailbox {
    id
    supportAddress
    actions
    replyState
    sendAsSignIn {
      outcome
      account
    }
  }
`;

/**
 * The Sign In status action of the Mailbox page (Figma 4631:7277; contract part A, `MailboxAction.SIGN_IN`, D26): offered
 * while replies by email are off, and spinning while a sign-in the provider sent the admin back from is checked. The
 * page is the default return of the sign-in, so it also follows that check.
 */
export function useSignInAction(
  mailbox: useSignInAction_mailbox$key | null,
  pollQuery: GraphQLTaggedNode,
): PageActionButton | undefined {
  const data = useFragment(useSignInActionFragment, mailbox);
  const { start, isStarting } = useSendAsSignIn(data?.id ?? null);
  const checking =
    data != null &&
    sendAsCardForm(
      { replyState: data.replyState, outcome: data.sendAsSignIn?.outcome, account: data.sendAsSignIn?.account },
      false,
    ) === 'checking';
  const { awaiting } = useSendAsSignInCheck({
    mailboxId: data?.id ?? null,
    supportAddress: data?.supportAddress ?? null,
    pollQuery,
    outcome: data?.sendAsSignIn?.outcome,
    checking,
    showsRefusal: false,
  });
  if (!data || !(data.actions.includes(MailboxAction.SIGN_IN) || awaiting)) return undefined;
  return {
    label: 'Sign In',
    variant: 'outline',
    icon: <Login01Icon className="h-5 w-5 text-ods-text-secondary" />,
    onClick: start,
    loading: isStarting || awaiting,
    disabled: isStarting || awaiting,
  };
}
