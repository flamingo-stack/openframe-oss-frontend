'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useSkipOsUpdateSkipMutation as SkipMutationType } from '@/__generated__/useSkipOsUpdateSkipMutation.graphql';
import type { useSkipOsUpdateUnskipMutation as UnskipMutationType } from '@/__generated__/useSkipOsUpdateUnskipMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

const skipMutation = graphql`
  mutation useSkipOsUpdateSkipMutation($id: ID!) {
    skipOsUpdate(id: $id) {
      id
      skippedAt
      skippedByUser {
        firstName
        lastName
      }
    }
  }
`;

const unskipMutation = graphql`
  mutation useSkipOsUpdateUnskipMutation($id: ID!) {
    unskipOsUpdate(id: $id) {
      id
      skippedAt
      skippedByUser {
        firstName
        lastName
      }
    }
  }
`;

/**
 * Skip This Update / Allow This Update. The answer carries who skipped it and when, which Relay writes into the update's record, so
 * the page's notice, menu and Update All follow without a refetch.
 */
export function useSkipOsUpdate(id: string, name: string) {
  const { toast } = useToast();
  const [commitSkip, skipping] = useMutation<SkipMutationType>(skipMutation);
  const [commitUnskip, unskipping] = useMutation<UnskipMutationType>(unskipMutation);

  const failed = (title: string) => (error: Error) => {
    toast({ title, description: getRelayErrorMessage(error, title), variant: 'destructive' });
  };

  const skip = () =>
    commitSkip({
      variables: { id },
      onCompleted: () => {
        toast({ title: 'Update skipped', description: `OpenFrame won't install ${name}.`, variant: 'success' });
      },
      onError: failed("Couldn't skip the update"),
    });

  const allow = () =>
    commitUnskip({
      variables: { id },
      onCompleted: () => {
        toast({ title: 'Update allowed', description: `OpenFrame installs ${name} again.`, variant: 'success' });
      },
      onError: failed("Couldn't allow the update"),
    });

  return { skip, allow, busy: skipping || unskipping };
}
