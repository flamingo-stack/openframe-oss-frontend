'use client';

import { graphql, useMutation } from 'react-relay';
import type { useCustomerLockScreenMessageMutation as UseCustomerLockScreenMessageMutationType } from '@/__generated__/useCustomerLockScreenMessageMutation.graphql';
import type { useCustomerLockScreenMessageQuery as UseCustomerLockScreenMessageQueryType } from '@/__generated__/useCustomerLockScreenMessageQuery.graphql';
import { useWindowsMdmGate } from '@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

const useCustomerLockScreenMessageQuery = graphql`
  query useCustomerLockScreenMessageQuery($organizationId: String!, $list: Boolean!) {
    organizationLockScreenMessage(organizationId: $organizationId) @include(if: $list) {
      organizationId
      message
      effectiveMessage
    }
  }
`;

const useCustomerLockScreenMessageMutation = graphql`
  mutation useCustomerLockScreenMessageMutation($organizationId: String!, $message: String) {
    setOrganizationLockScreenMessage(organizationId: $organizationId, message: $message) {
      organizationId
    }
  }
`;

export interface CustomerLockScreenMessage {
  /** The customer's own message; null while it uses the default. */
  readonly message: string | null;
  /** What its locked PCs show. */
  readonly effectiveMessage: string;
}

/**
 * The message a customer's locked Windows PCs show on the BitLocker recovery screen. Read only where Windows MDM is on
 * (`windows-mdm`), in an operation of its own: a server without the field fails this read and nothing beside it.
 */
export function useCustomerLockScreenMessage(organizationId: string): {
  /** Windows MDM is on here, so the message is shown at all. */
  isOn: boolean;
  /** Null until it is read, and when the read failed. */
  lockScreen: CustomerLockScreenMessage | null;
  isLoading: boolean;
  hasFailed: boolean;
  retry: () => void;
} {
  const isOn = useWindowsMdmGate() === 'on';
  // Asked on every visit: the edit form is seeded from it, and the customer's page is opened right after a save.
  const { data, isLoading, refetch } = useNonSuspendingQuery<UseCustomerLockScreenMessageQueryType>(
    useCustomerLockScreenMessageQuery,
    { organizationId, list: true },
    isOn && organizationId !== '',
    'network-only',
  );
  // The hook keeps its last answer until the next one lands: another customer's is not this one's.
  const answer = data.organizationLockScreenMessage;
  const lockScreen =
    isOn && answer?.organizationId === organizationId
      ? { message: answer.message ?? null, effectiveMessage: answer.effectiveMessage }
      : null;

  return {
    isOn,
    lockScreen,
    isLoading: isLoading && !lockScreen,
    hasFailed: isOn && !isLoading && !lockScreen,
    // A retry that fails leaves the error it was asked from on screen.
    retry: () => void refetch().catch(() => undefined),
  };
}

/** Saves the customer's message; `null` returns it to the default. Admins and owners only. The caller owns the toast. */
export function useSetCustomerLockScreenMessage() {
  const [commit] = useMutation<UseCustomerLockScreenMessageMutationType>(useCustomerLockScreenMessageMutation);
  return (organizationId: string, message: string | null) =>
    new Promise<void>((resolve, reject) => {
      commit({
        variables: { organizationId, message },
        onCompleted: () => resolve(),
        onError: error => reject(new Error(getRelayErrorMessage(error, 'The message was not saved.'))),
      });
    });
}
