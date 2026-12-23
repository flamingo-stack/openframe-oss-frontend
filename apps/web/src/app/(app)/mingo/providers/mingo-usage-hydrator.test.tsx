/**
 * The company rows of Mingo's Usage panel are the workspace's money: with Billing View (or roles off) they are read and
 * refreshed every minute; without it nothing is asked and the rows say "—" rather than a 0. The store is the real one,
 * so the test reads what the panel would.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMingoUsageStore } from '../stores/mingo-usage-store';
import { MINGO_USAGE_REFRESH_MS, MingoUsageHydrator } from './mingo-usage-hydrator';

const { billing, query, refresh } = vi.hoisted(() => ({
  billing: { value: 'allowed' as 'loading' | 'allowed' | 'denied' },
  query: {
    enabled: [] as boolean[],
    answer: { data: {}, isLoading: false } as { data: { subscription?: unknown }; isLoading: boolean },
  },
  refresh: vi.fn(() => ({ subscribe: () => undefined })),
}));

vi.mock('react-relay', () => ({ graphql: () => ({}), fetchQuery: refresh, useRelayEnvironment: () => ({}) }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ usePermissionGate: () => billing.value }));
vi.mock('@/app/hooks/use-ai-balance-low-tokens', () => ({ useAiBalanceLowTokens: () => 1_000_000 }));
vi.mock('@/lib/bonus-token-grant-fields', () => ({
  withBonusTokenGrants: (usage: object) => ({ ...usage, bonusTokenGrants: [] }),
}));
vi.mock('@/app/hooks/use-non-suspending-query', () => ({
  useNonSuspendingQuery: (_query: unknown, _variables: unknown, enabled: boolean) => {
    query.enabled.push(enabled);
    return query.answer;
  },
}));

const SUBSCRIPTION = {
  id: 'sub-1',
  status: 'ACTIVE',
  usage: {
    aiTokensFree: 1_000_000,
    aiTokensFreeUsed: 250_000,
    purchasedTokensRemaining: '4000000',
    purchasedTokensRemainingUsd: 40,
    bonusTokenGrants: [],
  },
};

let container: HTMLDivElement;
let root: Root;

const render = () => act(() => root.render(<MingoUsageHydrator onScreen />));

beforeEach(() => {
  vi.useFakeTimers();
  billing.value = 'allowed';
  query.enabled = [];
  query.answer = { data: { subscription: SUBSCRIPTION }, isLoading: false };
  refresh.mockClear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('MingoUsageHydrator', () => {
  it('reads the company figures with Billing View, and refreshes them every minute', () => {
    render();

    expect(query.enabled.at(-1)).toBe(true);
    const { company } = useMingoUsageStore.getState();
    expect(company.free).toEqual({ used: 250_000, total: 1_000_000 });
    expect(company.balance?.usd).toBe(40);

    act(() => vi.advanceTimersByTime(MINGO_USAGE_REFRESH_MS));
    expect(refresh).toHaveBeenCalledOnce();
  });

  it('asks nothing without Billing View and leaves the rows unknown, never 0, even with an older answer at hand', () => {
    billing.value = 'denied';

    render();

    expect(query.enabled.every(enabled => !enabled)).toBe(true);
    expect(useMingoUsageStore.getState().company).toEqual({ free: null, balance: null, companyLoading: false });

    act(() => vi.advanceTimersByTime(MINGO_USAGE_REFRESH_MS * 2));
    expect(refresh).not.toHaveBeenCalled();
  });

  it('draws the rows loading while Billing View is not known yet', () => {
    billing.value = 'loading';
    query.answer = { data: {}, isLoading: false };

    render();

    expect(query.enabled.every(enabled => !enabled)).toBe(true);
    expect(useMingoUsageStore.getState().company.companyLoading).toBe(true);
  });
});
