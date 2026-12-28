'use client';

import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { getErrorMessage } from '@/lib/handle-api-error';
import { pluralize } from '@/lib/pluralize';
import type { ApiKeyRecord } from '../hooks/use-api-keys';

interface DeleteApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKey: ApiKeyRecord | null;
  remove: (id: string) => Promise<void>;
  /** Reads the list again and answers with it. */
  readKeys: () => Promise<ApiKeyRecord[]>;
}

/** Confirms deleting a key that no longer works. The key leaves the list with the answer. */
export function DeleteApiKeyModal({ isOpen, onClose, apiKey, remove, readKeys }: DeleteApiKeyModalProps) {
  const { toast } = useToast();
  const [isPending, setIsPending] = useState(false);

  if (!apiKey) return null;
  const { id, name, totalRequests } = apiKey;

  /** The list, read again, has the key no more. A list that cannot be read says nothing about it. */
  const isGone = async () => {
    const keys = await readKeys().catch(() => null);
    return keys !== null && !keys.some(key => key.id === id);
  };

  const deleteKey = async () => {
    try {
      await remove(id);
    } catch (err) {
      // The backend refuses a key deleted elsewhere as one that is not the person's ("Access denied"), and an answer
      // lost on the way leaves the key deleted too: the list says which it is.
      if (!(await isGone())) {
        toast({ title: 'Error', description: getErrorMessage(err), variant: 'destructive' });
        return;
      }
      toast({ title: 'API Key Already Deleted', description: `${name} is no longer in your keys.`, variant: 'info' });
      onClose();
      return;
    }
    toast({ title: 'API Key Deleted', description: `${name} was deleted.`, variant: 'success' });
    onClose();
    readKeys().catch(() => {});
  };

  const usage =
    totalRequests > 0 ? `${pluralize(totalRequests, 'request')} used this key.` : 'No request used this key.';

  return (
    <ConfirmDialog
      open={isOpen}
      // Held open while the request runs: its answer closes this dialog, not one opened for another key meanwhile.
      onOpenChange={open => {
        if (!open && !isPending) onClose();
      }}
      title={`Delete "${name}"?`}
      description={`${usage} The key and its statistics cannot be restored.`}
      confirmLabel="Delete key"
      variant="destructive"
      isPending={isPending}
      onConfirm={async () => {
        setIsPending(true);
        await deleteKey();
        setIsPending(false);
      }}
    />
  );
}
