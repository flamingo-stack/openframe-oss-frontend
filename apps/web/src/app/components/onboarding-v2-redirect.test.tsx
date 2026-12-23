// Pins the moves the redirect makes under onboarding v2 - the landing page to
// the wizard while the setup is pending, the wizard to the landing page (the
// dashboard, or Mingo's home on a SaaS tenant) when nothing is - and the one it
// must not make: the wizard records its last screen as seen the moment it
// shows, and that answer must not throw the admin off the screen mid-visit.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readSetupDone, storeSetupDone } from '@/app/(app)/setup/lib/setup-done';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { routes } from '@/lib/routes';
import { useOnboardingStore } from '@/stores/onboarding-store';
import { OnboardingV2Redirect } from './onboarding-v2-redirect';

type Pending = 'unknown' | 'setup' | 'none';

const { replace, prefetch, state, mode } = vi.hoisted(() => ({
  replace: vi.fn(),
  prefetch: vi.fn(),
  state: { pathname: '/dashboard', pending: 'unknown' as 'unknown' | 'setup' | 'none' },
  mode: { saas: false },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, prefetch, push: vi.fn() }),
  usePathname: () => state.pathname,
}));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<object>()),
  isSaasTenantMode: () => mode.saas,
}));
vi.mock('@/app/(app)/setup/hooks/use-setup-pending', () => ({ useSetupPending: () => state.pending }));

let container: HTMLDivElement;
let root: Root;

/** The session is at `pathname` and the setup answer reads `pending`. */
function at(pathname: string, pending: Pending) {
  state.pathname = pathname;
  state.pending = pending;
  act(() => root.render(<OnboardingV2Redirect />));
}

beforeEach(() => {
  replace.mockReset();
  prefetch.mockReset();
  window.localStorage.clear();
  useOnboardingStore.getState().reset();
  useAuthStore.setState({ user: { id: 'u-1', email: 'u@example.com' } });
  mode.saas = false;
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
});

describe('OnboardingV2Redirect', () => {
  it('moves nothing while the answer is unknown', () => {
    at('/dashboard', 'unknown');
    at('/setup', 'unknown');
    expect(replace).not.toHaveBeenCalled();
  });

  it('sends the dashboard to the wizard while the setup is pending', () => {
    at('/dashboard', 'setup');
    expect(replace).toHaveBeenCalledWith(routes.setup);
  });

  it("sends Mingo's home to the wizard while the setup is pending", () => {
    mode.saas = true;
    at('/mingo', 'setup');
    expect(replace).toHaveBeenCalledWith(routes.setup);
  });

  it('leaves the dashboard alone once nothing is pending', () => {
    at('/dashboard', 'none');
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends a SaaS tenant's /onboarding (a gateway login) to the wizard while the setup is pending", () => {
    mode.saas = true;
    at('/onboarding/', 'setup');
    expect(replace).toHaveBeenCalledWith(routes.setup);
  });

  it("leaves a SaaS tenant's /onboarding to its own forward once nothing is pending", () => {
    mode.saas = true;
    at('/onboarding/', 'none');
    expect(replace).not.toHaveBeenCalled();
  });

  it("leaves an OSS tenant's Get Started tour alone, setup pending or not", () => {
    at('/onboarding/', 'setup');
    expect(replace).not.toHaveBeenCalled();
  });

  it('honours a deep link to any other page', () => {
    at('/devices', 'setup');
    at('/devices', 'none');
    at('/mingo/chat', 'setup');
    expect(replace).not.toHaveBeenCalled();
  });

  it('sends a session with nothing pending from the wizard to the dashboard', () => {
    at('/setup', 'unknown');
    at('/setup', 'none');
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(routes.dashboard);
  });

  it("sends a session with nothing pending from the wizard to Mingo's home on a SaaS tenant", () => {
    mode.saas = true;
    at('/setup', 'unknown');
    at('/setup', 'none');
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(routes.mingo.home);
  });

  it('keeps the admin on the wizard when its last screen is recorded as seen mid-visit', () => {
    at('/setup', 'unknown');
    at('/setup', 'setup');
    at('/setup', 'none');
    expect(replace).not.toHaveBeenCalled();
  });

  it('decides again on the next visit to the wizard', () => {
    at('/setup', 'setup');
    at('/setup', 'none');
    at('/devices', 'none');
    at('/setup', 'none');
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(routes.dashboard);
  });

  it('follows "Reset Onboarding" back to the wizard', () => {
    at('/dashboard', 'none');
    at('/dashboard', 'setup');
    expect(replace).toHaveBeenCalledWith(routes.setup);
  });

  it('fetches the wizard while the answer is out, on a landing page only', () => {
    at('/devices', 'unknown');
    at('/dashboard', 'none');
    expect(prefetch).not.toHaveBeenCalled();
    at('/dashboard', 'unknown');
    expect(prefetch).toHaveBeenCalledWith(routes.setup);
  });

  it('remembers a user past the setup, and forgets one who owes it again', () => {
    useOnboardingStore.getState().setTenant({ completedSteps: [], completed: true, completedAt: null });
    at('/dashboard', 'none');
    expect(readSetupDone('u-1')).toBe(true);
    expect(readSetupDone('u-2')).toBe(false);
    at('/dashboard', 'setup');
    expect(readSetupDone('u-1')).toBe(false);
  });

  it('remembers nothing from a failed progress request, and keeps what it knew while the answer is out', () => {
    useOnboardingStore.getState().setLoaded();
    at('/dashboard', 'none');
    expect(readSetupDone('u-1')).toBe(false);
    storeSetupDone('u-1', true);
    at('/dashboard', 'unknown');
    expect(readSetupDone('u-1')).toBe(true);
  });
});
