'use client';

import { AlertTriangleClassicIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Alert,
  AlertDescription,
  Button,
  Input,
  Label,
  ModalV2Title,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { SimpleModal } from '@/app/components/shared/simple-modal';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { formatCount } from '@/lib/format-number';
import type { ApiKeyRecord } from '../hooks/use-api-keys';
import { disabledExplanation } from '../utils/api-key-status';
import { ApiKeyStatusTag } from './api-key-status-tag';

interface ApiKeyDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKey: ApiKeyRecord | null;
}

export function ApiKeyDetailsModal({ isOpen, onClose, apiKey }: ApiKeyDetailsModalProps) {
  if (!apiKey) return null;
  const explanation = disabledExplanation(apiKey);

  return (
    <SimpleModal
      isOpen={isOpen}
      onClose={onClose}
      className="max-w-2xl"
      header={
        <>
          <ModalV2Title>API Key Details</ModalV2Title>
          <p className="mt-1 text-ods-text-secondary text-h6">View API key information and usage statistics</p>
        </>
      }
      footer={<Button onClick={onClose}>Close</Button>}
      contentClassName="flex flex-col gap-[var(--spacing-system-l)]"
    >
      {/* Name and Status */}
      <div className="flex items-center justify-between border-b border-ods-border pb-2">
        <div>
          <div className="font-semibold text-ods-text-primary text-h3">{apiKey.name}</div>
          <div className="mt-1 text-ods-text-secondary text-h6">{apiKey.description || EMPTY_VALUE}</div>
        </div>
        <ApiKeyStatusTag apiKey={apiKey} />
      </div>

      {explanation && (
        <Alert variant="warning">
          <AlertTriangleClassicIcon className="h-5 w-5" />
          <AlertDescription>{explanation}</AlertDescription>
        </Alert>
      )}

      {/* Two Column Layout */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label variant="large">Key ID</Label>
          <Input value={apiKey.id} disabled className="bg-ods-card" />
        </div>

        <div className="space-y-2">
          <Label variant="large">Created</Label>
          <Input value={formatDateTime(apiKey.createdAt)} disabled className="bg-ods-card" />
        </div>

        <div className="space-y-2">
          <Label variant="large">Expires</Label>
          <Input value={formatDateTime(apiKey.expiresAt)} disabled className="bg-ods-card" />
        </div>

        <div className="space-y-2">
          <Label variant="large">Total Requests</Label>
          <Input value={formatCount(apiKey.totalRequests)} disabled className="bg-ods-card" />
        </div>

        <div className="space-y-2">
          <Label variant="large">Successful Requests</Label>
          <Input value={formatCount(apiKey.successfulRequests)} disabled className="bg-ods-card" />
        </div>

        <div className="space-y-2">
          <Label variant="large">Failed Requests</Label>
          <Input value={formatCount(apiKey.failedRequests)} disabled className="bg-ods-card" />
        </div>

        <div className="col-span-2 space-y-2">
          <Label variant="large">Last Used</Label>
          <Input value={formatDateTime(apiKey.lastUsed)} disabled className="bg-ods-card" />
        </div>
      </div>
    </SimpleModal>
  );
}
