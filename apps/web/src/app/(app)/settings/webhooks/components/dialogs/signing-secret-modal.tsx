'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { CheckIcon, Copy02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Label, LoadError, ModalV2Title } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { ReactNode } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { formatDateTime } from '@/lib/format-date';
import { useSigningSecret } from '../../hooks/use-signing-secret';
import type { IssuedSecret } from '../../utils/webhook-dialog';
import type { WebhookRow } from '../../utils/webhook-row';

const USE_NOTE = 'Use it to check that a request really comes from OpenFrame.';

/** The secret a new or regenerated webhook was given. */
export function IssuedSecretModal({ issued, onClose }: { issued: IssuedSecret; onClose: () => void }) {
  return (
    <SecretFrame title={issued.title} webhookName={issued.webhookName} secret={issued.secret} onClose={onClose}>
      {issued.note && <p>{issued.note}</p>}
      <p>{USE_NOTE} You can copy the secret again any time from the row menu.</p>
    </SecretFrame>
  );
}

/** Signing Secret in the row menu: the current secret, read again on every opening. */
export function SigningSecretModal({ webhook, onClose }: { webhook: WebhookRow; onClose: () => void }) {
  const { state, retry } = useSigningSecret(webhook.id);
  const { name, previousSecretExpiresAt } = webhook;

  if (state.status === 'failed') {
    return (
      <SimpleModal isOpen onClose={onClose} title="Signing Secret" className="max-w-2xl">
        <LoadError message={`Couldn't read the signing secret. ${state.message}`} onRetry={retry} />
      </SimpleModal>
    );
  }
  return (
    <SecretFrame
      title="Signing Secret"
      webhookName={name}
      secret={state.status === 'read' ? state.secret : null}
      onClose={onClose}
    >
      {previousSecretExpiresAt && (
        <p>The secret before this one keeps working until {formatDateTime(previousSecretExpiresAt)}.</p>
      )}
      <p>{USE_NOTE}</p>
    </SecretFrame>
  );
}

interface SecretFrameProps {
  title: string;
  webhookName: string;
  /** `null` while it is read. */
  secret: string | null;
  onClose: () => void;
  children: ReactNode;
}

function SecretFrame({ title, webhookName, secret, onClose, children }: SecretFrameProps) {
  const { copy, copied } = useCopyToClipboard({
    successDescription: 'Signing secret copied to clipboard',
    errorDescription: 'Unable to copy the signing secret',
  });
  return (
    <SimpleModal
      isOpen
      onClose={onClose}
      className="max-w-2xl"
      header={
        <>
          <ModalV2Title>{title}</ModalV2Title>
          <p className="mt-1 break-all text-ods-text-secondary text-h6">{webhookName}</p>
        </>
      }
      footer={
        <>
          <Button
            variant="outline"
            disabled={secret === null}
            onClick={() => {
              if (secret !== null) void copy(secret);
            }}
            leftIcon={copied ? <CheckIcon className="h-4 w-4 text-ods-success" /> : <Copy02Icon className="h-4 w-4" />}
          >
            Copy Secret
          </Button>
          <Button onClick={onClose}>Continue</Button>
        </>
      }
    >
      <div className="flex flex-col gap-[var(--spacing-system-xs)]">
        <Label variant="large">Signing Secret</Label>
        <div className="rounded-md border border-ods-border bg-ods-bg p-[var(--spacing-system-mf)]">
          {secret === null ? (
            <TextLineSkeleton type="h4" className="w-3/4" />
          ) : (
            <code className="block break-all text-ods-text-primary text-code">{secret}</code>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-[var(--spacing-system-xs)] text-ods-text-secondary text-h6">{children}</div>
    </SimpleModal>
  );
}
