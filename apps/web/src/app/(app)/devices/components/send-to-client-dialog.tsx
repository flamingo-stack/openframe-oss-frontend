'use client';
'use no memo';

import { CommandBox } from '@flamingo-stack/openframe-frontend-core/components/features';
import { Link01Icon, Send01Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Input } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { useCreateInstallerLink } from '../hooks/use-installer-files';
import { INSTALLER_NOT_AVAILABLE_MESSAGE, isInstallerNotAvailable } from '../utils/installer-files';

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
 * Send to Client: a link to the public download page, emailed to the client or copied. Every link the backend makes is
 * a new install code, so Copy Link makes one per opening and copies that one again; Send emails a link of its own.
 * The dialog then shows the link it got. Mounted per opening, so a new opening makes a new link.
 *
 * Copy Link hands the clipboard the link while it is still being made: a browser accepts a write only inside the
 * click, and the request outlasts it. The copy's toast then says why no link came (`writeClipboard`).
 */
export function SendToClientDialog({ organizationId, customerName, onClose, onUnavailable }: SendToClientDialogProps) {
  const [link, setLink] = useState<string | null>(null);
  const create = useCreateInstallerLink({ onUnavailable });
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
  const sending = create.isPending && create.variables?.email !== undefined;
  const copying = create.isPending && create.variables?.email === undefined;
  const canSend = form.formState.isValid && !create.isPending && !unavailable;

  const copyLink = () => {
    if (link) {
      void copy(link);
      return;
    }
    const made = create.mutateAsync({ organizationId }).then(answer => {
      setLink(answer.link);
      return answer.link;
    });
    void copy(made, { errorTitle: 'Link not copied' });
  };

  const send = form.handleSubmit(({ email }) =>
    create.mutate({ organizationId, email }, { onSuccess: made => setLink(made.link) }),
  );

  return (
    <SimpleModal
      isOpen
      // While a link is being made the dialog stays: its answer is shown here.
      onClose={create.isPending ? () => {} : onClose}
      title="Send to Client"
      className="text-left md:max-w-[600px]"
      // The email's error is drawn below the field, outside its box: the scrolling body keeps room for it when the
      // field is the last thing in it.
      contentClassName="flex flex-col gap-[var(--spacing-system-mf)] pb-[var(--spacing-system-l)]"
      footer={
        <>
          <Button type="button" variant="outline" className="flex-1" disabled={create.isPending} onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            leftIcon={<Link01Icon className="h-5 w-5" />}
            loading={copying}
            disabled={create.isPending || unavailable}
            onClick={copyLink}
          >
            Copy Link
          </Button>
          <Button
            type="button"
            variant="accent"
            className="flex-1"
            leftIcon={<Send01Icon className="h-5 w-5" />}
            loading={sending}
            disabled={!canSend}
            onClick={() => void send()}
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
      <Controller
        name="email"
        control={form.control}
        render={({ field, fieldState }) => (
          <Input
            {...field}
            type="email"
            autoComplete="email"
            label="Client Email"
            labelVariant="large"
            placeholder="client@example.com"
            error={fieldState.error?.message}
            disabled={create.isPending}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (canSend) void send();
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
