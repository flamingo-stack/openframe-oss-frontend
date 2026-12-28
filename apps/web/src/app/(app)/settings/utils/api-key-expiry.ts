import { toValidDate } from '@/lib/format-date';
import type { ApiKeyRecord } from '../hooks/use-api-keys';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The longest life the backend gives a key once roles are on (`ApiKeyService.MAX_LIFETIME`). */
const MAX_LIFETIME_MS = 366 * DAY_MS;

/**
 * The lifetimes a key is offered; the option id is the number of days. A year is 365 days on purpose: a calendar year over
 * 29 February is the backend's whole limit, which a browser clock a second ahead would already pass.
 */
export const API_KEY_LIFETIMES = [
  { id: '30', label: '30 days' },
  { id: '90', label: '90 days' },
  { id: '180', label: '180 days' },
  { id: '365', label: '1 year' },
] as const;

export type ApiKeyLifetime = (typeof API_KEY_LIFETIMES)[number]['id'];

export const DEFAULT_API_KEY_LIFETIME: ApiKeyLifetime = '365';

/** When a key made at `now` with this lifetime expires, as the backend reads it (UTC ISO-8601). */
export function expiryAfter(lifetime: ApiKeyLifetime, now: number): string {
  return new Date(now + Number(lifetime) * DAY_MS).toISOString();
}

/**
 * Whether regenerating this key has to say when the new one expires. The backend refuses to carry the old expiry over
 * for an expired key, always, and, with roles on, for one that never expires or lives longer than a year from now.
 */
export function regenerateNeedsExpiry(
  apiKey: Pick<ApiKeyRecord, 'expiresAt' | 'disabledReason'>,
  { rolesOn, now }: { rolesOn: boolean; now: number },
): boolean {
  if (apiKey.disabledReason === 'EXPIRED') return true;
  if (!rolesOn) return false;
  const expiresAt = toValidDate(apiKey.expiresAt);
  return expiresAt === null || expiresAt.getTime() > now + MAX_LIFETIME_MS;
}

/**
 * Why a new expiry typed for an existing key cannot be saved, or null when it can. An expiry cannot be taken off: the
 * backend reads a missing one as "no change", and a past one would end the key for good.
 */
export function expiryProblem(value: string, { rolesOn, now }: { rolesOn: boolean; now: number }): string | null {
  const expiresAt = toValidDate(value ? new Date(value) : null);
  if (expiresAt === null) return 'Pick a date: an expiry cannot be removed';
  if (expiresAt.getTime() <= now) return 'The expiry must be in the future';
  if (rolesOn && expiresAt.getTime() > now + MAX_LIFETIME_MS) return 'An API key lives at most a year';
  return null;
}
