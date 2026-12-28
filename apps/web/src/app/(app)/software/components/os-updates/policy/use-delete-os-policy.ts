'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useDeleteOsPolicyMutation as DeleteMutationType } from '@/__generated__/useDeleteOsPolicyMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';

const deleteMutation = graphql`
  mutation useDeleteOsPolicyMutation($id: ID!) {
    deleteOsUpdatePolicy(id: $id)
  }
`;

/** Deletes a stored policy, then goes back to Settings. */
export function useDeleteOsPolicy(policyId: string | null, name: string) {
  const router = useRouter();
  const { toast } = useToast();
  const [commitDelete, deleting] = useMutation<DeleteMutationType>(deleteMutation);
  const [leaving, setLeaving] = useState(false);

  const remove = () => {
    if (!policyId) return;
    commitDelete({
      variables: { id: policyId },
      updater: store => store.invalidateStore(),
      onCompleted: () => {
        toast({ title: 'Policy deleted', description: `${name} is deleted.`, variant: 'success' });
        setLeaving(true);
        router.push(routes.software.osSettings);
      },
      onError: error => {
        toast({
          title: "Couldn't delete the policy",
          description: getRelayErrorMessage(error, 'Failed to delete the policy'),
          variant: 'destructive',
        });
      },
    });
  };

  return { remove, deleting, leaving };
}
