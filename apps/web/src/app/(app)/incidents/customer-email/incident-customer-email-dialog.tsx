'use client';
'use no memo';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { incidentQueryKeys } from '../utils/query-keys';
import {
  fetchCustomerEmailDraft,
  fetchCustomerEmailOptions,
  type SendCustomerEmailInput,
  sendCustomerEmail,
} from './customer-email-api';
import { queuedToast, sendFailure, unavailableCopy } from './customer-email-errors';
import {
  type CustomerEmailForm,
  customerEmailFormSchema,
  DraftFields,
  RouteFields,
  seededForm,
} from './customer-email-form';

const DIALOG_TITLE = 'Email Customer';

/** Both reads run once per opening, and the next opening reads again. */
const READ_PER_OPENING = { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, gcTime: 0 } as const;

interface IncidentCustomerEmailDialogProps {
  /** The opaque `InsightGroup.id`: the draft and the send take it. */
  groupId: string;
  /** The raw `Organization.organizationId` of the incident's customer. */
  organizationId: string;
  onClose: () => void;
  /** The email was queued, or may have been: What Was Done reads its history again. */
  onQueued: () => void;
}

/**
 * Email Customer: from a support mailbox to the customer's contacts, with the draft written from the incident's saved
 * Mingo summary. From and To come from where the email can go; Subject and Text from the draft, each with its own
 * skeleton. A draft that lands late, or again, fills only the fields nobody has changed. The send only queues the
 * email: its result is a line in What Was Done. When no email can go, From and To turn off and the draft stays open to
 * read, change and Copy: a disabled field greys its text past reading.
 */
export function IncidentCustomerEmailDialog({
  groupId,
  organizationId,
  onClose,
  onQueued,
}: IncidentCustomerEmailDialogProps) {
  const { toast } = useToast();
  const { copy } = useCopyToClipboard({ successDescription: 'The subject and the text are copied.' });
  const sending = useRef(false);

  const options = useQuery({
    queryKey: incidentQueryKeys.customerEmailOptions(organizationId),
    queryFn: () => fetchCustomerEmailOptions(organizationId),
    ...READ_PER_OPENING,
  });
  const draft = useQuery({
    queryKey: incidentQueryKeys.customerEmailDraft(groupId),
    queryFn: () => fetchCustomerEmailDraft(groupId),
    ...READ_PER_OPENING,
  });

  const form = useForm<CustomerEmailForm>({
    resolver: zodResolver(customerEmailFormSchema),
    // Send stays off until the form is valid, so submitting never validates: each change does, and says why.
    mode: 'onChange',
    defaultValues: seededForm(undefined, undefined),
    values: seededForm(options.data, draft.data),
    resetOptions: { keepDirtyValues: true },
  });

  const send = useMutation({
    mutationFn: (input: SendCustomerEmailInput) => sendCustomerEmail(input),
    retry: 0,
    onSuccess: (_queued, input) => {
      toast(queuedToast(input.to));
      onQueued();
      onClose();
    },
    onError: error => {
      const failure = sendFailure(error);
      toast(failure.toast);
      if (failure.mayBeQueued) onQueued();
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  const loaded = options.data;
  const sendable = loaded?.mailboxes.filter(mailbox => mailbox.canSend) ?? [];
  const choosesMailbox = sendable.length > 1;
  const available = loaded?.available === true;
  const routeDisabled = !available || send.isPending;

  const values = form.watch();
  const ready = customerEmailFormSchema.safeParse(values).success && (!choosesMailbox || values.mailboxId !== '');
  const canSend = available && ready && !send.isPending;
  const canCopy = values.subject.trim() !== '' || values.text.trim() !== '';

  // While a send is on its way the dialog stays: reopened, it could send a second email, and the first send's answer
  // would close the new one.
  const close = send.isPending ? () => {} : onClose;

  const submit = form.handleSubmit(({ mailboxId, to, subject, text }) => {
    // One email per click: a second click while the first is on its way sends nothing.
    if (sending.current || !canSend) return;
    sending.current = true;
    send.mutate({ id: groupId, ...(choosesMailbox ? { mailboxId } : {}), to, subject, text });
  });

  const copyEmail = () => {
    const { subject, text } = form.getValues();
    void copy([subject, text].filter(part => part.trim() !== '').join('\n\n'));
  };

  return (
    <SimpleModal
      isOpen
      onClose={close}
      title={DIALOG_TITLE}
      className="md:max-w-[720px]"
      contentClassName="w-full"
      footer={
        <>
          <Button type="button" variant="outline" disabled={send.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="outline" disabled={!canCopy} onClick={copyEmail}>
            Copy
          </Button>
          <Button
            type="button"
            variant="accent"
            loading={send.isPending}
            disabled={!canSend}
            onClick={() => void submit()}
          >
            Send
          </Button>
        </>
      }
    >
      {/* No <form>: Enter in the subject must not send an email. */}
      <div className="flex flex-col gap-[var(--spacing-system-m)]">
        {options.isError && (
          <SectionLoadError
            message="Couldn't read the mailboxes and the customer's contacts."
            onRetry={() => void options.refetch()}
          />
        )}
        {loaded && !loaded.available && (
          <p role="status" className="text-ods-text-primary text-h4">
            {unavailableCopy(loaded.unavailableReason)}
          </p>
        )}

        <RouteFields
          control={form.control}
          options={options.data}
          choosesMailbox={choosesMailbox}
          disabled={routeDisabled}
          loading={options.isPending}
        />
        <DraftFields
          control={form.control}
          disabled={send.isPending}
          loading={draft.isPending}
          failed={draft.isError}
          onRetry={() => void draft.refetch()}
        />
      </div>
    </SimpleModal>
  );
}
