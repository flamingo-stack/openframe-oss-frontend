'use client';

import {
  AlertTriangleClassicIcon,
  CheckIcon,
  Copy02Icon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Alert,
  AlertDescription,
  Button,
  Label,
  ModalV2,
  ModalV2Content,
  ModalV2Footer,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCopyToClipboard } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useState } from 'react';
import { formatDate } from '@/lib/format-date';
import type { ApiKeyRecord, CreatedApiKey } from '../hooks/use-api-keys';
import type { KeyAccessView } from '../utils/api-key-access';
import { ApiKeyAccessSummary } from './api-key-access-summary';

/**
 * Escape and a click outside do nothing here, and there is no X: the secret cannot be shown again, so only "I have
 * saved it" closes the dialog. That is why it is not a `SimpleModal`, whose header always draws the X.
 */
const keepOpen = () => {};

interface ApiKeyCreatedModalProps {
  isOpen: boolean;
  created: CreatedApiKey | null;
  /** A key's role and customers in words; null while roles are not drawn. */
  accessOf: ((apiKey: ApiKeyRecord) => KeyAccessView) | null;
  onClose: () => void;
}

/** The key's secret, shown once: after creating a key and after regenerating one. */
export function ApiKeyCreatedModal({ isOpen, created, accessOf, onClose }: ApiKeyCreatedModalProps) {
  const { copy, copied } = useCopyToClipboard({
    successDescription: 'API key copied to clipboard',
    errorDescription: 'Unable to copy API key',
  });
  const [shown, setShown] = useState<CreatedApiKey | null>(null);

  // Held locally so the key stays on screen through the closing animation, after
  // the parent has already dropped it. Reconciled during render rather than in an
  // effect, which would blank the panel for a frame each time either input moved.
  const [lastInputs, setLastInputs] = useState({ isOpen, created });
  if (isOpen !== lastInputs.isOpen || created !== lastInputs.created) {
    setLastInputs({ isOpen, created });
    if (!isOpen) {
      setShown(null);
    } else if (created) {
      setShown(created);
    }
  }

  if (!shown) return null;
  const { apiKey, fullKey } = shown;

  return (
    <ModalV2 isOpen={isOpen} onClose={keepOpen} className="max-w-2xl">
      <div>
        <ModalV2Title>{accessOf ? 'Copy your key now' : 'API Key Created'}</ModalV2Title>
        <p className="mt-1 text-ods-text-secondary text-h6">
          {accessOf ? 'It is shown once.' : 'Save your API key securely.'} After you close this, only the key ID stays
          visible.
        </p>
      </div>

      {/* The part that scrolls: on a short screen the button stays in view, the only way out. */}
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-l)]">
        {!accessOf && (
          <Alert className="border-ods-warning bg-ods-warning text-ods-text-on-accent">
            <AlertTriangleClassicIcon className="h-5 w-5" />
            <AlertDescription>
              This is the only time you'll see the complete API key. Please copy it and store it securely.
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label variant="large">Your API Key</Label>
          <div className="rounded-lg border border-ods-border bg-ods-bg p-4">
            <code className="block break-all text-ods-text-primary text-code">{fullKey}</code>
          </div>
        </div>

        {accessOf && (
          <ApiKeyAccessSummary
            access={accessOf(apiKey)}
            before={[{ label: 'Name', value: apiKey.name }]}
            after={[{ label: 'Expires', value: formatDate(apiKey.expiresAt) }]}
          />
        )}
      </ModalV2Content>

      <ModalV2Footer>
        <Button
          variant="outline"
          onClick={() => copy(fullKey)}
          leftIcon={copied ? <CheckIcon className="h-4 w-4 text-ods-success" /> : <Copy02Icon className="h-4 w-4" />}
        >
          Copy API Key
        </Button>
        <Button onClick={onClose}>I have saved it</Button>
      </ModalV2Footer>
    </ModalV2>
  );
}
