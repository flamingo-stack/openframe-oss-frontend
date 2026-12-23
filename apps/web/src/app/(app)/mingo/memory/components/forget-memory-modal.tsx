'use client';

import {
  Button,
  ModalV2,
  ModalV2Content,
  ModalV2Footer,
  ModalV2Header,
  ModalV2Title,
  RadioGroupBlock,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import type { MemoryEntry } from '../api/memory-api';
import { useMemoryMutations } from '../hooks/use-memory-mutations';
import { isShared, sharedAudience } from '../utils/memory-presentation';

type ForgetChoice = 'forget' | 'delete';

const FORGET_DESCRIPTION =
  'Mingo stops recalling it. It stays in the history as true until today, and Mingo will not learn it again from older chats. Said again in a new chat, it comes back as a new fact.';

const OPTIONS = [
  {
    value: 'forget',
    label: 'Forget',
    description: FORGET_DESCRIPTION,
  },
  {
    value: 'delete',
    label: 'Delete',
    description:
      'Removes the fact and its source quotes for good. Nothing stops Mingo writing it again as a note if a later chat brings it up.',
  },
];

interface ForgetMemoryModalProps {
  entry: MemoryEntry;
  /** The row's action that opened the dialog: Forget, or Delete. */
  initial: ForgetChoice;
  forgetOnly?: boolean;
  dialogId?: string;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Forget or Delete, in one dialog because the difference is the point (brief 5.3): Forget is "no longer true", Delete
 * is for what was wrong or should never have been kept. A shared fact says whose Mingo the write changes.
 */
export function ForgetMemoryModal({
  entry,
  initial,
  forgetOnly = false,
  dialogId,
  isOpen,
  onClose,
}: ForgetMemoryModalProps) {
  const { forget, remove } = useMemoryMutations(dialogId);
  const canForget = entry.allowedActions.includes('FORGET');
  const canDelete = entry.allowedActions.includes('DELETE');
  const [selected, setSelected] = useState<ForgetChoice>(initial === 'forget' && !canForget ? 'delete' : initial);
  const choice = forgetOnly ? 'forget' : selected;
  const pending = forget.isPending || remove.isPending;
  const allowed = choice === 'forget' ? canForget : canDelete;

  const options = OPTIONS.map(option => ({
    ...option,
    disabled: option.value === 'forget' ? !canForget : !canDelete,
  }));

  const submit = () => {
    if (!allowed) return;
    const mutation = choice === 'forget' ? forget : remove;
    mutation.mutate(entry, { onSuccess: onClose });
  };

  return (
    <ModalV2 isOpen={isOpen} onClose={onClose} size="medium">
      <ModalV2Header>
        <ModalV2Title>{forgetOnly ? 'Forget rule' : 'Forget or delete'}</ModalV2Title>
      </ModalV2Header>
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-m)]">
        <p className="break-words text-ods-text-primary text-h4">{entry.text}</p>
        {forgetOnly ? (
          <p className="text-ods-text-secondary text-h6">{FORGET_DESCRIPTION}</p>
        ) : (
          <RadioGroupBlock
            name="forget-or-delete"
            value={choice}
            onValueChange={value => setSelected(value === 'delete' ? 'delete' : 'forget')}
            options={options}
            variant="grouped"
            disabled={pending}
            aria-label="Forget or delete"
          />
        )}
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
