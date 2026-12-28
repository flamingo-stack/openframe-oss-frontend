import { formatDate } from '@/lib/format-date';
import { type ApiKeyDisabledReason, type ApiKeyRecord, KEY_DISABLED_BY_SYSTEM } from '../hooks/use-api-keys';

interface ApiKeyStatus {
  label: string;
  variant: 'success' | 'grey' | 'warning' | 'error';
}

type StatusFields = Pick<ApiKeyRecord, 'enabled' | 'disabledReason'>;

/** By `disabledReason`; a reason this build does not know reads as plain "DISABLED". */
const DISABLED_STATUS: Partial<Record<ApiKeyDisabledReason, ApiKeyStatus>> = {
  EXPIRED: { label: 'EXPIRED', variant: 'warning' },
  OWNER_ACCESS_REDUCED: { label: 'ACCESS REDUCED', variant: 'error' },
  OWNER_REMOVED: { label: 'OWNER REMOVED', variant: 'error' },
};

/** The system disabled the key: it is never enabled or extended again, by anyone. */
export function isDisabledBySystem(apiKey: Pick<ApiKeyRecord, 'disabledReason'>): boolean {
  return Boolean(apiKey.disabledReason);
}

/** Regenerating is refused for a key the system disabled, except an expired one, which gets a new expiry. */
export function canRegenerate(apiKey: Pick<ApiKeyRecord, 'disabledReason'>): boolean {
  return !isDisabledBySystem(apiKey) || apiKey.disabledReason === 'EXPIRED';
}

/** A key is disabled first and deleted after that: only one that no longer works, whoever or whatever stopped it. */
export function canDelete(apiKey: StatusFields): boolean {
  return !apiKey.enabled || isDisabledBySystem(apiKey);
}

/** What the key's tag says. The reason comes before `enabled`: an expired key can still read `enabled: true`. */
export function apiKeyStatus({ enabled, disabledReason }: StatusFields): ApiKeyStatus {
  if (disabledReason) return DISABLED_STATUS[disabledReason] ?? { label: 'DISABLED', variant: 'error' };
  return enabled ? { label: 'ACTIVE', variant: 'success' } : { label: 'INACTIVE', variant: 'grey' };
}

/** Why the system disabled the key and what to do about it; null for any other key. */
export function disabledExplanation({
  disabledReason,
  expiresAt,
}: Pick<ApiKeyRecord, 'disabledReason' | 'expiresAt'>): string | null {
  if (!disabledReason) return null;
  if (disabledReason === 'EXPIRED') {
    return `This key expired on ${formatDate(expiresAt)}. Regenerate it with a new expiry to get a new secret.`;
  }
  if (disabledReason === 'OWNER_ACCESS_REDUCED') {
    return `Your access was reduced, and this key allowed more than you have now. ${KEY_DISABLED_BY_SYSTEM}.`;
  }
  if (disabledReason === 'OWNER_REMOVED') return `The key's owner was removed. ${KEY_DISABLED_BY_SYSTEM}.`;
  return `${KEY_DISABLED_BY_SYSTEM}.`;
}
