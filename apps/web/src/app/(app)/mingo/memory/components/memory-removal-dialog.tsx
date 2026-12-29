'use client';

import {
  Button,
  ModalV2,
  ModalV2Content,
  ModalV2Footer,
  ModalV2Header,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import type { MemoryEntry } from '../api/memory-api';
import { useMemoryMutations } from '../hooks/use-memory-mutations';
import { isShared, sharedAudience } from '../utils/memory-presentation';

export type ForgetChoice = 'forget' | 'delete';

export const FORGET_DESCRIPTION =
  'Mingo stops recalling it. It stays in the history as true until today, and Mingo will not learn it again from older chats. Said again in a new chat, it comes back as a new fact.';

interface MemoryRemovalDialogProps {
  entry: MemoryEntry;
  dialogId?: string;
  isOpen: boolean;
  onClose: () => void;
  title: string;
  choice: ForgetChoice;
  children: (pending: boolean) => ReactNode;
}

export function MemoryRemovalDialog({
  entry,
  dialogId,
  isOpen,
  onClose,
  title,
  choice,
  children,
}: MemoryRemovalDialogProps) {
  const { forget, remove } = useMemoryMutations(dialogId);
  const pending = forget.isPending || remove.isPending;
  const allowed = entry.allowedActions.includes(choice === 'forget' ? 'FORGET' : 'DELETE');

  const submit = () => {
    if (!allowed) return;
    const mutation = choice === 'forget' ? forget : remove;
    mutation.mutate(entry, { onSuccess: onClose });
  };

  return (
    <ModalV2 isOpen={isOpen} onClose={onClose} size="medium">
      <ModalV2Header>
        <ModalV2Title>{title}</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
        <p className="break-words text-ods-text-primary text-h4">{entry.text}</p>
        {children(pending)}
        {isShared(entry.scope) ? (
          <p className="text-ods-text-secondary text-h6">
            This changes what every technician&apos;s Mingo knows about {sharedAudience(entry.scope)}. It is written
            down with your name, and the workspace is told.
          </p>
        ) : null}
      </ModalV2Content>
      <ModalV2Footer>
        <Button type="button" variant="outline" onClick={onClose} disabled={pending} className="flex-1">
          Cancel
        </Button>
        <Button
          type="button"
          variant={choice === 'delete' ? 'destructive' : 'accent'}
          onClick={submit}
          disabled={!allowed}
          loading={pending}
          className="flex-1"
        >
          {choice === 'delete' ? 'Delete' : 'Forget'}
        </Button>
      </ModalV2Footer>
    </ModalV2>
  );
}
