'use client';

import { Input, Label } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type KeyboardEvent, useId, useState } from 'react';
import { graphql, useMutation } from 'react-relay';
import type { wipeDeviceDialogMutation as WipeDeviceDialogMutationType } from '@/__generated__/wipeDeviceDialogMutation.graphql';
import { AttentionAlert } from '@/app/components/shared/attention-alert';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { MdmDialog } from './mdm-dialog';
import { MdmDialogText } from './mdm-dialog-text';

const wipeDeviceDialogMutation = graphql`
  mutation wipeDeviceDialogMutation($input: WipeWindowsDeviceInput!) {
    wipeWindowsDevice(input: $input) {
      ...deviceMdmMenuFields_machine
      ...mdmTabBannerFields_machine
    }
  }
`;

/**
 * Whether the typed name confirms the wipe: the name as the dialog shows it, case included, ignoring spaces around
 * either. The backend checks the same way and also takes the device's other names; the dialog asks for the one it
 * shows.
 */
export function confirmsWipe(typed: string, name: string): boolean {
  const expected = name.trim();
  return expected !== '' && typed.trim() === expected;
}

/**
 * Wipe Device (Figma 6158:251552, typed 6158:252899): a factory reset, confirmed by typing the device's name. The
 * button stays disabled until it matches.
 */
export function WipeDeviceDialog({
  open,
  onClose,
  machineId,
  name,
}: {
  open: boolean;
  onClose: () => void;
  machineId: string;
  name: string;
}) {
  const { toast } = useToast();
  const inputId = useId();
  const [typed, setTyped] = useState('');
  const [commit, isWiping] = useMutation<WipeDeviceDialogMutationType>(wipeDeviceDialogMutation);
  const confirmed = confirmsWipe(typed, name);

  const close = () => {
    setTyped('');
    onClose();
  };

  const wipe = () => {
    if (!confirmed || isWiping) return;
    commit({
      variables: { input: { machineId, confirmation: typed.trim() } },
      onCompleted: () => {
        toast({
          title: 'Wipe sent',
          description: `${name} resets at its next check-in. After the reset OpenFrame can't reach it.`,
          variant: 'success',
        });
        close();
      },
      onError: error => {
        toast({
          title: "Couldn't wipe the device",
          description: getRelayErrorMessage(error, 'The wipe was not sent.'),
          variant: 'destructive',
        });
      },
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      wipe();
    }
  };

  return (
    <MdmDialog
      open={open}
      onClose={close}
      title={`Wipe ${name}?`}
      primary={{ label: 'Wipe Device', variant: 'destructive', onClick: wipe, disabled: !confirmed }}
      pending={isWiping}
    >
      <MdmDialogText>
        {name} resets to factory settings: every file, app and account on it is erased, the OpenFrame agent too. If
        it&apos;s offline, the reset starts when it&apos;s back online.
      </MdmDialogText>
      <AttentionAlert
        variant="error"
        title="This can't be undone"
        description="After the wipe OpenFrame can't reach it; it stays in Devices as Wiped."
      />
      <div className="flex flex-col gap-[var(--spacing-system-xxs)]">
        <Label htmlFor={inputId} className="text-ods-text-primary text-h4">
          Type {name} to confirm
        </Label>
        <Input
          id={inputId}
          value={typed}
          onChange={event => setTyped(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Device name"
          autoComplete="off"
          spellCheck={false}
          disabled={isWiping}
        />
      </div>
    </MdmDialog>
  );
}
