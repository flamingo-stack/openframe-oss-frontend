'use client';

import { Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ApiKeyRecord } from '../hooks/use-api-keys';
import { apiKeyStatus } from '../utils/api-key-status';

/**
 * The key's status tag, in the list and in its details; the tag's own skeleton on a loading row (a placeholder is
 * neither active nor inactive).
 */
export function ApiKeyStatusTag({ apiKey }: { apiKey: Pick<ApiKeyRecord, 'enabled' | 'disabledReason'> }) {
  const loading = useLoadingScope();
  const { label, variant } = apiKeyStatus(apiKey);
  return <Tag className="self-start" label={label} variant={variant} loading={loading} />;
}
