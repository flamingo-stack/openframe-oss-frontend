'use client';

import { Button, Input, Label, ModalV2Title, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import type React from 'react';
import { useId, useState } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { toDateTimeLocalValue } from '@/lib/format-date';
import type { ApiKeyChange, ApiKeyRecord } from '../hooks/use-api-keys';
import type { KeyAccessView } from '../utils/api-key-access';
import { expiryProblem } from '../utils/api-key-expiry';
import { isDisabledBySystem } from '../utils/api-key-status';
import { ApiKeyAccessSummary } from './api-key-access-summary';
import { ApiKeyExpiryDateField } from './api-key-expiry-date-field';

interface EditApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The backend runs roles: no key lives over a year. */
  rolesOn: boolean;
  apiKey: ApiKeyRecord | null;
  /** The key's role and customers, which never change; null while roles are not drawn. */
  access: KeyAccessView | null;
  update: (id: string, data: ApiKeyChange) => Promise<ApiKeyRecord>;
}

export function EditApiKeyModal({ isOpen, onClose, rolesOn, apiKey, access, update }: EditApiKeyModalProps) {
  const id = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  // The expiry the edit opened with: the field has no seconds, so only a value the person changed is sent.
  const [openedExpiresAt, setOpenedExpiresAt] = useState('');
  const [expiryError, setExpiryError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  // Seeded on the open transition, during render rather than in an effect:
  // an effect paints the previous values once before correcting them.
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen && apiKey) {
      setName(apiKey.name);
      setDescription(apiKey.description || '');
      const current = toDateTimeLocalValue(apiKey.expiresAt);
      setExpiresAt(current);
      setOpenedExpiresAt(current);
      setExpiryError(null);
      setIsSubmitting(false);
    }
  }

  if (!apiKey) return null;

  const canSubmit = name.trim().length > 0;
  // The system disabled the key: its name and description still change, its expiry does not.
  const expiryLocked = isDisabledBySystem(apiKey);

  const handleSubmit = async () => {
    const expiryChanged = !expiryLocked && expiresAt !== openedExpiresAt;
    if (expiryChanged) {
      const problem = expiryProblem(expiresAt, { rolesOn, now: Date.now() });
      setExpiryError(problem);
      if (problem) return;
    }
    setIsSubmitting(true);
    try {
      const updated = await update(apiKey.id, {
        name: name.trim(),
        description: description.trim(),
        expiresAt: expiryChanged && expiresAt ? new Date(expiresAt).toISOString() : undefined,
      });
      toast({ title: 'API Key updated', description: updated.name, variant: 'success' });
      onClose();
    } catch (e) {
      toast({
        title: 'Update failed',
        description: e instanceof Error ? e.message : 'Unable to update API key',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-2xl"
      header={
        <>
          <ModalV2Title>Edit API Key</ModalV2Title>
          <p className="mt-1 text-ods-text-secondary text-h6">Update API key details</p>
        </>
      }
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit || isSubmitting}>
            {isSubmitting ? 'Saving...' : 'Save Changes'}
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        <Label variant="large" htmlFor={`${id}-name`}>
          API Key Name *
        </Label>
        <Input
          id={`${id}-name`}
          placeholder="Enter Name Here"
          value={name}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
          className="bg-ods-card"
        />
      </div>

      <div className="space-y-2">
        <Label variant="large" htmlFor={`${id}-description`}>
          Description
        </Label>
        <Textarea
          id={`${id}-description`}
          placeholder="Enter Description Here"
          value={description}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDescription(e.target.value)}
          rows={4}
          className="bg-ods-card"
        />
      </div>

      {!expiryLocked && (
        <ApiKeyExpiryDateField
          value={expiresAt}
          onChange={value => {
            setExpiresAt(value);
            setExpiryError(null);
          }}
          optional={!openedExpiresAt}
          error={expiryError}
        />
      )}

      {access && (
        <div className="flex flex-col gap-[var(--spacing-system-xs)]">
          <ApiKeyAccessSummary access={access} />
          <p className="text-ods-text-secondary text-h6">To change them, create a new key.</p>
        </div>
      )}
    </SimpleModal>
  );
}
