'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { useIncidentGroupActionsAcknowledgeMutation as AcknowledgeMutation } from '@/__generated__/useIncidentGroupActionsAcknowledgeMutation.graphql';
import type { useIncidentGroupActionsResolveDevicesMutation as ResolveDevicesMutation } from '@/__generated__/useIncidentGroupActionsResolveDevicesMutation.graphql';
import type { useIncidentGroupActionsResolveMutation as ResolveMutation } from '@/__generated__/useIncidentGroupActionsResolveMutation.graphql';
import type { useIncidentGroupActionsSnoozeMutation as SnoozeMutation } from '@/__generated__/useIncidentGroupActionsSnoozeMutation.graphql';
import { toInstant } from '@/lib/graphql-scalars';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { markListChanged } from '@/lib/list-refresh';
import { pluralize } from '@/lib/pluralize';

// Every answer is the group as the details page reads it, so the payload rewrites the record in place.
const acknowledgeMutation = graphql`
  mutation useIncidentGroupActionsAcknowledgeMutation($input: InsightGroupIdInput!) {
    acknowledgeInsightGroup(input: $input) {
      ...insightGroupFields_insightGroup
    }
  }
`;

const snoozeMutation = graphql`
  mutation useIncidentGroupActionsSnoozeMutation($input: SnoozeInsightGroupInput!) {
    snoozeInsightGroup(input: $input) {
      ...insightGroupFields_insightGroup
    }
  }
`;

const resolveMutation = graphql`
  mutation useIncidentGroupActionsResolveMutation($input: InsightGroupIdInput!) {
    resolveInsightGroup(input: $input) {
      ...insightGroupFields_insightGroup
    }
  }
`;

const resolveDevicesMutation = graphql`
  mutation useIncidentGroupActionsResolveDevicesMutation($input: ResolveInsightGroupInsightsInput!) {
    resolveInsightGroupInsights(input: $input) {
      ...insightGroupFields_insightGroup
    }
  }
`;

/** What an action needs to know about its incident: the opaque id to mutate and the title for the toast. */
export interface IncidentGroupTarget {
  id: string;
  title: string;
}

/**
 * Acknowledge, Snooze and Resolve on a grouped incident, for the list's row menu and the details page. Snooze needs a
 * moment, so it is two steps: `requestSnooze` parks the incident for the modal, `confirmSnooze(until)` sends it.
 * Resolve takes every open device, or only the named ones (`insightIds`, opaque `Insight.id`s); the group closes
 * when none is left open. Every action moves the incident between the lists' tabs: the incidents lists are marked
 * changed, and `onChanged` is for what else the caller draws (the devices of the incident).
 */
export function useIncidentGroupActions(onChanged?: () => void) {
  const { toast } = useToast();
  const [commitAcknowledge, isAcknowledging] = useMutation<AcknowledgeMutation>(acknowledgeMutation);
  const [commitSnooze, isSnoozing] = useMutation<SnoozeMutation>(snoozeMutation);
  const [commitResolve, isResolvingAll] = useMutation<ResolveMutation>(resolveMutation);
  const [commitResolveDevices, isResolvingDevices] = useMutation<ResolveDevicesMutation>(resolveDevicesMutation);
  const isResolving = isResolvingAll || isResolvingDevices;
  const isMutating = isAcknowledging || isSnoozing || isResolving;

  const [snoozeTarget, setSnoozeTarget] = useState<IncidentGroupTarget | null>(null);

  const feedback = (title: string, description: string, done?: () => void) => ({
    onCompleted: () => {
      toast({ title, description, variant: 'success' });
      markListChanged('insights');
      done?.();
      onChanged?.();
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: getRelayErrorMessage(error, 'Failed to update the incident'),
        variant: 'destructive',
      });
    },
  });

  const acknowledge = (target: IncidentGroupTarget) =>
    commitAcknowledge({
      variables: { input: { id: target.id } },
      ...feedback('Incident acknowledged', `"${target.title}" is now acknowledged.`),
    });

  const confirmSnooze = (until: Date) => {
    if (!snoozeTarget) return;
    commitSnooze({
      variables: { input: { id: snoozeTarget.id, until: toInstant(until) } },
      ...feedback('Incident snoozed', `"${snoozeTarget.title}" is now snoozed.`, () => setSnoozeTarget(null)),
    });
  };

  const resolve = (target: IncidentGroupTarget, insightIds?: readonly string[], done?: () => void) => {
    if (!insightIds) {
      commitResolve({
        variables: { input: { id: target.id } },
        ...feedback('Incident resolved', `"${target.title}" is now resolved.`, done),
      });
      return;
    }
    commitResolveDevices({
      variables: { input: { id: target.id, insightIds: [...insightIds] } },
      ...feedback(
        `${pluralize(insightIds.length, 'device')} resolved`,
        `On "${target.title}". The incident resolves once no device is left open.`,
        done,
      ),
    });
  };

  return {
    acknowledge,
    requestSnooze: setSnoozeTarget,
    snoozeTarget,
    cancelSnooze: () => setSnoozeTarget(null),
    confirmSnooze,
    resolve,
    isMutating,
    isSnoozing,
    isResolving,
  };
}
