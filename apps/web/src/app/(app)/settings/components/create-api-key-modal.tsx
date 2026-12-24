'use client';

import { Button, Input, Label, ModalV2Title, Textarea } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import type React from 'react';
import { useId, useMemo, useState } from 'react';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { toDateTimeLocalValue } from '@/lib/format-date';
import type { ApiKeyChange, ApiKeyRecord } from '../hooks/use-api-keys';
import { type ApiKeyLifetime, DEFAULT_API_KEY_LIFETIME, expiryAfter, expiryProblem } from '../utils/api-key-expiry';
import { ApiKeyExpiryPicker } from './api-key-expiry-picker';

interface CreateApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The backend runs roles: a new key has to say when it expires, and no key lives over a year. */
  rolesOn: boolean;
  onCreated?: (params: { apiKeyId: string; fullKey: string }) => Promise<void> | void;
  create?: (data: {
    name: string;
    description?: string;
    expiresAt?: string | null;
  }) => Promise<{ apiKey: ApiKeyRecord; fullKey: string }>;
  // Edit mode
  mode?: 'create' | 'edit';
  initial?: {
    id: string;
    name: string;
    description?: string | null;
    expiresAt?: string | null;
    /** The system disabled the key: its name and description still change, its expiry does not. */
    expiryLocked?: boolean;
  };
  onUpdated?: (updated: { id: string }) => Promise<void> | void;
  update?: (id: string, data: ApiKeyChange) => Promise<ApiKeyRecord>;
}

interface ExpiryDateFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** An expiry a key already has can be moved, never taken off. */
  optional: boolean;
  error: string | null;
}

/** Any moment, or none: an existing key's expiry, and a new key's while roles are off. */
function ExpiryDateField({ value, onChange, optional, error }: ExpiryDateFieldProps) {
  const id = useId();
  return (
    // An error is drawn below the field, outside its box: the scrolling body would cut it off without this room.
    <div className={cn('space-y-2', !optional && 'pb-[var(--spacing-system-lf)]')}>
      <Label variant="large" htmlFor={id}>
        {optional ? 'Expiration Date (Optional)' : 'Expiration Date'}
      </Label>
      <Input
        id={id}
        type="datetime-local"
        placeholder="Select Expiration Date"
        value={value}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
        error={error ?? undefined}
        className="bg-ods-card"
      />
    </div>
  );
}

function FormHeading({ isEdit }: { isEdit: boolean }) {
  return (
    <>
      <ModalV2Title>{isEdit ? 'Edit API Key' : 'Create API Key'}</ModalV2Title>
      <p className="mt-1 text-ods-text-secondary text-h6">
        {isEdit ? 'Update API key details' : 'Create a new API key for authentication'}
      </p>
    </>
  );
}

export function CreateApiKeyModal({
  isOpen,
  onClose,
  rolesOn,
  onCreated,
  create,
  mode = 'create',
  initial,
  onUpdated,
  update,
}: CreateApiKeyModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [expiresAt, setExpiresAt] = useState<string>('');
  // The expiry the edit opened with: the field has no seconds, so only a value the person changed is sent.
  const [openedExpiresAt, setOpenedExpiresAt] = useState('');
  const [expiryError, setExpiryError] = useState<string | null>(null);
  const [lifetime, setLifetime] = useState<ApiKeyLifetime>(DEFAULT_API_KEY_LIFETIME);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  // Seeded/cleared on the open transition, during render rather than in an effect:
  // an effect paints the previous values once before correcting them.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (!isOpen) {
      setName('');
      setDescription('');
      setExpiresAt('');
      setOpenedExpiresAt('');
      setExpiryError(null);
      setLifetime(DEFAULT_API_KEY_LIFETIME);
      setIsSubmitting(false);
    } else if (initial && mode === 'edit') {
      setName(initial.name || '');
      setDescription(initial.description || '');
      const current = toDateTimeLocalValue(initial.expiresAt);
      setExpiresAt(current);
      setOpenedExpiresAt(current);
    }
  }

  const canSubmit = useMemo(() => name.trim().length > 0, [name]);

  const isEdit = mode === 'edit';
  const picksLifetime = !isEdit && rolesOn;
  const expiryLocked = isEdit && initial?.expiryLocked === true;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    const expiryChanged = !expiryLocked && expiresAt !== openedExpiresAt;
    if (isEdit && expiryChanged) {
      const problem = expiryProblem(expiresAt, { rolesOn, now: Date.now() });
      setExpiryError(problem);
      if (problem) return;
    }
    setIsSubmitting(true);
    try {
      const details = { name: name.trim(), description: description.trim() || undefined };
      const typedExpiry = expiresAt ? new Date(expiresAt).toISOString() : null;
      if (isEdit && initial && update) {
        const updated = await update(initial.id, {
          ...details,
          expiresAt: expiryChanged ? (typedExpiry ?? undefined) : undefined,
        });
        toast({
          title: 'API Key updated',
          description: updated.name,
          variant: 'success',
        });
        await onUpdated?.({ id: updated.id });
        onClose();
      } else if (create && onCreated) {
        const result = await create({
          ...details,
          expiresAt: picksLifetime ? expiryAfter(lifetime, Date.now()) : typedExpiry,
        });
        toast({
          title: 'API Key created',
          description: result.apiKey.name,
          variant: 'success',
        });
        await onCreated({
          apiKeyId: result.apiKey.id,
          fullKey: result.fullKey,
        });
        onClose();
      }
    } catch (e) {
      toast({
        title: isEdit ? 'Update failed' : 'Create failed',
        description: e instanceof Error ? e.message : `Unable to ${isEdit ? 'update' : 'create'} API key`,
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
      header={<FormHeading isEdit={isEdit} />}
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit || isSubmitting}>
            {isSubmitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create API Key'}
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        <Label variant="large">API Key Name *</Label>
        <Input
          placeholder="Enter Name Here"
          value={name}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
          className="bg-ods-card"
        />
      </div>

      <div className="space-y-2">
        <Label variant="large">Description</Label>
        <Textarea
          placeholder="Enter Description Here"
          value={description}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDescription(e.target.value)}
          rows={4}
          className="bg-ods-card"
        />
      </div>

      {picksLifetime && <ApiKeyExpiryPicker value={lifetime} onChange={setLifetime} disabled={isSubmitting} />}

      {!picksLifetime && !expiryLocked && (
        <ExpiryDateField
          value={expiresAt}
          onChange={value => {
            setExpiresAt(value);
            setExpiryError(null);
          }}
          optional={!openedExpiresAt}
          error={expiryError}
        />
      )}
    </SimpleModal>
  );
}
