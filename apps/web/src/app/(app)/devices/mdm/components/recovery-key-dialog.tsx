'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { graphql, useMutation } from 'react-relay';
import type {
  recoveryKeyDialogRevealMutation as RecoveryKeyDialogRevealMutationType,
  recoveryKeyDialogRevealMutation$data,
} from '@/__generated__/recoveryKeyDialogRevealMutation.graphql';
import { DetailPanel } from '@/app/(app)/monitoring/profiles/detail-panel';
import { DetailRow } from '@/app/(app)/monitoring/profiles/detail-row';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useCopyToClipboard } from '@/app/hooks/use-copy-to-clipboard';
import { formatDateTime } from '@/lib/format-date';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { MdmDialog } from './mdm-dialog';
import { MdmDialogText } from './mdm-dialog-text';

/** Recorded in the audit log with the technician's name, each time. */
const recoveryKeyDialogRevealMutation = graphql`
  mutation recoveryKeyDialogRevealMutation($machineId: String!) {
    revealRecoveryKey(machineId: $machineId) {
      key
      keyProtectorId
      drive
      storedAt
    }
  }
`;

export type RecoveryKey = recoveryKeyDialogRevealMutation$data['revealRecoveryKey'];

/**
 * Asks for the device's BitLocker recovery key: `reveal(machineId, onRevealed)`. A refusal (no key stored, a wiped
 * device) is a toast.
 */
export function useRevealRecoveryKey() {
  const { toast } = useToast();
  const [commit, isRevealing] = useMutation<RecoveryKeyDialogRevealMutationType>(recoveryKeyDialogRevealMutation);
  const reveal = (machineId: string, onRevealed: (key: RecoveryKey) => void) =>
    commit({
      variables: { machineId },
      onCompleted: data => onRevealed(data.revealRecoveryKey),
      onError: error => {
        toast({
          title: "Couldn't show the recovery key",
          description: getRelayErrorMessage(error, 'Try again.'),
          variant: 'destructive',
        });
      },
    });
  return { reveal, isRevealing };
}

/** BitLocker recovery key (Figma 6158:251335): the key to read out to the person at the device. */
export function RecoveryKeyDialog({
  open,
  onClose,
  recoveryKey,
}: {
  open: boolean;
  onClose: () => void;
  recoveryKey: RecoveryKey | null;
}) {
  const { copy } = useCopyToClipboard({ successDescription: 'Recovery key copied to clipboard' });

  return (
    <MdmDialog
      open={open && recoveryKey !== null}
      onClose={onClose}
      title="BitLocker recovery key"
      secondary={{ label: 'Copy', onClick: () => recoveryKey && void copy(recoveryKey.key) }}
      primary={{ label: 'Done', variant: 'accent', onClick: onClose }}
    >
      {recoveryKey && (
        <>
          <DetailPanel>
            <DetailRow columns={1}>
              <InfoCell value={recoveryKey.keyProtectorId} label="Key ID" />
            </DetailRow>
            <DetailRow columns={2}>
              <InfoCell value={recoveryKey.drive} label="Drive" />
              <InfoCell value={formatDateTime(recoveryKey.storedAt)} label="Stored" />
            </DetailRow>
          </DetailPanel>
          <p className="text-ods-text-secondary text-h5">Recovery key</p>
          <p className="break-all text-ods-text-primary text-h3">{recoveryKey.key}</p>
          <MdmDialogText>
            48 digits in eight groups. The user types it on the blue BitLocker recovery screen. After Windows starts,
            OpenFrame replaces this key.
          </MdmDialogText>
          <AttentionAlert
            variant="info"
            title={
              <>
                Viewing is recorded in the Audit log with your name.
                <br />
                Read the key out only to the person at this device.
              </>
            }
          />
        </>
      )}
    </MdmDialog>
  );
}
