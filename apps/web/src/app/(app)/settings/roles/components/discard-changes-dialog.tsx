'use client';

import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';

interface DiscardChangesDialogProps {
  isOpen: boolean;
  roleName: string;
  /** The changes, in words. */
  changes: readonly string[];
  onCancel: () => void;
  onDiscard: () => void;
}

/** Asked before something on the page that would drop the unsaved changes of a role. */
export function DiscardChangesDialog({ isOpen, roleName, changes, onCancel, onDiscard }: DiscardChangesDialogProps) {
  return (
    <ConfirmDialog
      open={isOpen}
      onOpenChange={open => {
        if (!open) onCancel();
      }}
      title={`Discard changes to ${roleName}?`}
      description="Nothing has been saved yet."
      extraContent={
        <ul className="flex max-h-48 flex-col gap-[var(--spacing-system-xxs)] overflow-y-auto text-ods-text-secondary text-h6">
          {changes.map(words => (
            <li key={words} className="break-words">
              {words}
            </li>
          ))}
        </ul>
      }
      confirmLabel="Discard"
      onConfirm={onDiscard}
    />
  );
}
