/**
 * The notices are read again when the user comes back to the tab (CU-17tkuw6f2cg): an invoice paid on Stripe's page
 * clears its bar without a reload. Not a poll: nothing while the tab stays in front, hidden, or the session paused.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBillingNotices } from './use-billing-notices';

const relay = vi.hoisted(() => ({ fetchQuery: vi.fn(), useLazyLoadQuery: vi.fn() }));
// The `graphql` tag needs the Relay transform, which vitest has no equivalent of.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  readInlineData: () => ({}),
  useLazyLoadQuery: relay.useLazyLoadQuery,
  useRelayEnvironment: () => ({}),
  fetchQuery: relay.fetchQuery,
}));

const session = vi.hoisted(() => ({ healthy: true }));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => session.healthy }));

const billing = vi.hoisted(() => ({ access: 'allowed' as 'loading' | 'allowed' | 'denied' }));
vi.mock('@/app/hooks/use-billing-access-gate', () => ({ useBillingAccessGate: () => billing.access }));

function Reader() {
  useBillingNotices();
  return null;
}

function Probe({ onRender }: { onRender: (notices: unknown) => void }) {
  onRender(useBillingNotices());
  return null;
}

let root: Root;
let visibility: DocumentVisibilityState;

function comeBack(state: DocumentVisibilityState = 'visible') {
  visibility = state;
  act(() => document.dispatchEvent(new Event('visibilitychange')));
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  session.healthy = true;
  billing.access = 'allowed';
  relay.fetchQuery.mockReset().mockReturnValue({ subscribe: vi.fn() });
  relay.useLazyLoadQuery.mockReset().mockReturnValue({ billingNotices: [] });
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Reader />));
});

afterEach(() => {
  act(() => root.unmount());
  vi.restoreAllMocks();
});

describe('useBillingNotices, back in the tab', () => {
  it('asks once on mount, and not again while the tab stays in front', () => {
    expect(relay.fetchQuery).toHaveBeenCalledOnce();
    expect(relay.fetchQuery.mock.calls[0]?.[2]).toEqual({ withNotices: true });
  });

  it('reads the notices from the network when the tab comes back', () => {
    relay.fetchQuery.mockClear();
    comeBack();
    expect(relay.fetchQuery).toHaveBeenCalledOnce();
    expect(relay.fetchQuery.mock.calls[0]?.[3]).toMatchObject({ fetchPolicy: 'network-only' });
  });

  it('asks nothing for a hidden tab or a paused session', () => {
    relay.fetchQuery.mockClear();
    comeBack('hidden');
    session.healthy = false;
    comeBack();
    expect(relay.fetchQuery).not.toHaveBeenCalled();
  });
});

/**
 * A refused or failed read must never reach the page's boundary (CU-17tkuw6b73x): access taken away while the page is
 * open is refused (`FORBIDDEN`, the non-null field leaves the answer `null`) before `/me` says so. The readers never
 * fetch themselves, and a failed `fetchQuery` is dropped.
 */
describe('useBillingNotices, when the read fails', () => {
  it('reads the store only, never the network itself', () => {
    expect(relay.useLazyLoadQuery.mock.lastCall?.[2]).toMatchObject({ fetchPolicy: 'store-only' });
  });

  it('drops a refused read', () => {
    const [observer] = relay.fetchQuery.mock.results[0]?.value.subscribe.mock.calls[0] ?? [];
    expect(observer?.error).toBeTypeOf('function');
    expect(() => observer.error(new Error('FORBIDDEN'))).not.toThrow();
  });

  it('reads no notices while the store has none', () => {
    relay.useLazyLoadQuery.mockReturnValue({});
    const onRender = vi.fn();
    act(() => root.render(<Probe onRender={onRender} />));
    expect(onRender).toHaveBeenLastCalledWith([]);
  });
});

/**
 * Billing for roles without Billing View (CU-17tkuw6b73x): the backend refuses the notices (`FORBIDDEN`), and a refused
 * query throws into the page's boundary (/setup, the lock screens). So nothing is asked of them: no notices, no error.
 */
describe('useBillingNotices, without access to billing', () => {
  function renderWithout(access: 'loading' | 'denied') {
    billing.access = access;
    relay.useLazyLoadQuery.mockReset().mockReturnValue({});
    act(() => root.render(<Reader key={access} />));
  }

  it('asks the store only, with the field left out, and reads no notices', () => {
    renderWithout('denied');
    const [, variables, options] = relay.useLazyLoadQuery.mock.lastCall ?? [];
    expect(variables).toEqual({ withNotices: false });
    expect(options).toMatchObject({ fetchPolicy: 'store-only' });
  });

  it('asks nothing while access is unanswered, nor when the tab comes back', () => {
    renderWithout('loading');
    expect(relay.useLazyLoadQuery.mock.lastCall?.[1]).toEqual({ withNotices: false });
    relay.fetchQuery.mockClear();
    comeBack();
    expect(relay.fetchQuery).not.toHaveBeenCalled();
  });

  it('asks nothing on mount without access', () => {
    relay.fetchQuery.mockClear();
    renderWithout('denied');
    expect(relay.fetchQuery).not.toHaveBeenCalled();
  });

  it('asks the network once access is answered', () => {
    renderWithout('loading');
    relay.fetchQuery.mockClear();
    billing.access = 'allowed';
    relay.useLazyLoadQuery.mockReturnValue({ billingNotices: [] });
    act(() => root.render(<Reader key="loading" />));
    expect(relay.useLazyLoadQuery.mock.lastCall?.[1]).toEqual({ withNotices: true });
    expect(relay.fetchQuery).toHaveBeenCalledOnce();
  });
});
