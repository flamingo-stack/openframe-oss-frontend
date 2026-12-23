'use client';

import { TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import { CheckIcon, Copy02Icon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button, Label, ModalV2Title } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import type { ReactNode } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';

interface SecretFrameProps {
  title: string;
  webhookName: string;
  /** `null` while it is read. */
  secret: string | null;
  onClose: () => void;
  children: ReactNode;
}

/** The window that shows a signing secret and copies it; `children` are the notes under it. */
export function SecretFrame({ title, webhookName, secret, onClose, children }: SecretFrameProps) {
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
          <p className="mt-[var(--spacing-system-xxs)] break-all text-ods-text-secondary text-h6">{webhookName}</p>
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
