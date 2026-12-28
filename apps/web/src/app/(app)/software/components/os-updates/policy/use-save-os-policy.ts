'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useSaveOsPolicyCreateMutation as CreateMutationType } from '@/__generated__/useSaveOsPolicyCreateMutation.graphql';
import type { useSaveOsPolicyUpdateMutation as UpdateMutationType } from '@/__generated__/useSaveOsPolicyUpdateMutation.graphql';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { getRelayErrorMessage, getRelayGraphqlErrors } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { type OsPolicyFormValues, type PolicyDevicesInput, toPolicyInput } from './os-policy-schema';

const createMutation = graphql`
  mutation useSaveOsPolicyCreateMutation($input: OsUpdatePolicyInput!) {
    createOsUpdatePolicy(input: $input) {
      id
      name
    }
  }
`;

const updateMutation = graphql`
  mutation useSaveOsPolicyUpdateMutation($id: ID!, $input: OsUpdatePolicyInput!) {
    updateOsUpdatePolicy(id: $id, input: $input) {
      id
      name
    }
  }
`;

/** The backend's answer when another policy already covers the customers and type, or names one of the devices. */
const CONFLICT_CODE = 'OS_UPDATE_POLICY_CONFLICT';

/**
 * Saves the policy form: creates a new policy or restates a stored one, then goes back to Settings. A conflict with
 * another policy is kept for the form to show beside the customers.
 */
export function useSaveOsPolicy(policyId: string | null) {
  const router = useRouter();
  const { toast } = useToast();
  const incidentsGrouped = useFeatureFlag(INCIDENT_GROUPS_FLAG);
  const [commitCreate, creating] = useMutation<CreateMutationType>(createMutation);
  const [commitUpdate, updating] = useMutation<UpdateMutationType>(updateMutation);
  const [conflict, setConflict] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  const saved = (name: string) => {
    toast({ title: 'Policy saved', description: `${name} is saved.`, variant: 'success' });
    setLeaving(true);
    router.push(routes.software.osSettings);
  };

  const failed = (error: Error) => {
    const conflictError = getRelayGraphqlErrors(error).find(item => item.code === CONFLICT_CODE);
    if (conflictError) setConflict(conflictError.message);
    toast({
      title: "Couldn't save the policy",
      description: getRelayErrorMessage(error, 'Failed to save the policy'),
      variant: 'destructive',
    });
  };

  const save = (values: OsPolicyFormValues, devices: PolicyDevicesInput) => {
    setConflict(null);
    const input = toPolicyInput(values, devices, incidentsGrouped);
    if (policyId) {
      commitUpdate({
        variables: { id: policyId, input },
        updater: store => store.invalidateStore(),
        onCompleted: response => saved(response.updateOsUpdatePolicy.name),
        onError: failed,
      });
      return;
    }
    commitCreate({
      variables: { input },
      updater: store => store.invalidateStore(),
      onCompleted: response => saved(response.createOsUpdatePolicy.name),
      onError: failed,
    });
  };

  return { save, saving: creating || updating, leaving, conflict };
}
