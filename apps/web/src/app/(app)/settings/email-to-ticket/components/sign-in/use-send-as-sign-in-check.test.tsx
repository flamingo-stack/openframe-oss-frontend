/**
 * The way back from the provider (contract part A, "Async results: polling"):
 * - `emailSignIn` is read once and leaves the address; a refusal is said at once
 * - PENDING (or an attempt found being checked) is read again every 3 s until its outcome is set, for at most 2 minutes
 * - the outcome of an attempt the page waited for is said once; a paused session is not asked
 * - the desktop shell, whose provider page is in the system browser, reads an open attempt from the start; the web and
 *   the mobile shell do not
 */

import { act, StrictMode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  useSendAsSignInCheck_mailbox$data,
  useSendAsSignInCheck_mailbox$key,
} from '@/__generated__/useSendAsSignInCheck_mailbox.graphql';
import { MailboxProvider, MailboxReplyState, SendAsSignInOutcome } from '@/generated/schema-enums';
import type { ShellKind } from '@/lib/platform';
import type { SendAsCardForm } from '../../utils/send-as-presentation';

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
const relay = vi.hoisted(() => ({ fetchQuery: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ allowed: true }));
const platform = vi.hoisted(() => ({ shell: 'web' as ShellKind }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => '/settings/email-to-ticket/details',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
// The `graphql` tag needs the Relay transform, which vitest lacks; the probe hands the fragment's data in.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, ref: unknown) => ref,
  fetchQuery: relay.fetchQuery,
  useRelayEnvironment: () => ({}),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/lib/session-poll', () => ({ sessionPollsAllowed: () => session.allowed }));
vi.mock('@/lib/platform', () => ({ isDesktopShell: () => platform.shell === 'desktop' }));

import { SIGN_IN_POLL_LIMIT_MS, SIGN_IN_POLL_MS, useSendAsSignInCheck } from './use-send-as-sign-in-check';

const POLL_QUERY = { kind: 'Request' } as never;
const MAILBOX_ID = 'TWFpbGJveDox';

type Mailbox = Omit<useSendAsSignInCheck_mailbox$data, ' $fragmentType'>;

/** Nobody signed in, and no attempt open. */
const NOBODY: Mailbox = {
  id: MAILBOX_ID,
  supportAddress: 'support@acme.test',
  provider: MailboxProvider.MICROSOFT_365,
  replyState: MailboxReplyState.NOT_CONNECTED,
  sendAsSignIn: null,
};
/** Someone is on the provider's page: no account and no outcome yet. */
const OPEN: Mailbox = { ...NOBODY, sendAsSignIn: { outcome: null, account: null } };
/** The token is in and the check at consent has not decided yet. */
const BEING_CHECKED: Mailbox = { ...NOBODY, sendAsSignIn: { outcome: null, account: 'kai@acme.test' } };
const decided = (
  outcome: SendAsSignInOutcome,
  replyState: MailboxReplyState = MailboxReplyState.NOT_CONNECTED,
): Mailbox => ({
  ...NOBODY,
  replyState,
  sendAsSignIn: { outcome, account: 'kai@acme.test' },
});

interface Props {
  /** Null for the copy drawn while the mailbox is read. */
  mailbox: Mailbox | null;
  showsRefusal?: boolean;
}

let container: HTMLDivElement;
let root: Root;
const seen: { awaiting?: boolean; form?: SendAsCardForm | null } = {};

function Probe({ mailbox, showsRefusal = true }: Props) {
  const { awaiting, form } = useSendAsSignInCheck({
    mailbox: mailbox as unknown as useSendAsSignInCheck_mailbox$key | null,
    pollQuery: POLL_QUERY,
    showsRefusal,
  });
  useEffect(() => {
    seen.awaiting = awaiting;
    seen.form = form;
  });
  return null;
}

const openAt = (search: string) => window.history.replaceState(null, '', `/settings/email-to-ticket/details${search}`);
const render = (props: Props, key?: string) => act(() => root.render(<Probe key={key} {...props} />));
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const saidStillChecking = () =>
  toast.mock.calls.some(([message]) => (message as { title?: string }).title === 'Still checking the sign-in');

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
  platform.shell = 'web';
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useSendAsSignInCheck', () => {
  it('drops the answer from the address and says a refusal at once, without polling', async () => {
    openAt(`?id=${MAILBOX_ID}&emailSignIn=CONSENT_DECLINED`);
    await render({ mailbox: NOBODY });
    expect(nav.replace).toHaveBeenCalledWith(`/settings/email-to-ticket/details?id=${MAILBOX_ID}`);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sign-in cancelled' }));
    await advance(SIGN_IN_POLL_MS * 3);
    expect(relay.fetchQuery).not.toHaveBeenCalled();
    expect(seen.awaiting).toBe(false);
  });

  it('says a refusal once though the effects run twice (StrictMode in development)', async () => {
    openAt(`?id=${MAILBOX_ID}&emailSignIn=ERROR`);
    await act(() =>
      root.render(
        <StrictMode>
          <Probe mailbox={NOBODY} />
        </StrictMode>,
      ),
    );
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('leaves the answer on the address for the card drawn once the mailbox is read', async () => {
    openAt(`?id=${MAILBOX_ID}&emailSignIn=PENDING`);
    await render({ mailbox: null }, 'loading');
    expect(nav.replace).not.toHaveBeenCalled();
    await render({ mailbox: NOBODY }, 'card');
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(seen.awaiting).toBe(true);
    expect(seen.form).toBe('checking');
  });

  it('says a refusal once though a loading copy of the card mounted first', async () => {
    openAt(`?id=${MAILBOX_ID}&emailSignIn=EXPIRED`);
    await render({ mailbox: null }, 'loading');
    await render({ mailbox: NOBODY }, 'card');
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sign-in expired' }));
  });

  it('follows PENDING every 3 s and stops when the outcome lands, saying it once', async () => {
    openAt(`?id=${MAILBOX_ID}&emailSignIn=PENDING`);
    await render({ mailbox: NOBODY });
    expect(seen.awaiting).toBe(true);
    expect(toast).not.toHaveBeenCalled();
    await advance(SIGN_IN_POLL_MS);
    await advance(SIGN_IN_POLL_MS);
    expect(relay.fetchQuery).toHaveBeenCalledTimes(2);
    expect(relay.fetchQuery).toHaveBeenLastCalledWith(
      expect.anything(),
      POLL_QUERY,
      { id: MAILBOX_ID },
      { fetchPolicy: 'network-only' },
    );

    openAt(`?id=${MAILBOX_ID}`);
    await render({ mailbox: decided(SendAsSignInOutcome.GRANTED, MailboxReplyState.CONNECTED) });
    expect(seen.awaiting).toBe(false);
    expect(seen.form).toBe('granted');
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Signed in', variant: 'success' }));
    await advance(SIGN_IN_POLL_MS * 3);
    expect(relay.fetchQuery).toHaveBeenCalledTimes(2);
    await render({ mailbox: decided(SendAsSignInOutcome.GRANTED, MailboxReplyState.CONNECTED) });
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('does not follow the return again once its outcome landed and Sign Out cleared it', async () => {
    openAt(`?id=${MAILBOX_ID}&emailSignIn=PENDING`);
    await render({ mailbox: NOBODY });
    openAt(`?id=${MAILBOX_ID}`);
    await render({ mailbox: decided(SendAsSignInOutcome.SEND_AS_DENIED) });
    expect(seen.form).toBe('denied');
    await render({ mailbox: NOBODY });
    expect(seen.awaiting).toBe(false);
    expect(seen.form).toBe('sign-in');
    await advance(SIGN_IN_POLL_MS * 3);
    expect(relay.fetchQuery).not.toHaveBeenCalled();
  });

  it('on a page without the card, says a refused Send As in a toast', async () => {
    openAt(`?id=${MAILBOX_ID}&emailSignIn=PENDING`);
    await render({ mailbox: NOBODY, showsRefusal: false });
    openAt(`?id=${MAILBOX_ID}`);
    await render({ mailbox: decided(SendAsSignInOutcome.SEND_AS_DENIED), showsRefusal: false });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "kai@acme.test can't send as support@acme.test", variant: 'destructive' }),
    );
  });

  it('says how an attempt found being checked when the page opened ended', async () => {
    await render({ mailbox: BEING_CHECKED, showsRefusal: false });
    expect(seen.awaiting).toBe(true);
    await advance(SIGN_IN_POLL_MS);
    await render({ mailbox: decided(SendAsSignInOutcome.SEND_AS_DENIED), showsRefusal: false });
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "kai@acme.test can't send as support@acme.test", variant: 'destructive' }),
    );
  });

  it('gives up after 2 minutes and says the check is still running', async () => {
    await render({ mailbox: BEING_CHECKED });
    expect(seen.form).toBe('checking');
    await advance(SIGN_IN_POLL_LIMIT_MS + SIGN_IN_POLL_MS * 2);
    expect(relay.fetchQuery.mock.calls.length).toBe(SIGN_IN_POLL_LIMIT_MS / SIGN_IN_POLL_MS);
    expect(saidStillChecking()).toBe(true);
    expect(seen.awaiting).toBe(false);
    await advance(SIGN_IN_POLL_MS * 5);
    expect(relay.fetchQuery.mock.calls.length).toBe(SIGN_IN_POLL_LIMIT_MS / SIGN_IN_POLL_MS);
  });

  it('an outcome the last read brings is not preceded by "still checking"', async () => {
    await render({ mailbox: BEING_CHECKED });
    await advance(SIGN_IN_POLL_LIMIT_MS);
    expect(relay.fetchQuery.mock.calls.length).toBe(SIGN_IN_POLL_LIMIT_MS / SIGN_IN_POLL_MS);
    await render({ mailbox: decided(SendAsSignInOutcome.ERROR) });
    await advance(SIGN_IN_POLL_MS * 2);
    expect(saidStillChecking()).toBe(false);
  });

  it('does not ask while the session is paused', async () => {
    session.allowed = false;
    await render({ mailbox: BEING_CHECKED });
    await advance(SIGN_IN_POLL_MS * 4);
    expect(relay.fetchQuery).not.toHaveBeenCalled();
    session.allowed = true;
    await advance(SIGN_IN_POLL_MS);
    expect(relay.fetchQuery).toHaveBeenCalledTimes(1);
  });

  describe('in the desktop shell', () => {
    beforeEach(() => {
      platform.shell = 'desktop';
    });

    it('reads an open attempt until the provider answered, then follows its check and says how it ended', async () => {
      await render({ mailbox: OPEN });
      // The sign-in stays on offer: the browser tab may have been closed.
      expect(seen.awaiting).toBe(false);
      expect(seen.form).toBe('sign-in');
      // The provider's page may take longer than the check does.
      await advance(SIGN_IN_POLL_LIMIT_MS * 2);
      expect(relay.fetchQuery).toHaveBeenCalledTimes((SIGN_IN_POLL_LIMIT_MS * 2) / SIGN_IN_POLL_MS);
      expect(toast).not.toHaveBeenCalled();

      await render({ mailbox: BEING_CHECKED });
      expect(seen.awaiting).toBe(true);
      expect(seen.form).toBe('checking');
      await render({ mailbox: decided(SendAsSignInOutcome.GRANTED, MailboxReplyState.CONNECTED) });
      expect(seen.form).toBe('granted');
      expect(toast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: 'Signed in' }));
      relay.fetchQuery.mockClear();
      await advance(SIGN_IN_POLL_MS * 3);
      expect(relay.fetchQuery).not.toHaveBeenCalled();
    });

    it('says how each attempt ended, one after another on the same page', async () => {
      await render({ mailbox: OPEN });
      await render({ mailbox: decided(SendAsSignInOutcome.CONSENT_DECLINED) });
      expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Sign-in cancelled' }));
      await render({ mailbox: OPEN });
      await render({ mailbox: decided(SendAsSignInOutcome.EXPIRED) });
      expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Sign-in expired' }));
      expect(toast).toHaveBeenCalledTimes(2);
    });

    it('follows the check of a new attempt after it gave up on the last', async () => {
      await render({ mailbox: BEING_CHECKED });
      await advance(SIGN_IN_POLL_LIMIT_MS + SIGN_IN_POLL_MS * 2);
      expect(saidStillChecking()).toBe(true);
      expect(seen.awaiting).toBe(false);
      await render({ mailbox: OPEN });
      await render({ mailbox: BEING_CHECKED });
      expect(seen.awaiting).toBe(true);
    });

    it('reads an open attempt again after a failed read', async () => {
      relay.fetchQuery.mockReturnValue({
        subscribe: ({ error }: { error: (error: Error) => void }) => (error(new Error('Failed')), { unsubscribe() {} }),
      });
      await render({ mailbox: OPEN });
      await advance(SIGN_IN_POLL_MS * 4);
      expect(relay.fetchQuery).toHaveBeenCalledTimes(4);
    });

    it('reads nothing while no attempt is open', async () => {
      await render({ mailbox: NOBODY });
      await advance(SIGN_IN_POLL_MS * 3);
      expect(relay.fetchQuery).not.toHaveBeenCalled();
    });
  });

  it.each<ShellKind>(['web', 'mobile'])('does not read an open attempt on %s', async shell => {
    platform.shell = shell;
    await render({ mailbox: OPEN });
    await advance(SIGN_IN_POLL_MS * 3);
    expect(relay.fetchQuery).not.toHaveBeenCalled();
    await render({ mailbox: decided(SendAsSignInOutcome.EXPIRED) });
    expect(toast).not.toHaveBeenCalled();
  });

  it('a decided attempt found on the page is not followed', async () => {
    await render({ mailbox: decided(SendAsSignInOutcome.ERROR) });
    await advance(SIGN_IN_POLL_MS * 3);
    expect(relay.fetchQuery).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });
});
