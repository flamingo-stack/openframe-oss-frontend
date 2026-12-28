'use client';
import { RadioGroupBlock } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import type { MemoryEntry } from '../api/memory-api';
import { FORGET_DESCRIPTION, type ForgetChoice, MemoryRemovalDialog } from './memory-removal-dialog';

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
  dialogId?: string;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Forget or Delete, in one dialog because the difference is the point (brief 5.3): Forget is "no longer true", Delete
 * is for what was wrong or should never have been kept. A shared fact says whose Mingo the write changes.
 */
export function ForgetMemoryModal({ entry, initial, dialogId, isOpen, onClose }: ForgetMemoryModalProps) {
  const canForget = entry.allowedActions.includes('FORGET');
  const canDelete = entry.allowedActions.includes('DELETE');
  const [choice, setSelected] = useState<ForgetChoice>(initial === 'forget' && !canForget ? 'delete' : initial);
  const options = OPTIONS.map(option => ({
    ...option,
    disabled: option.value === 'forget' ? !canForget : !canDelete,
  }));

  return (
    <MemoryRemovalDialog
      title="Forget or delete"
      entry={entry}
      choice={choice}
      isOpen={isOpen}
      onClose={onClose}
      dialogId={dialogId}
    >
      {pending => (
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
    </MemoryRemovalDialog>
  );
}
