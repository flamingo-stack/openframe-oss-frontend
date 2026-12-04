'use no memo';

/**
 * The sign-in card's forms (Figma 4527:132452 not signed in, 4527:132509 granted, 4527:132567 denied): what each draws
 * and which control acts, and the locked card while the mailbox is read.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SEND_AS_INTRO } from '../../utils/send-as-presentation';
import { SendAsSignInView } from './send-as-sign-in-view';

let container: HTMLDivElement;
let root: Root;
const onSignIn = vi.fn();
const onSignOut = vi.fn();

type ViewProps = Parameters<typeof SendAsSignInView>[0];

const BASE: ViewProps = {
  alert: null,
  signIn: { label: 'Sign in with Microsoft', icon: null },
  hint: 'Until someone signs in, replies by email are off.',
  loading: false,
  disabled: false,
  starting: false,
  signingOut: false,
  onSignIn,
  onSignOut,
};

const render = (props: Partial<ViewProps>) => act(() => root.render(<SendAsSignInView {...BASE} {...props} />));
const button = (name: string) =>
  [...container.querySelectorAll('button')].find(element => element.textContent?.trim() === name) ?? null;

beforeEach(() => {
  onSignIn.mockReset();
  onSignOut.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('SendAsSignInView', () => {
  it('not signed in: the line, the provider button and the hint', async () => {
    await render({});
    expect(container.textContent).toContain(SEND_AS_INTRO);
    expect(container.textContent).toContain('Until someone signs in, replies by email are off.');
    const signIn = button('Sign in with Microsoft');
    expect(signIn?.disabled).toBe(false);
    await act(() => signIn?.click());
    expect(onSignIn).toHaveBeenCalledTimes(1);
    expect(button('Sign Out')).toBeNull();
  });

  it('granted: the alert with Sign Out, no button to sign in, no hint', async () => {
    await render({
      alert: {
        tone: 'success',
        title: 'Signed in as kai@acme.test',
        description: 'Microsoft confirmed.',
        signOut: true,
      },
      signIn: null,
      hint: null,
    });
    expect(container.textContent).toContain('Signed in as kai@acme.test');
    expect(button('Sign in with Microsoft')).toBeNull();
    await act(() => button('Sign Out')?.click());
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('denied: the red alert with Sign Out and the hint', async () => {
    await render({
      alert: {
        tone: 'error',
        title: "kai@acme.test can't send as support@acme.test",
        description: 'Ask.',
        signOut: true,
      },
      signIn: null,
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("can't send as");
    expect(button('Sign Out')).not.toBeNull();
    expect(container.textContent).toContain('replies by email are off');
  });

  it('checking: the alert has no Sign Out', async () => {
    await render({
      alert: { tone: 'progress', title: 'Checking the sign-in', description: 'Up to two minutes.', signOut: false },
      signIn: null,
      hint: null,
    });
    expect(container.textContent).toContain('Checking the sign-in');
    expect(button('Sign Out')).toBeNull();
  });

  it('loading: the same card, its button locked and its text a bar', async () => {
    await render({ loading: true, signIn: null, hint: null });
    expect(container.textContent).toContain(SEND_AS_INTRO);
    const locked = container.querySelector('button');
    expect(locked?.disabled).toBe(true);
    expect(locked?.textContent?.trim()).toBe('');
    expect(locked?.getAttribute('aria-label')).toBe('Sign in');
  });

  it('starting: the button is locked while the page leaves for the provider', async () => {
    await render({ starting: true });
    expect(container.querySelector('button')?.disabled).toBe(true);
  });
});
