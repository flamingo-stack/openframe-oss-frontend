'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useSendPaywallFeedbackMutation as UseSendPaywallFeedbackMutationType } from '@/__generated__/useSendPaywallFeedbackMutation.graphql';

const sendPaywallFeedbackMutation = graphql`
  mutation useSendPaywallFeedbackMutation($text: String!) {
    sendPaywallFeedback(text: $text)
  }
`;

/** Sends the paywall's "What's holding you back?" answer. A failure is a toast and nothing more: paying still works. */
export function useSendPaywallFeedback() {
  const { toast } = useToast();
  const [commit, isPending] = useMutation<UseSendPaywallFeedbackMutationType>(sendPaywallFeedbackMutation);

  const send = (text: string, onSent: () => void) => {
    const failed = () => {
      toast({
        title: "Couldn't send your answer",
        description: 'Please try again. You can still activate your plan.',
        variant: 'destructive',
      });
    };
    commit({
      variables: { text },
      onCompleted: (response, errors) => {
        if (errors?.length || !response.sendPaywallFeedback) failed();
        else onSent();
      },
      onError: failed,
    });
  };

  return { send, isPending };
}
