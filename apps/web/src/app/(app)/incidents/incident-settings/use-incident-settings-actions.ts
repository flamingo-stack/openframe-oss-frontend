'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { RecordSourceSelectorProxy } from 'relay-runtime';
import type { useIncidentSettingsActionsResetMutation as ResetMutation } from '@/__generated__/useIncidentSettingsActionsResetMutation.graphql';
import type { useIncidentSettingsActionsResponseTimesMutation as ResponseTimesMutation } from '@/__generated__/useIncidentSettingsActionsResponseTimesMutation.graphql';
import type { useIncidentSettingsActionsTicketsMutation as TicketsMutation } from '@/__generated__/useIncidentSettingsActionsTicketsMutation.graphql';
import { IncidentSettingsSection, type InsightSeverity } from '@/generated/schema-enums';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import type { AcknowledgementLasts } from './incident-settings-fields';
import { type IncidentSettingsSectionId, sectionTitle } from './incident-settings-labels';

// Every answer is the scope's settings as the pages read them.
const responseTimesMutation = graphql`
  mutation useIncidentSettingsActionsResponseTimesMutation($organizationId: ID, $input: IncidentResponseTimesInput!) {
    updateIncidentResponseTimes(organizationId: $organizationId, input: $input) {
      ...incidentSettingsFields_settings
    }
  }
`;

const ticketsMutation = graphql`
  mutation useIncidentSettingsActionsTicketsMutation($organizationId: ID, $input: IncidentTicketSettingsInput!) {
    updateIncidentTicketSettings(organizationId: $organizationId, input: $input) {
      ...incidentSettingsFields_settings
    }
  }
`;

const resetMutation = graphql`
  mutation useIncidentSettingsActionsResetMutation($organizationId: ID!, $section: IncidentSettingsSection!) {
    resetOrganizationIncidentSettingsSection(organizationId: $organizationId, section: $section) {
      ...incidentSettingsFields_settings
    }
  }
`;

const SECTIONS: Record<IncidentSettingsSectionId, IncidentSettingsSection> = {
  responseTimes: IncidentSettingsSection.RESPONSE_TIMES,
  tickets: IncidentSettingsSection.TICKETS,
};

/**
 * `IncidentSettings` has no id, so Relay cannot match an answer to the record a page read: the answer is linked in
 * place of the scope's root field (`incidentSettings`, or `organizationIncidentSettings(organizationId:)`).
 */
function linkAnswer(field: string, organizationId: string | null) {
  return (store: RecordSourceSelectorProxy) => {
    const answer = store.getRootField(field);
    if (!answer) return;
    if (organizationId) store.getRoot().setLinkedRecord(answer, 'organizationIncidentSettings', { organizationId });
    else store.getRoot().setLinkedRecord(answer, 'incidentSettings');
  };
}

interface Done {
  /** Called once the answer is in, either way: the caller drops what it drew while waiting. */
  onSettled?: () => void;
}

/**
 * Saves one section of one scope's Incident Settings: the tenant defaults (`organizationId` null) or a customer's
 * own. Every change saves at once. A customer's first change to a section makes it its own; `restoreDefaults` drops
 * it.
 */
export function useIncidentSettingsActions(organizationId: string | null, customerName?: string) {
  const { toast } = useToast();
  const [commitResponseTimes, isSavingResponseTimes] = useMutation<ResponseTimesMutation>(responseTimesMutation);
  const [commitTickets, isSavingTickets] = useMutation<TicketsMutation>(ticketsMutation);
  const [commitReset, isResetting] = useMutation<ResetMutation>(resetMutation);
  const scope = organizationId ? (customerName ?? 'This customer') : 'Tenant defaults';

  const feedback = (title: string, { onSettled }: Done) => ({
    onCompleted: () => {
      toast({ title, description: scope, variant: 'success' });
      onSettled?.();
    },
    onError: (error: Error) => {
      toast({
        title: 'Error',
        description: getRelayErrorMessage(error, 'Failed to save the Incident Settings'),
        variant: 'destructive',
      });
      onSettled?.();
    },
  });

  const saveResponseTimes = (lasts: readonly AcknowledgementLasts[], title: string, done: Done = {}) =>
    commitResponseTimes({
      variables: {
        organizationId,
        input: { acknowledgementLasts: lasts.map(({ severity, minutes }) => ({ severity, minutes })) },
      },
      updater: linkAnswer('updateIncidentResponseTimes', organizationId),
      ...feedback(title, done),
    });

  const saveTickets = (minSeverity: InsightSeverity | null, title: string, done: Done = {}) =>
    commitTickets({
      variables: { organizationId, input: { autoTicketMinSeverity: minSeverity } },
      updater: linkAnswer('updateIncidentTicketSettings', organizationId),
      ...feedback(title, done),
    });

  const restoreDefaults = (section: IncidentSettingsSectionId, done: Done = {}) => {
    if (!organizationId) return;
    commitReset({
      variables: { organizationId, section: SECTIONS[section] },
      updater: linkAnswer('resetOrganizationIncidentSettingsSection', organizationId),
      ...feedback(`${sectionTitle(section)} from the tenant defaults`, done),
    });
  };

  return {
    saveResponseTimes,
    saveTickets,
    restoreDefaults,
    isSaving: isSavingResponseTimes || isSavingTickets || isResetting,
  };
}
