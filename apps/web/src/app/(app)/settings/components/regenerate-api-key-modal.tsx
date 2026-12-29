'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { formatDate } from '@/lib/format-date';
import type { ApiKeyRecord } from '../hooks/use-api-keys';
import type { KeyAccessView } from '../utils/api-key-access';
import {
  type ApiKeyLifetime,
  DEFAULT_API_KEY_LIFETIME,
  expiryAfter,
  regenerateNeedsExpiry,
} from '../utils/api-key-expiry';
import { ApiKeyExpiryPicker } from './api-key-expiry-picker';

interface RegenerateApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKey: ApiKeyRecord | null;
  /** The backend runs roles: the new key has to expire within a year. */
  rolesOn: boolean;
  /** The key's role and customers, which the new key keeps; null while roles are not drawn. */
  access: KeyAccessView | null;
  /** `expiresAt` is the new key's expiry, given only when it cannot keep the old one. */
  onConfirm: (expiresAt?: string) => Promise<void>;
}

/** What the new key takes over from the old one. */
function keptAccess({ followsOwner, role, customers }: KeyAccessView): string {
  return followsOwner
    ? `The new key keeps following your role and customers: ${role}, ${customers}.`
    : `The new key keeps the role and customers: ${role}, ${customers}.`;
}

export function RegenerateApiKeyModal({
  isOpen,
  onClose,
  apiKey,
  rolesOn,
  access,
  onConfirm,
}: RegenerateApiKeyModalProps) {
  const [loading, setLoading] = useState(false);
  const [lifetime, setLifetime] = useState<ApiKeyLifetime>(DEFAULT_API_KEY_LIFETIME);
  // Sampled once, so a render stays pure. Read only for "more than a year ahead", where an old sample asks for an
  // expiry a little too early, never too late.
  const [now] = useState(() => Date.now());

  // Cleared on the close transition, during render rather than in an effect: an
  // effect leaves the old value on screen for a frame of the closing animation.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (!isOpen) {
      setLoading(false);
      setLifetime(DEFAULT_API_KEY_LIFETIME);
    }
  }

  const expired = apiKey?.disabledReason === 'EXPIRED';
  const needsExpiry = apiKey !== null && regenerateNeedsExpiry(apiKey, { rolesOn, now });

  const handleConfirm = async () => {
    setLoading(true);
    try {
      await onConfirm(needsExpiry ? expiryAfter(lifetime, Date.now()) : undefined);
    } finally {
      // `finally`, because a rejected `onConfirm` used to skip the reset and
      // leave the dialog stuck on "Regenerating…" with its confirm button dead —
      // recoverable only by closing the dialog (the effect above).
      setLoading(false);
    }
  };

  const name = <span className="font-semibold text-ods-warning">{apiKey?.name || 'this API Key'}</span>;

  return (
    <ConfirmDialog
      open={isOpen}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      title="Confirm Regeneration"
      description={
        expired ? (
          <>
            {name} expired on {formatDate(apiKey.expiresAt)}. Regenerating replaces it with a new key and a new secret;
            the old secret stays invalid.
          </>
        ) : (
          <>Are you sure you want to regenerate {name}? The current key will stop working immediately.</>
        )
      }
      extraContent={
        <>
          {access && <p className="text-ods-text-secondary text-h6">{keptAccess(access)}</p>}
          {needsExpiry ? (
            <ApiKeyExpiryPicker value={lifetime} onChange={setLifetime} disabled={loading} />
          ) : (
            apiKey?.expiresAt && (
              <p className="text-ods-text-secondary text-h6">
                The new key keeps the expiry date, {formatDate(apiKey.expiresAt)}. To change it, edit the key.
              </p>
            )
          )}
        </>
      }
      confirmLabel="Regenerate API Key"
      pendingLabel="Regenerating..."
      variant="warning"
      isPending={loading}
      onConfirm={handleConfirm}
    />
  );
}
