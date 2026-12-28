/**
 * The signup screen for a verified identity with no account: it reads who the identity is (from Apple's
 * credential, or by the ticket the page or the desktop shell holds), sends an expired one back to sign-in,
 * and finishes the signup with the pending identity it was given. The shared form is stubbed: what is under
 * test is which identity reaches it and what its submit sends.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingSsoSignup } from '@/lib/native-login';
import { NativeSsoSignupSection } from './native-sso-signup-section';

const signup = vi.hoisted(() => ({
  appleNativeRegister: vi.fn(),
  completeNativeSsoSignup: vi.fn(),
  pendingSignupIdentity: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());
const markPendingSignup = vi.hoisted(() => vi.fn());

vi.mock('@/lib/native-sso-signup', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...signup,
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast }),
}));
vi.mock('@/lib/posthog/posthog-events', () => ({ markPendingSignup }));
vi.mock('@/app/(auth)/auth/components/sso-organization-setup', () => ({
  SsoOrganizationSetup: ({
    identity,
    onSubmit,
  }: {
    identity: { email?: string; provider: string } | null;
    onSubmit: (values: { tenantName: string; tenantDomain: string }) => Promise<void>;
  }) => (
    <div>
      <p>{identity ? `${identity.email} via ${identity.provider}` : 'reading the identity'}</p>
      <button
        type="button"
        onClick={() => void onSubmit({ tenantName: 'Acme', tenantDomain: 'acme.openframe.example' })}
      >
        Create
      </button>
    </div>
  ),
}));

let root: Root;
let container: HTMLDivElement;
const onRegistered = vi.fn();
const onExit = vi.fn();

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
}

async function render(pending: PendingSsoSignup) {
  act(() => root.render(<NativeSsoSignupSection pending={pending} onRegistered={onRegistered} onExit={onExit} />));
  await settle();
}

async function submit() {
  const create = Array.from(container.querySelectorAll('button')).find(button => button.textContent === 'Create');
  if (!create) throw new Error('No Create button');
  act(() => create.click());
  await settle();
}

/** Minimal unsigned JWT: only the payload is read, for the address Apple asserted. */
function jwt(payload: Record<string, string>) {
  const b64 = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${b64({ alg: 'none' })}.${b64(payload)}.sig`;
}

beforeEach(() => {
  vi.clearAllMocks();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('NativeSsoSignupSection', () => {
  it.each([
    ['a desktop signup whose ticket the shell holds', { kind: 'shell' }],
    ['a phone signup by ticket', { kind: 'ticket', ticket: 'SIGNUP-1' }],
  ] satisfies [string, PendingSsoSignup][])(
    'reads the identity of %s and finishes the signup with it',
    async (_, pending) => {
      signup.pendingSignupIdentity.mockResolvedValue({ email: 'owner@acme.example', provider: 'google' });
      signup.completeNativeSsoSignup.mockResolvedValue(undefined);

      await render(pending);

      expect(signup.pendingSignupIdentity).toHaveBeenCalledWith(pending);
      expect(container.textContent).toContain('owner@acme.example via google');

      await submit();

      expect(signup.completeNativeSsoSignup).toHaveBeenCalledWith({
        pending,
        tenantName: 'Acme',
        tenantDomain: 'acme.openframe.example',
      });
      expect(signup.appleNativeRegister).not.toHaveBeenCalled();
      expect(markPendingSignup).toHaveBeenCalledTimes(1);
      expect(onRegistered).toHaveBeenCalledTimes(1);
    },
  );

  it('takes an Apple identity off its credential, without a lookup', async () => {
    await render({
      kind: 'apple',
      credential: {
        identityToken: jwt({ email: 'relay@privaterelay.appleid.com' }),
        authorizationCode: 'c',
        nonce: 'n',
      },
    });

    expect(signup.pendingSignupIdentity).not.toHaveBeenCalled();
    expect(container.textContent).toContain('relay@privaterelay.appleid.com via apple');
  });

  it('sends a signup whose ticket is no longer good back to sign-in', async () => {
    signup.pendingSignupIdentity.mockResolvedValue(null);

    await render({ kind: 'shell' });

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sign-up session expired' }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain('via');
  });
});
