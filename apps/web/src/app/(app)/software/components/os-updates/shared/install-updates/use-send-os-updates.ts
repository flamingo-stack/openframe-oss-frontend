'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type {
  OsUpdateInstallInput,
  useSendOsUpdatesInstallMutation as InstallMutationType,
} from '@/__generated__/useSendOsUpdatesInstallMutation.graphql';
import type { useSendOsUpdatesRetryMutation as RetryMutationType } from '@/__generated__/useSendOsUpdatesRetryMutation.graphql';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { pluralize } from '@/lib/pluralize';
import type { InstallMode } from '../install-updates-modal';
import { INSTALL_COPY } from './install-updates-copy';

const installMutation = graphql`
  mutation useSendOsUpdatesInstallMutation($input: OsUpdateInstallInput!) {
    installOsUpdates(input: $input) {
      id
      deviceCount
    }
  }
`;

const retryMutation = graphql`
  mutation useSendOsUpdatesRetryMutation($input: OsUpdateInstallInput!) {
    retryFailedOsUpdates(input: $input) {
      id
      deviceCount
    }
  }
`;

/**
 * Update All / Retry All: sends the install command for the scope. The answer changes every count on the OS screens,
 * so the store is marked stale; `onSent` runs after the success toast.
 */
export function useSendOsUpdates(mode: InstallMode, onSent: () => void) {
  const { toast } = useToast();
  const [commitInstall, installing] = useMutation<InstallMutationType>(installMutation);
  const [commitRetry, retrying] = useMutation<RetryMutationType>(retryMutation);

  const done = (deviceCount: number) => {
    toast({
      title: INSTALL_COPY[mode].sentTitle,
      description: `The install command went to ${pluralize(deviceCount, 'device')}.`,
      variant: 'success',
    });
    onSent();
  };
  const failed = (error: Error) => {
    toast({
      title: "Couldn't send the updates",
      description: getRelayErrorMessage(error, 'Failed to send the install command'),
      variant: 'destructive',
    });
  };

  const send = (input: OsUpdateInstallInput) => {
    const common = {
      variables: { input },
      updater: (store: { invalidateStore: () => void }) => store.invalidateStore(),
    };
    if (mode === 'retry') {
      commitRetry({ ...common, onCompleted: r => done(r.retryFailedOsUpdates.deviceCount), onError: failed });
    } else {
      commitInstall({ ...common, onCompleted: r => done(r.installOsUpdates.deviceCount), onError: failed });
    }
  };

  return { send, sending: installing || retrying };
}
