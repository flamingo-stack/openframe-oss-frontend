'use client';

import { type GraphQLTaggedNode, graphql, useFragment } from 'react-relay';
import type { useSignInAction_mailbox$key } from '@/__generated__/useSignInAction_mailbox.graphql';
import { MailboxAction } from '@/generated/schema-enums';
import { useSendAsSignIn } from './use-send-as-sign-in';
import { useSendAsSignInCheck } from './use-send-as-sign-in-check';

const useSignInActionFragment = graphql`
  fragment useSignInAction_mailbox on Mailbox {
    id
    actions
    ...useSendAsSignInCheck_mailbox
  }
`;

/**
 * A status action that runs until its result is in (a forwarding test's email, a sign-in's check): it spins meanwhile.
 */
export interface RunningAction {
  onClick: () => void;
  running: boolean;
}

/**
 * The Sign In status action of the Mailbox page (Figma 4631-7277; contract part A, `MailboxAction.SIGN_IN`, D26):
 * offered while replies by email are off, and spinning (`running`) while it leaves for the provider or a sign-in the
 * provider sent the admin back from is checked. The page is the default return of the sign-in, so it also follows
 * that check.
 */
export function useSignInAction(
  mailbox: useSignInAction_mailbox$key | null,
  pollQuery: GraphQLTaggedNode,
): RunningAction | undefined {
  const data = useFragment(useSignInActionFragment, mailbox);
  const { start, isStarting } = useSendAsSignIn(data?.id ?? null);
  const { awaiting } = useSendAsSignInCheck({ mailbox: data ?? null, pollQuery, showsRefusal: false });
  if (!data || !(data.actions.includes(MailboxAction.SIGN_IN) || awaiting)) return undefined;
  return { onClick: start, running: isStarting || awaiting };
}
