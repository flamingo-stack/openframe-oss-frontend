/**
 * The billing page's list of token balances: the gifts, then the purchased packs Payment Terms 5.4 promises the
 * customer can read. The date printed is the API's `validUntil`, never one worked out from `expiresAt`, which is a day
 * later (CU-17tkuw61pae). A gift says by when it has to be spent (CU-17tkuw6c0ug).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { tokenBalances_subscription$key } from '@/__generated__/tokenBalances_subscription.graphql';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { TokenBalances } from './token-balances';

// The `graphql` tag needs the Relay transform, which vitest has no equivalent of;
// a fragment read hands back the record it was given.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, ref: unknown) => ref,
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
}));

const OLDER = {
  purchasedAt: '2026-10-28T14:35:00Z',
  tokensPurchased: 5_000_000,
  tokensRemaining: 1_200_000,
  validUntil: '2027-10-28',
  // Selected by nothing: a printed date taken from here would be a day late.
  expiresAt: '2027-10-29T00:00:00Z',
};
const NEWER = {
  purchasedAt: '2026-10-30T09:00:00Z',
  tokensPurchased: 1_000_000,
  tokensRemaining: 1_000_000,
  validUntil: '2027-10-30',
  expiresAt: '2027-10-31T00:00:00Z',
};

const GIFT = {
  grantedAt: '2026-12-03T09:37:37Z',
  tokensGranted: 5_000_000,
  tokensRemaining: 4_700_000,
  burnsAtPeriodEnd: false,
  validUntil: '2026-12-10',
  expiresAt: '2026-12-11T00:00:00Z',
};

const subscription = (purchasedTokenPacks: unknown[], bonusTokenGrants: unknown[] = []) =>
  ({ usage: { purchasedTokenPacks, bonusTokenGrants } }) as unknown as tokenBalances_subscription$key;

let container: HTMLDivElement;
let root: Root;

function render(ref: tokenBalances_subscription$key) {
  act(() => {
    root.render(<TokenBalances subscription={ref} />);
  });
  return [...container.querySelectorAll('li')].map(row => row.textContent ?? '');
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('TokenBalances', () => {
  it("states each pack's tokens, its Purchased label and date, and the API's last valid day", () => {
    const [row] = render(subscription([OLDER]));

    expect(row).toContain('1.2M / 5M');
    expect(row).toContain(`Purchased${formatDate('2026-10-28')}`);
    expect(row).toContain(`Valid until ${formatDate('2027-10-28')}`);
  });

  it('lists gifts before packs, each with its Gift label, what is left of it and by when to spend it', () => {
    const [gift, pack] = render(subscription([OLDER], [GIFT]));

    expect(gift).toContain('4.7M / 5M');
    expect(gift).toContain(`Gift${formatDate('2026-12-03')}`);
    expect(gift).toContain(`Spend by ${formatDate('2026-12-10')}`);
    expect(pack).toContain('Purchased');
  });

  it("says a gift without a date burns with the period, or never, as the API's flag says", () => {
    const [atPeriodEnd, never] = render(
      subscription(
        [],
        [
          { ...GIFT, validUntil: null, expiresAt: null, burnsAtPeriodEnd: true },
          { ...GIFT, grantedAt: '2026-12-04T00:00:00Z', validUntil: null, expiresAt: null },
        ],
      ),
    );

    expect(atPeriodEnd).toContain('Spend by end of billing period');
    expect(never).toContain('Never expires');
  });

  it('keeps the order the API sent, the order tokens are spent in', () => {
    const rows = render(subscription([OLDER, NEWER]));

    expect(rows.map(row => /Valid until (\S+?)Purchased/.exec(row)?.[1])).toEqual([
      formatDate('2027-10-28'),
      formatDate('2027-10-30'),
    ]);
  });

  it('prints no date for a pack that never expires', () => {
    const [row] = render(subscription([{ ...OLDER, validUntil: null, expiresAt: null }]));

    expect(row).not.toContain('Valid until');
    expect(row).toContain(EMPTY_VALUE);
  });

  it('draws nothing when there are no packs and no gifts', () => {
    render(subscription([]));

    expect(container.innerHTML).toBe('');
  });
});
