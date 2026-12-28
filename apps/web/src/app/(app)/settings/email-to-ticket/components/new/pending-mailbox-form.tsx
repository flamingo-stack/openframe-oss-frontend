'use client';
'use no memo';

import { Link01BreakIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { graphql, useFragment, useMutation } from 'react-relay';
import type { pendingMailboxForm_mailbox$key } from '@/__generated__/pendingMailboxForm_mailbox.graphql';
import type { pendingMailboxFormActivateMutation as ActivateMutationType } from '@/__generated__/pendingMailboxFormActivateMutation.graphql';
import type { pendingMailboxFormProviderMutation as ProviderMutationType } from '@/__generated__/pendingMailboxFormProviderMutation.graphql';
import { MailboxProvider } from '@/generated/schema-enums';
import { knownValue } from '@/lib/exhaustive-map';
import { routes } from '@/lib/routes';
import { blockListRowOfField, blockListValues, SERVER_REFUSAL } from '../../utils/block-list-rows';
import { mailboxRequestErrorMessage, mailboxUserErrorField, mailboxUserErrorMessage } from '../../utils/mailbox-errors';
import { DisconnectMailboxDialog } from '../details/disconnect-mailbox-dialog';
import { BlockListFields } from '../form/block-list-fields';
import {
  EMPTY_MAILBOX_SETTINGS,
  type MailboxSettingsFormData,
  mailboxDefaultsValues,
  mailboxSettingsSchema,
} from '../form/mailbox-defaults';
import { MailboxDefaultsFields } from '../form/mailbox-defaults-fields';
import { SAVE_MAILBOX_ACTION } from '../shared/mailbox-page-frame';
import { ForwardingCard } from './forwarding-card';
import { IdentityFields, supportAddressSchema } from './identity-fields';
import { GENERATE_LABEL, NewMailboxFrame } from './new-mailbox-frame';
import { RepliesSection } from './replies-section';
import { useGenerateMailbox } from './use-generate-mailbox';

const pendingMailboxFormFragment = graphql`
  fragment pendingMailboxForm_mailbox on Mailbox {
    id
    supportAddress
    provider
    ...forwardingCard_mailbox
    ...repliesSection_mailbox
    ...disconnectMailboxDialog_mailbox
  }
`;

const providerMutation = graphql`
  mutation pendingMailboxFormProviderMutation($input: UpdatePendingMailboxInput!) {
    updatePendingMailbox(input: $input) {
      mailbox {
        id
        ...pendingMailboxForm_mailbox
      }
      userErrors {
        ...mailboxErrors_userError
      }
    }
  }
`;

const activateMutation = graphql`
  mutation pendingMailboxFormActivateMutation($input: ActivateMailboxInput!) {
    activateMailbox(input: $input) {
      mailbox {
        id
        setUpAt
      }
      userErrors {
        ...mailboxErrors_userError
      }
    }
  }
`;

interface PendingMailboxFormProps {
  mailbox: pendingMailboxForm_mailbox$key;
  /** True from Disconnect's confirm until its answer: the record leaves the store before the page does. */
  onLeavingChange: (leaving: boolean) => void;
}

/**
 * The setup of a mailbox not saved yet: provider, its forwarding address, steps and test, the send-only sign-in, the
 * routing defaults, the Block list, Save Mailbox and Disconnect. Save takes no passed test and leaves the receiving
 * state as the test left it (D52): a mailbox saved untested stays NOT RECEIVING until Check Forwarding on its details
 * page passes.
 */
export function PendingMailboxForm({ mailbox, onLeavingChange }: PendingMailboxFormProps) {
  const data = useFragment(pendingMailboxFormFragment, mailbox);
  const { toast } = useToast();
  const router = useRouter();
  const provider = knownValue(MailboxProvider, data.provider) ?? MailboxProvider.MICROSOFT_365;
  const [address, setAddress] = useState(data.supportAddress);
  // Generate replaces the mailbox under this form: the field takes the new one's address as the server spells it.
  const [addressOf, setAddressOf] = useState(data.id);
  if (addressOf !== data.id) {
    setAddressOf(data.id);
    setAddress(data.supportAddress);
  }
  const { generate, isGenerating } = useGenerateMailbox();
  const [commitProvider, isChangingProvider] = useMutation<ProviderMutationType>(providerMutation);
  const [commitActivate, isSaving] = useMutation<ActivateMutationType>(activateMutation);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const form = useForm<MailboxSettingsFormData>({
    resolver: zodResolver(mailboxSettingsSchema),
    defaultValues: EMPTY_MAILBOX_SETTINGS,
  });

  // The forwarding address was made for the address it was generated for: another address needs its own.
  const addressChanged = address.trim().toLowerCase() !== data.supportAddress;
  const busy = isGenerating || isChangingProvider || isSaving;

  const changeProvider = (next: MailboxProvider) => {
    if (next === provider) return;
    const fail = (description: string) => {
      toast({ title: 'Could not change the provider', description, variant: 'destructive' });
    };
    commitProvider({
      variables: { input: { mailboxId: data.id, provider: next } },
      onCompleted: ({ updatePendingMailbox: { userErrors } }) => {
        const [refusal] = userErrors;
        if (refusal) fail(mailboxUserErrorMessage(refusal));
      },
      onError: error => fail(mailboxRequestErrorMessage(error)),
    });
  };

  const save = form.handleSubmit(values => {
    const fail = (description: string) => {
      toast({ title: 'Could not save the mailbox', description, variant: 'destructive' });
    };
    commitActivate({
      variables: {
        input: { mailboxId: data.id, ...mailboxDefaultsValues(values), blockList: blockListValues(values.blockList) },
      },
      onCompleted: ({ activateMailbox: { userErrors } }) => {
        const [refusal] = userErrors;
        if (refusal) {
          const message = mailboxUserErrorMessage(refusal);
          // A refused Block list value (`blockList.<i>`) is marked on its row as well.
          const row = blockListRowOfField(values.blockList, mailboxUserErrorField(refusal));
          if (row != null)
            form.setError(`blockList.${row}.value`, { type: SERVER_REFUSAL, message }, { shouldFocus: true });
          fail(message);
          return;
        }
        toast({
          title: 'Mailbox saved',
          description: `Emails forwarded from ${data.supportAddress} now become tickets.`,
          variant: 'success',
        });
        router.replace(routes.settings.emailToTicket.details(data.id));
      },
      onError: error => fail(mailboxRequestErrorMessage(error)),
    });
  });

  return (
    <NewMailboxFrame
      actions={[
        {
          label: 'Disconnect',
          variant: 'outline',
          icon: <Link01BreakIcon className="h-5 w-5 text-ods-text-secondary" />,
          onClick: () => setDisconnectOpen(true),
          disabled: busy,
        },
        {
          ...SAVE_MAILBOX_ACTION,
          // The forwarding address belongs to the address it was generated for: a changed one is generated again first.
          disabled: addressChanged || busy,
          loading: isSaving,
          onClick: save,
        },
      ]}
    >
      <IdentityFields
        provider={provider}
        onProviderChange={changeProvider}
        address={address}
        onAddressChange={setAddress}
        disabled={busy}
      />
      {addressChanged ? (
        <div>
          <Button
            variant="accent"
            onClick={() => generate({ provider, supportAddress: address.trim(), replacesMailboxId: data.id })}
            disabled={!supportAddressSchema.safeParse(address).success || busy}
            loading={isGenerating}
            className="w-full content-md:w-auto"
          >
            {GENERATE_LABEL}
          </Button>
        </div>
      ) : (
        <ForwardingCard mailbox={data} disabled={busy} />
      )}
      {/* The sign-in belongs to this mailbox: an address changed and not generated again has none yet. */}
      {!addressChanged && <RepliesSection mailbox={data} disabled={busy} />}
      <MailboxDefaultsFields control={form.control} setValue={form.setValue} disabled={busy} />
      <BlockListFields control={form.control} disabled={busy} />
      <DisconnectMailboxDialog
        mailbox={data}
        open={disconnectOpen}
        onOpenChange={setDisconnectOpen}
        onLeavingChange={onLeavingChange}
      />
    </NewMailboxFrame>
  );
}
