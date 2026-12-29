import { describe, expect, it } from 'vitest';
import type { ApiKeyDisabledReason } from '../hooks/use-api-keys';
import { apiKeyStatus, canDelete, canRegenerate, disabledExplanation, isDisabledBySystem } from './api-key-status';

const CREATE_ANOTHER = 'This key was disabled by the system, create a new one.';
/** A reason a newer backend may send. */
const UNKNOWN = 'SOMETHING_NEW' as ApiKeyDisabledReason;

describe('apiKeyStatus', () => {
  it('without a reason the switch decides', () => {
    expect(apiKeyStatus({ enabled: true })).toEqual({ label: 'ACTIVE', variant: 'success' });
    expect(apiKeyStatus({ enabled: false, disabledReason: null })).toEqual({ label: 'INACTIVE', variant: 'grey' });
  });

  it('a reason comes before the switch: an expired key can still read enabled', () => {
    expect(apiKeyStatus({ enabled: true, disabledReason: 'EXPIRED' }).label).toBe('EXPIRED');
    expect(apiKeyStatus({ enabled: false, disabledReason: 'OWNER_ACCESS_REDUCED' }).label).toBe('ACCESS REDUCED');
    expect(apiKeyStatus({ enabled: false, disabledReason: 'OWNER_REMOVED' }).label).toBe('OWNER REMOVED');
    expect(apiKeyStatus({ enabled: true, disabledReason: UNKNOWN }).label).toBe('DISABLED');
  });
});

describe('what may be done with the key', () => {
  it('only an expired key of those the system disabled is regenerated', () => {
    expect(
      [undefined, 'EXPIRED', 'OWNER_ACCESS_REDUCED', 'OWNER_REMOVED', UNKNOWN].map(reason => {
        const key = { disabledReason: reason as ApiKeyDisabledReason | undefined };
        return [isDisabledBySystem(key), canRegenerate(key)];
      }),
    ).toEqual([
      [false, true],
      [true, true],
      [true, false],
      [true, false],
      [true, false],
    ]);
  });

  it('only a key that no longer works is deleted: disabled by hand, or by the system whatever its switch says', () => {
    expect(canDelete({ enabled: true })).toBe(false);
    expect(canDelete({ enabled: true, disabledReason: null })).toBe(false);
    expect(canDelete({ enabled: false })).toBe(true);
    for (const disabledReason of ['EXPIRED', 'OWNER_ACCESS_REDUCED', 'OWNER_REMOVED', UNKNOWN] as const) {
      expect(canDelete({ enabled: true, disabledReason })).toBe(true);
      expect(canDelete({ enabled: false, disabledReason })).toBe(true);
    }
  });
});

describe('disabledExplanation', () => {
  it('says why, and what to do', () => {
    expect(disabledExplanation({ disabledReason: null })).toBeNull();
    expect(disabledExplanation({ disabledReason: 'EXPIRED', expiresAt: '2026-11-05T12:00:00Z' })).toMatch(
      /^This key expired on .*2?6.*\. Regenerate it with a new expiry to get a new secret\.$/,
    );
    expect(disabledExplanation({ disabledReason: 'OWNER_ACCESS_REDUCED' })).toBe(
      `Your access was reduced, and this key allowed more than you have now. ${CREATE_ANOTHER}`,
    );
    expect(disabledExplanation({ disabledReason: 'OWNER_REMOVED' })).toBe(
      `The key's owner was removed. ${CREATE_ANOTHER}`,
    );
    expect(disabledExplanation({ disabledReason: UNKNOWN })).toBe(CREATE_ANOTHER);
  });
});
