/**
 * The Mailbox page's Sign In action: offered while the server says replies by email are off (`SIGN_IN`) or while a
 * sign-in is checked, and spinning while it leaves for the provider or the check runs.
 */

import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { useSignInAction_mailbox$key } from '@/__generated__/useSignInAction_mailbox.graphql';
import { MailboxAction } from '@/generated/schema-enums';
import type { RunningAction } from './use-sign-in-action';

const spies = vi.hoisted(() => ({ start: vi.fn(), starting: false, awaiting: false }));

// The `graphql` tag needs the Relay transform, which vitest lacks; the probe hands the fragment's data in.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useFragment: (_fragment: unknown, ref: unknown) => ref,
}));
vi.mock('./use-send-as-sign-in', () => ({
  useSendAsSignIn: () => ({ start: spies.start, isStarting: spies.starting }),
}));
vi.mock('./use-send-as-sign-in-check', () => ({
  useSendAsSignInCheck: () => ({ awaiting: spies.awaiting, form: null }),
}));

import { useSignInAction } from './use-sign-in-action';

const POLL_QUERY = { kind: 'Request' } as never;

let container: HTMLDivElement;
let root: Root;
const seen: { action?: RunningAction } = {};

function Probe({ actions }: { actions: MailboxAction[] | null }) {
  const mailbox = actions ? ({ id: 'TWFpbGJveDox', actions } as unknown as useSignInAction_mailbox$key) : null;
  const action = useSignInAction(mailbox, POLL_QUERY);
  useEffect(() => {
    seen.action = action;
  });
  return null;
}

const render = (actions: MailboxAction[] | null) => act(() => root.render(<Probe actions={actions} />));

beforeEach(() => {
  spies.starting = false;
  spies.awaiting = false;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('useSignInAction', () => {
  it('is not offered while the mailbox is read', () => {
    render(null);
    expect(seen.action).toBeUndefined();
  });

  it('is offered while replies by email are off, and starts the sign-in', () => {
    render([MailboxAction.SIGN_IN]);
    expect(seen.action).toEqual({ onClick: spies.start, running: false });
  });

  it('is not offered while replies by email are on and nothing is checked', () => {
    render([]);
    expect(seen.action).toBeUndefined();
  });

  it('spins while it leaves for the provider', () => {
    spies.starting = true;
    render([MailboxAction.SIGN_IN]);
    expect(seen.action?.running).toBe(true);
  });

  it('stays, spinning, while a sign-in is checked, though the server no longer offers it', () => {
    spies.awaiting = true;
    render([]);
    expect(seen.action?.running).toBe(true);
  });
});
