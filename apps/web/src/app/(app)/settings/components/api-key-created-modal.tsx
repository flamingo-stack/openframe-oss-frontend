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

/**
 * Escape and a click outside do nothing here, and there is no X: the secret cannot be shown again, so only "I have
 * saved it" closes the dialog. That is why it is not a `SimpleModal`, whose header always draws the X.
 */
const keepOpen = () => {};

interface ApiKeyCreatedModalProps {
  isOpen: boolean;
  fullKey: string | null;
  onClose: () => void;
}

/** The key's secret, shown once: after creating a key and after regenerating one. */
export function ApiKeyCreatedModal({ isOpen, fullKey, onClose }: ApiKeyCreatedModalProps) {
  const { copy, copied } = useCopyToClipboard({
    successDescription: 'API key copied to clipboard',
    errorDescription: 'Unable to copy API key',
  });
  const [localKey, setLocalKey] = useState('');

  // Held locally so the key stays on screen through the closing animation, after
  // the parent has already dropped it. Reconciled during render rather than in an
  // effect, which would blank the panel for a frame each time either input moved.
  const [lastInputs, setLastInputs] = useState({ isOpen, fullKey });
  if (isOpen !== lastInputs.isOpen || fullKey !== lastInputs.fullKey) {
    setLastInputs({ isOpen, fullKey });
    if (!isOpen) {
      setLocalKey('');
    } else if (fullKey) {
      setLocalKey(fullKey);
    }
  }

  if (!localKey) return null;

  return (
    <ModalV2 isOpen={isOpen} onClose={keepOpen} className="max-w-2xl">
      <div>
        <ModalV2Title>API Key Created</ModalV2Title>
        <p className="mt-1 text-ods-text-secondary text-h6">
          Save your API key securely. After you close this, only the key ID stays visible.
        </p>
      </div>

      {/* The part that scrolls: on a short screen the button stays in view, the only way out. */}
      <ModalV2Content className="flex flex-col gap-[var(--spacing-system-l)]">
        <Alert className="border-ods-warning bg-ods-warning text-ods-text-on-accent">
          <AlertTriangleClassicIcon className="h-5 w-5" />
          <AlertDescription>
            This is the only time you'll see the complete API key. Please copy it and store it securely.
          </AlertDescription>
        </Alert>

        <div className="space-y-2">
          <Label variant="large">Your API Key</Label>
          <div className="rounded-lg border border-ods-border bg-ods-bg p-4">
            <code className="block break-all text-ods-text-primary text-code">{localKey}</code>
          </div>
        </div>
      </ModalV2Content>

      <ModalV2Footer>
        <Button
          variant="outline"
          onClick={() => copy(localKey)}
          leftIcon={copied ? <CheckIcon className="h-4 w-4 text-ods-success" /> : <Copy02Icon className="h-4 w-4" />}
        >
          Copy API Key
        </Button>
        <Button onClick={onClose}>I have saved it</Button>
      </ModalV2Footer>
    </ModalV2>
  );
}
