'use client';

import { graphql } from 'react-relay';
import type { useCustomerLockScreenMessageMutation as UseCustomerLockScreenMessageMutationType } from '@/__generated__/useCustomerLockScreenMessageMutation.graphql';
import type { useCustomerLockScreenMessageQuery as UseCustomerLockScreenMessageQueryType } from '@/__generated__/useCustomerLockScreenMessageQuery.graphql';
import { useWindowsMdmGate } from '@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { commitMutationPromise } from '@/lib/relay/commit-mutation';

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
      message
      effectiveMessage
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

/**
 * Saves the customer's message; `null` returns it to the default. Admins and owners only. The caller owns the toast.
 * The answer has no `id`, so it is filed under the customer's read by hand: the edit page can stay open after a save,
 * and compares the next one with it.
 */
export async function setCustomerLockScreenMessage(organizationId: string, message: string | null): Promise<void> {
  try {
    await commitMutationPromise<UseCustomerLockScreenMessageMutationType>(
      useCustomerLockScreenMessageMutation,
      { organizationId, message },
      store => {
        const saved = store.getRootField('setOrganizationLockScreenMessage');
        if (saved) store.getRoot().setLinkedRecord(saved, 'organizationLockScreenMessage', { organizationId });
      },
    );
  } catch (error) {
    throw new Error(getRelayErrorMessage(error, 'The message was not saved.'), { cause: error });
  }
}
