import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useIncidentDefaultsSettingMutation as DefaultsMutationType } from '@/__generated__/useIncidentDefaultsSettingMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { type IncidentSettings, incidentSettingsInput } from '../shared/incident-settings';

const useIncidentDefaultsSettingMutation = graphql`
  mutation useIncidentDefaultsSettingMutation($input: OsUpdateSettingsInput!) {
    updateOsUpdateSettings(input: $input) {
      addNewDevicesAutomatically
      incidentDefaults {
        ...incidentSettings_settings
      }
    }
  }
`;

/**
 * Saves Incident Defaults, the incident settings new policies start with. Each change is saved at once (optimistic):
 * the answer lands on the root `osUpdateSettings` record the section's query reads, and a failure rolls it back with a
 * toast. The input restates "Auto-update all devices" as the page shows it: the API requires it on every save.
 */
export function useIncidentDefaultsSetting(): {
  save: (next: IncidentSettings, addNewDevicesAutomatically: boolean) => void;
  saving: boolean;
} {
  const { toast } = useToast();
  const [commit, saving] = useMutation<DefaultsMutationType>(useIncidentDefaultsSettingMutation);

  const save = (next: IncidentSettings, addNewDevicesAutomatically: boolean) => {
    const incidentDefaults = incidentSettingsInput(next);
    commit({
      variables: { input: { addNewDevicesAutomatically, incidentDefaults } },
      optimisticUpdater: store => {
        const stored = store.getRoot().getLinkedRecord('osUpdateSettings')?.getLinkedRecord('incidentDefaults');
        if (!stored) return;
        stored.setValue(incidentDefaults.createIncident, 'createIncident');
        stored.setValue(incidentDefaults.severity, 'severity');
        stored.setValue(incidentDefaults.createTicket, 'createTicket');
        stored.setValue(incidentDefaults.ticketStatusId, 'ticketStatusId');
        stored.setValue(incidentDefaults.ticketAssigneeId, 'ticketAssigneeId');
      },
      updater: store => {
        const answer = store.getRootField('updateOsUpdateSettings');
        const settings = store.getRoot().getLinkedRecord('osUpdateSettings');
        const saved = answer?.getLinkedRecord('incidentDefaults');
        if (!settings || !saved) return;
        settings.setLinkedRecord(saved, 'incidentDefaults');
        const autoUpdate = answer?.getValue('addNewDevicesAutomatically');
        if (typeof autoUpdate === 'boolean') settings.setValue(autoUpdate, 'addNewDevicesAutomatically');
      },
      onCompleted: () => {
        toast({
          title: 'Incident defaults saved',
          description: 'New policies start with them. Existing policies keep their own.',
          variant: 'success',
        });
      },
      onError: error => {
        toast({
          title: "Couldn't save the incident defaults",
          description: getRelayErrorMessage(error, 'Failed to save the incident defaults'),
          variant: 'destructive',
        });
      },
    });
  };

  return { save, saving };
}
