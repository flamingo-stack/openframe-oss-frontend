import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type { useAddNewDevicesSettingMutation as SettingMutationType } from '@/__generated__/useAddNewDevicesSettingMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';

const useAddNewDevicesSettingMutation = graphql`
  mutation useAddNewDevicesSettingMutation($input: OsUpdateSettingsInput!) {
    updateOsUpdateSettings(input: $input) {
      addNewDevicesAutomatically
    }
  }
`;

/**
 * Saves `addNewDevicesAutomatically`, the "Auto-update all devices" switch: it flips at once (optimistic), the answer
 * lands on the root `osUpdateSettings` record the switch's query reads, and a failure rolls it back with a toast.
 * `quiet` = no success toast: Turn On for All saves it after its own and says what happened itself.
 */
export function useAddNewDevicesSetting(): {
  save: (next: boolean, options?: { quiet?: boolean }) => void;
  saving: boolean;
} {
  const { toast } = useToast();
  const [commit, saving] = useMutation<SettingMutationType>(useAddNewDevicesSettingMutation);

  const save = (next: boolean, { quiet = false }: { quiet?: boolean } = {}) => {
    commit({
      variables: { input: { addNewDevicesAutomatically: next } },
      optimisticResponse: { updateOsUpdateSettings: { addNewDevicesAutomatically: next } },
      optimisticUpdater: store => {
        store.getRoot().getLinkedRecord('osUpdateSettings')?.setValue(next, 'addNewDevicesAutomatically');
      },
      updater: store => {
        const value = store.getRootField('updateOsUpdateSettings')?.getValue('addNewDevicesAutomatically');
        if (typeof value === 'boolean') {
          store.getRoot().getLinkedRecord('osUpdateSettings')?.setValue(value, 'addNewDevicesAutomatically');
        }
      },
      onCompleted: () => {
        if (quiet) return;
        toast({
          title: next ? 'Auto-update turned on' : 'Auto-update all devices is off',
          description: next
            ? 'New devices join a policy by themselves.'
            : 'Devices keep their policies. New devices wait for you to add them.',
          variant: 'success',
        });
      },
      onError: error => {
        toast({
          title: "Couldn't save the setting",
          description: getRelayErrorMessage(error, 'Failed to save the setting'),
          variant: 'destructive',
        });
      },
    });
  };

  return { save, saving };
}
