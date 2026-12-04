'use no memo';

/**
 * The way back from the provider (contract part A, "Async results: polling"):
 * - `emailSignIn` is read once and leaves the address; a refusal is said at once
 * - PENDING (or an attempt found being checked) is read again every 3 s until its outcome is set, for at most 2 minutes
 * - the outcome is said once; a paused session is not asked
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
const relay = vi.hoisted(() => ({ fetchQuery: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ allowed: true }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => '/settings/email-to-ticket/details',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('react-relay', () => ({
  fetchQuery: relay.fetchQuery,
  useRelayEnvironment: () => ({}),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => session.allowed }));

import { SIGN_IN_POLL_LIMIT_MS, SIGN_IN_POLL_MS, useSendAsSignInCheck } from './use-send-as-sign-in-check';

const POLL_QUERY = { kind: 'Request' } as never;

interface Props {
  outcome: string | null;
  checking: boolean;
  showsRefusal?: boolean;
}

let container: HTMLDivElement;
let root: Root;
const seen: { awaiting?: boolean } = {};

function Probe({ outcome, checking, showsRefusal = true }: Props) {
  const { awaiting } = useSendAsSignInCheck({
    mailboxId: 'TWFpbGJveDox',
    supportAddress: 'support@acme.test',
    pollQuery: POLL_QUERY,
    outcome,
    checking,
    showsRefusal,
  });
  useEffect(() => {
    seen.awaiting = awaiting;
  });
  return null;
}

const openAt = (search: string) => window.history.replaceState(null, '', `/settings/email-to-ticket/details${search}`);
const render = (props: Props) => act(() => root.render(<Probe {...props} />));
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  openAt('');
  nav.replace.mockReset();
  relay.fetchQuery.mockReset();
  relay.fetchQuery.mockReturnValue({
    subscribe: ({ complete }: { complete: () => void }) => (complete(), { unsubscribe() {} }),
  });
  toast.mockReset();
  session.allowed = true;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useSendAsSignInCheck', () => {
  it('drops the answer from the address and says a refusal at once, without polling', async () => {
    openAt('?id=TWFpbGJveDox&emailSignIn=CONSENT_DECLINED');
    await render({ outcome: null, checking: false });
    expect(nav.replace).toHaveBeenCalledWith('/settings/email-to-ticket/details?id=TWFpbGJveDox');
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sign-in cancelled' }));
    await advance(SIGN_IN_POLL_MS * 3);
    expect(relay.fetchQuery).not.toHaveBeenCalled();
    expect(seen.awaiting).toBe(false);
  });

  it('follows PENDING every 3 s and stops when the outcome lands, saying it once', async () => {
    openAt('?id=TWFpbGJveDox&emailSignIn=PENDING');
    await render({ outcome: null, checking: false });
    expect(seen.awaiting).toBe(true);
    expect(toast).not.toHaveBeenCalled();
    await advance(SIGN_IN_POLL_MS);
    await advance(SIGN_IN_POLL_MS);
    expect(relay.fetchQuery).toHaveBeenCalledTimes(2);
    expect(relay.fetchQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      POLL_QUERY,
      { id: 'TWFpbGJveDox' },
      { fetchPolicy: 'network-only' },
    );

    openAt('?id=TWFpbGJveDox');
    await render({ outcome: 'GRANTED', checking: false });
    expect(seen.awaiting).toBe(false);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Signed in', variant: 'success' }));
    await advance(SIGN_IN_POLL_MS * 3);
    expect(relay.fetchQuery).toHaveBeenCalledTimes(2);
    await render({ outcome: 'GRANTED', checking: false });
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('on a page without the card, says a refused Send As in a toast', async () => {
    openAt('?id=TWFpbGJveDox&emailSignIn=PENDING');
    await render({ outcome: null, checking: false, showsRefusal: false });
    openAt('?id=TWFpbGJveDox');
    await render({ outcome: 'SEND_AS_DENIED', checking: false, showsRefusal: false });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "This account can't send as support@acme.test", variant: 'destructive' }),
    );
  });

  it('gives up after 2 minutes and says the check is still running', async () => {
    await render({ outcome: null, checking: true });
    await advance(SIGN_IN_POLL_LIMIT_MS + SIGN_IN_POLL_MS * 2);
    expect(relay.fetchQuery.mock.calls.length).toBe(SIGN_IN_POLL_LIMIT_MS / SIGN_IN_POLL_MS);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Still checking the sign-in' }));
    expect(seen.awaiting).toBe(false);
    await advance(SIGN_IN_POLL_MS * 5);
    expect(relay.fetchQuery.mock.calls.length).toBe(SIGN_IN_POLL_LIMIT_MS / SIGN_IN_POLL_MS);
  });

  it('does not ask while the session is paused', async () => {
    session.allowed = false;
    await render({ outcome: null, checking: true });
    await advance(SIGN_IN_POLL_MS * 4);
    expect(relay.fetchQuery).not.toHaveBeenCalled();
    session.allowed = true;
    await advance(SIGN_IN_POLL_MS);
    expect(relay.fetchQuery).toHaveBeenCalledTimes(1);
  });

  it('a decided attempt found on the page is not followed', async () => {
    await render({ outcome: 'ERROR', checking: false });
    await advance(SIGN_IN_POLL_MS * 3);
    expect(relay.fetchQuery).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
