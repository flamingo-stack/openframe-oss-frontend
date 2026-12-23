'use client';
'use no memo';

import { CommandBox } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Link01Icon, Send01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard, useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { getErrorMessage } from '@/lib/handle-api-error';
import { useCreateInstallerLink } from '../hooks/use-installer-files';
import { INSTALLER_NOT_AVAILABLE_MESSAGE, isInstallerNotAvailable } from '../utils/installer-files';
import { sendInstallerLink } from '../utils/send-installer-link';
import { SendToClientFrom, useSenderMailbox } from './send-to-client-from';

/** The backend takes an address of at most 254 characters. */
const sendToClientSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter an email address')
    .max(254, 'This address is too long')
    .email('Enter a valid email address'),
});

type SendToClientForm = z.infer<typeof sendToClientSchema>;

interface SendToClientDialogProps {
  organizationId: string;
  customerName: string;
  onClose: () => void;
  /** The backend refused because the tenant's name looks like a brand. */
  onUnavailable: () => void;
}

/**
 * Send to Client: a link to the public download page, copied, or emailed to the client from one of the MSP's own Email
 * to Ticket mailboxes. Every link the backend makes is a new install code, so one opening makes one, shared by Copy
 * Link and every Send, and shows it before the email goes: a failed email leaves it to hand over. Only a link the
 * backend no longer knows is dropped, and the next click makes a new one. Without a mailbox that can send, Copy Link
 * still works. Mounted per opening.
 *
 * Copy Link hands the clipboard the link while it is still being made: a browser accepts a write only inside the
 * click, and the request outlasts it. The copy's toast then says why no link came (`writeClipboard`).
 */
export function SendToClientDialog({ organizationId, customerName, onClose, onUnavailable }: SendToClientDialogProps) {
  const { toast } = useToast();
  const [link, setLink] = useState<string | null>(null);
  // Set inside the click, so React draws the buttons off before the next one: two clicks would be two emails.
  const [busy, setBusy] = useState<'copy' | 'send' | null>(null);
  const create = useCreateInstallerLink({ onUnavailable });
  const sender = useSenderMailbox(organizationId);
  const { mailbox } = sender;
  const { copy } = useCopyToClipboard({
    successDescription: 'Link copied to clipboard',
    errorDescription: 'Could not copy the link',
  });

  const form = useForm<SendToClientForm>({
    resolver: zodResolver(sendToClientSchema),
    mode: 'onTouched',
    defaultValues: { email: '' },
  });

  const unavailable = isInstallerNotAvailable(create.error);
  const noEmail = sender.status !== 'pending' && !mailbox;
  // Off while the mailboxes are read again too: it would use the one just refused.
  const canSend = form.formState.isValid && mailbox && !sender.reading && busy === null && !unavailable;

  /** The link of this opening: the one already made, or a new one. */
  const openingLink = async () => {
    if (link) return link;
    const made = await create.mutateAsync({ organizationId });
    setLink(made);
    return made;
  };

  const copyLink = () => {
    if (link) {
      void copy(link);
      return;
    }
    setBusy('copy');
    void copy(
      openingLink().finally(() => setBusy(null)),
      { errorTitle: 'Link not copied' },
    );
  };

  const notSent = (description: string) => toast({ title: 'Email not sent', description, variant: 'destructive' });

  const emailLink = async (to: string, mailboxId: string) => {
    let made: string;
    try {
      made = await openingLink();
    } catch (error) {
      notSent(getErrorMessage(error));
      return;
    }
    const outcome = await sendInstallerLink({ link: made, to, mailboxId });
    if (outcome.state === 'SENT') {
      toast({ title: 'Link sent', description: `Sent to ${to}`, variant: 'success' });
    } else if (outcome.state === 'UNCONFIRMED') {
      toast({ title: 'The email may have been sent', description: outcome.reason, variant: 'destructive' });
    } else {
      notSent(outcome.reason);
      if (outcome.problem === 'address') form.setError('email', { message: outcome.reason });
      if (outcome.problem === 'link') setLink(null);
      if (outcome.problem === 'mailbox') sender.reread();
    }
  };

  const send = () => {
    if (!canSend) return;
    setBusy('send');
    void form
      .handleSubmit(({ email }) => emailLink(email, mailbox.id))()
      .finally(() => setBusy(null));
  };

  return (
    <SimpleModal
      isOpen
      // While a link is being made or sent the dialog stays: its answer is shown here.
      onClose={busy ? () => {} : onClose}
      title="Send to Client"
      className="text-left md:max-w-[600px]"
      // The email's error is drawn below the field, outside its box: the scrolling body keeps room for it when the
      // field is the last thing in it.
      contentClassName="flex flex-col gap-[var(--spacing-system-mf)] pb-[var(--spacing-system-l)]"
      footer={
        <>
          <Button type="button" variant="outline" className="flex-1" disabled={busy !== null} onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            leftIcon={<Link01Icon className="h-5 w-5" />}
            loading={busy === 'copy'}
            disabled={busy !== null || unavailable}
            onClick={copyLink}
          >
            Copy Link
          </Button>
          <Button
            type="button"
            variant="accent"
            className="flex-1"
            leftIcon={<Send01Icon className="h-5 w-5" />}
            loading={busy === 'send'}
            disabled={!canSend}
            onClick={send}
          >
            Send
          </Button>
        </>
      }
    >
      <p className="text-ods-text-primary text-h4">
        The link opens a page with the installer for your client&apos;s computer. It adds devices to {customerName}{' '}
        until you click Revoke All Files.
      </p>
      {unavailable && (
        <p role="alert" className="text-ods-error text-h6">
          {INSTALLER_NOT_AVAILABLE_MESSAGE}
        </p>
      )}
      <SendToClientFrom sender={sender} disabled={busy !== null} />
      <Controller
        name="email"
        control={form.control}
        render={({ field, fieldState }) => (
          <Input
            {...field}
            type="email"
            autoComplete="email"
            label="Client Email"
            aria-label="Client Email"
            labelVariant="large"
            placeholder="client@example.com"
            error={fieldState.error?.message}
            aria-invalid={fieldState.invalid}
            disabled={noEmail || busy !== null}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                send();
              }
            }}
          />
        )}
      />
      {link && (
        <CommandBox
          title="Installer Link"
          command={link}
          onCopy={() => void copy(link)}
          copyAriaLabel="Copy installer link"
          commandClassName="text-ods-accent"
        />
      )}
    </SimpleModal>
  );
}
