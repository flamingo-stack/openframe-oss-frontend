import { CURSOR_PAGER_KEYS } from '@flamingo-stack/openframe-frontend-core/hooks';
import { describe, expect, it } from 'vitest';
import { prefixedTabUrlKeys } from './tab-url-keys';

describe('prefixedTabUrlKeys', () => {
  it("puts the tab's filters and its pager under the tab's prefix", () => {
    const keys = prefixedTabUrlKeys('access', { customer: { type: 'string', default: '' } });
    expect(keys).toContain('accessCustomer');
    expect(keys).toHaveLength(1 + CURSOR_PAGER_KEYS.length);
    expect(keys.every(key => key.startsWith('access'))).toBe(true);
  });
});
