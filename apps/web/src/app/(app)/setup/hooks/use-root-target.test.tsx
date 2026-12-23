// Pins where `/` sends a visit: a known user at once, an unknown one only by the setup answer (never the landing page
// first, CU-17tkuw6gbbk), and that no missing answer keeps it on `/`.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storeSetupDone } from '@/app/(app)/setup/lib/setup-done';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { FAIL_OPEN_AFTER_MS } from '@/app/hooks/use-fail-open';
import { routes } from '@/lib/routes';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { useRootTarget } from './use-root-target';

const ASKING = { isReady: false, isAuthenticated: false, isError: false, isPaused: false };
const SIGNED_IN = { ...ASKING, isReady: true, isAuthenticated: true };

const { state } = vi.hoisted(() => ({
  state: { mode: 'saas-tenant', session: {} as object, pending: 'unknown' as 'unknown' | 'setup' | 'none' },
}));

vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: object }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, appMode: () => state.mode } };
});
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({ useAuthSession: () => state.session }));
vi.mock('./use-setup-pending', () => ({ useSetupPending: () => state.pending }));

let container: HTMLDivElement;
let root: Root;

function Probe() {
  return JSON.stringify(useRootTarget());
}

const target = (): ReturnType<typeof useRootTarget> => JSON.parse(container.textContent);

function visit(session: object, pending: typeof state.pending) {
  state.session = session;
  state.pending = pending;
  act(() => root.render(<Probe key={`${JSON.stringify(session)}${pending}`} />));
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  state.mode = 'saas-tenant';
  useOnboardingStore.getState().reset();
  useAuthStore.setState({ user: { id: 'u-1', email: 'u@example.com' }, isAuthenticated: true });
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
});

describe('useRootTarget', () => {
  it('sends a user this device knows to the landing page before anything answers', () => {
    storeSetupDone('u-1', true);
    visit(ASKING, 'unknown');
    expect(target()).toEqual({ path: routes.mingo.home, asksProgress: false });
  });

  it('holds an unknown user, and asks for the progress once the session is there', () => {
    visit(ASKING, 'unknown');
    expect(target()).toEqual({ path: null, asksProgress: false });
    visit(SIGNED_IN, 'unknown');
    expect(target()).toEqual({ path: null, asksProgress: true });
  });

  it('sends an unknown user where the answer says', () => {
    visit(SIGNED_IN, 'setup');
    expect(target().path).toBe(routes.setup);
    visit(SIGNED_IN, 'none');
    expect(target().path).toBe(routes.mingo.home);
  });

  it.each([
    ['signed out', { ...ASKING, isReady: true }],
    ['failed', { ...ASKING, isError: true }],
    ['offline', { ...ASKING, isPaused: true }],
  ])('does not wait when the session is %s', (_, session) => {
    visit(session, 'unknown');
    expect(target().path).toBe(routes.mingo.home);
  });

  it('stops waiting for an answer that never comes, for the landing page too', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    visit(SIGNED_IN, 'unknown');
    expect(useOnboardingStore.getState().isLoaded).toBe(false);
    act(() => vi.advanceTimersByTime(FAIL_OPEN_AFTER_MS));
    expect(target()).toEqual({ path: routes.mingo.home, asksProgress: false });
    expect(useOnboardingStore.getState().isLoaded).toBe(true);
  });

  it('sends the auth-only host to sign-in at once', () => {
    state.mode = 'saas-shared';
    visit(ASKING, 'unknown');
    expect(target()).toEqual({ path: '/auth', asksProgress: false });
  });
});
