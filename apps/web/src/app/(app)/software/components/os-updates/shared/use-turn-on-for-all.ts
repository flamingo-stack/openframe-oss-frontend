'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useTurnOnForAllMutation as TurnOnMutationType } from '@/__generated__/useTurnOnForAllMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

const turnOnMutation = graphql`
  mutation useTurnOnForAllMutation($organizationIds: [String!]) {
    turnOnOsUpdatePolicies(organizationIds: $organizationIds) {
      id
      name
      enabled
      deviceCount
    }
  }
`;

/** One line per policy the devices went to, for the toast: what the preview said would happen. */
export interface TurnOnSummary {
  /** "Two policies created: 32 devices joined Workstations, 6 joined Servers." */
  description: string;
}

/**
 * Turn On for All: every device no policy names joins one (the customer's policy of its type, else the all-customers
 * one, else a new Workstations / Servers policy), and a policy that is off is turned on. The answer changes every count
 * on the OS screens, so the store is marked stale and `onDone` lets the page read them again.
 */
export function useTurnOnForAll(onDone: () => void) {
  const { toast } = useToast();
  const [commit, isInFlight] = useMutation<TurnOnMutationType>(turnOnMutation);

  const turnOn = (organizationIds: readonly string[], summary: TurnOnSummary) => {
    commit({
      variables: { organizationIds: organizationIds.length > 0 ? [...organizationIds] : null },
      updater: store => store.invalidateStore(),
      onCompleted: () => {
        toast({ title: 'Auto-update turned on', description: summary.description, variant: 'success' });
        onDone();
      },
      onError: error => {
        toast({
          title: "Couldn't turn on auto-update",
          description: getRelayErrorMessage(error, 'Failed to turn on auto-update'),
          variant: 'destructive',
        });
      },
    });
  };

  return { turnOn, isTurningOn: isInFlight };
}
