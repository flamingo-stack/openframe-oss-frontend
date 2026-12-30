/**
 * Sign in and Sign Out of the send-only sign-in (contract part A):
 * - Sign in leaves for the provider's page with no return of its own (the server builds it), and spins until the page
 *   is gone
 * - an app shell's page stays, so nothing keeps spinning; the desktop shell opens the provider's page from a new window
 *   and never in its own
 * - a page the browser kept comes back from the provider without the spinner
 * - a refusal, an attempt with no address to go to and a failed request each say why
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { ShellKind } from '@/lib/platform';
import { mailboxRequestErrorMessage } from '../../utils/mailbox-errors';

const spies = vi.hoisted(() => ({
  start: vi.fn(),
  signOut: vi.fn(),
  toast: vi.fn(),
  shell: 'web' as ShellKind,
}));

// The `graphql` tag needs the Relay transform, which vitest lacks: the tag hands back its text, so each mutation is
// told apart by the field it runs, and an inline fragment reads as the record it is given.
vi.mock('react-relay', () => ({
  graphql: (text: TemplateStringsArray) => text.join(''),
  readInlineData: (_fragment: unknown, ref: unknown) => ref,
  useMutation: (mutation: string) =>
    mutation.includes('startSendAsSignIn') ? [spies.start, false] : [spies.signOut, false],
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({ useToast: () => ({ toast: spies.toast }) }));
vi.mock('@/lib/platform', () => ({
  isMobileShell: () => spies.shell === 'mobile',
  isDesktopShell: () => spies.shell === 'desktop',
}));

import { useSendAsSignIn } from './use-send-as-sign-in';

const MAILBOX_ID = 'TWFpbGJveDox';

let container: HTMLDivElement;
let root: Root;
let open: MockInstance<typeof window.open>;
const seen: Partial<ReturnType<typeof useSendAsSignIn>> = {};

function Probe({ mailboxId }: { mailboxId: string | null }) {
  const sign = useSendAsSignIn(mailboxId);
  useEffect(() => {
    Object.assign(seen, sign);
  });
  return null;
}

const render = (mailboxId: string | null = MAILBOX_ID) => act(() => root.render(<Probe mailboxId={mailboxId} />));
const lastCall = (commit: typeof spies.start) => commit.mock.calls.at(-1)?.[0];

function startAnswering(answer: { authorizeUrl: string | null; userErrors: Array<{ code: string; message: string }> }) {
  act(() => seen.start?.());
  act(() => lastCall(spies.start).onCompleted({ startSendAsSignIn: answer }));
}

/** What relay-runtime throws for a mutation that answered with errors and no data. */
function relayError(message: string, code: string): Error {
  return Object.assign(new Error(message), { source: { errors: [{ message, extensions: { code } }] } });
}

beforeEach(() => {
  vi.clearAllMocks();
  spies.shell = 'web';
  window.history.replaceState(null, '', '/settings/email-to-ticket/details');
  open = vi.spyOn(window, 'open').mockImplementation(() => null);
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  open.mockRestore();
});

describe('useSendAsSignIn: Sign in', () => {
  it("leaves for the provider's page with no return of its own, and spins until the page is gone", () => {
    render();
    // A fragment address: jsdom moves to it, and to no other page.
    startAnswering({ authorizeUrl: '#provider-consent', userErrors: [] });
    expect(lastCall(spies.start).variables).toEqual({ input: { mailboxId: MAILBOX_ID } });
    expect(window.location.hash).toBe('#provider-consent');
    expect(open).not.toHaveBeenCalled();
    expect(seen.isStarting).toBe(true);
    expect(spies.toast).not.toHaveBeenCalled();
  });

  it('keeps the page of the mobile shell, which opens an address of another origin in the in-app browser', () => {
    spies.shell = 'mobile';
    render();
    startAnswering({ authorizeUrl: '#provider-consent', userErrors: [] });
    expect(lastCall(spies.start).variables).toEqual({ input: { mailboxId: MAILBOX_ID } });
    expect(window.location.hash).toBe('#provider-consent');
    expect(open).not.toHaveBeenCalled();
    expect(seen.isStarting).toBe(false);
  });

  it("opens the provider's page from a new window in the desktop shell, whose own window stays on the page", () => {
    spies.shell = 'desktop';
    render();
    startAnswering({ authorizeUrl: '#provider-consent', userErrors: [] });
    expect(open).toHaveBeenCalledExactlyOnceWith('#provider-consent', '_blank', 'noopener,noreferrer');
    expect(window.location.hash).toBe('');
    expect(seen.isStarting).toBe(false);
  });

  it('stops spinning when the browser shows the page it kept, back from the provider', () => {
    render();
    startAnswering({ authorizeUrl: '#provider-consent', userErrors: [] });
    act(() => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
    });
    expect(seen.isStarting).toBe(true);
    act(() => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    });
    expect(seen.isStarting).toBe(false);
  });

  it('does nothing while the mailbox is read', () => {
    render(null);
    act(() => seen.start?.());
    expect(spies.start).not.toHaveBeenCalled();
  });

  it('says why the server refused the attempt, and stays', () => {
    render();
    startAnswering({ authorizeUrl: null, userErrors: [{ code: 'MAILBOX_REMOVED', message: 'Removed.' }] });
    expect(spies.toast).toHaveBeenCalledExactlyOnceWith({
      title: 'Could not start the sign-in',
      description: 'This mailbox was disconnected.',
      variant: 'destructive',
    });
    expect(window.location.hash).toBe('');
    expect(seen.isStarting).toBe(false);
  });

  it('says to try again when the attempt came with no address to go to', () => {
    render();
    startAnswering({ authorizeUrl: null, userErrors: [] });
    expect(spies.toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Try again in a moment.' }));
    expect(seen.isStarting).toBe(false);
  });

  it('names the setup of the provider on a failure of the server, and the request otherwise', () => {
    render();
    act(() => seen.start?.());
    act(() => lastCall(spies.start).onError(relayError('Internal error', 'INTERNAL_ERROR')));
    expect(spies.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({
        description:
          'Try again in a moment. If it keeps failing, sign-in for this provider may not be set up on this workspace yet.',
      }),
    );

    const refused = relayError('Not allowed.', 'FORBIDDEN');
    act(() => seen.start?.());
    act(() => lastCall(spies.start).onError(refused));
    expect(spies.toast).toHaveBeenLastCalledWith(
      expect.objectContaining({ description: mailboxRequestErrorMessage(refused) }),
    );
    expect(seen.isStarting).toBe(false);
  });
});

describe('useSendAsSignIn: Sign Out', () => {
  it('says replies by email are off once signed out, and why it could not sign out', () => {
    render();
    act(() => seen.signOut?.());
    expect(lastCall(spies.signOut).variables).toEqual({ input: { mailboxId: MAILBOX_ID } });
    act(() => lastCall(spies.signOut).onCompleted({ signOutSendAs: { userErrors: [] } }));
    expect(spies.toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Signed out', variant: 'success' }));

    act(() => seen.signOut?.());
    act(() =>
      lastCall(spies.signOut).onCompleted({
        signOutSendAs: { userErrors: [{ code: 'MAILBOX_NOT_FOUND', message: 'Gone.' }] },
      }),
    );
    expect(spies.toast).toHaveBeenLastCalledWith({
      title: 'Could not sign out',
      description: 'This mailbox no longer exists.',
      variant: 'destructive',
    });
  });
});
