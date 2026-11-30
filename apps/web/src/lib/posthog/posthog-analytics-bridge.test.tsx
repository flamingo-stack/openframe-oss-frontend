/**
 * The bridge hands the signed-in person to the desktop client and tells it about a sign-out, next to
 * the GTM pushes it makes on the web.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type User = { id?: string; email?: string } | null;

const auth = vi.hoisted(() => {
  const listeners = new Set<(state: { user: User }) => void>();
  const store = {
    user: null as User,
    getState: () => ({ user: store.user }),
    subscribe: (listener: (state: { user: User }) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(user: User) {
      store.user = user;
      for (const listener of listeners) listener({ user });
    },
  };
  return store;
});
const desktop = vi.hoisted(() => ({ identify: vi.fn(), reset: vi.fn() }));

vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({ useAuthStore: auth }));
vi.mock('@/lib/posthog/desktop-posthog', () => ({
  identifyDesktopUser: desktop.identify,
  resetDesktopUser: desktop.reset,
}));
vi.mock('@/lib/posthog/posthog-events', () => ({
  consumePendingSignup: () => false,
  pushIdentify: vi.fn(),
  pushSignupCompleted: vi.fn(),
}));

import { PostHogAnalyticsBridge } from './posthog-analytics-bridge';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  auth.user = null;
});

function mount() {
  act(() => root.render(<PostHogAnalyticsBridge />));
}

describe('PostHogAnalyticsBridge on desktop', () => {
  it('identifies a user restored with the session', () => {
    auth.user = { id: 'u-1', email: 'ada@example.com' };
    mount();
    expect(desktop.identify).toHaveBeenCalledWith('ada@example.com');
  });

  it('identifies a user who signs in once, and resets when they sign out', () => {
    mount();
    expect(desktop.identify).not.toHaveBeenCalled();
    act(() => auth.set({ id: 'u-1', email: 'ada@example.com' }));
    act(() => auth.set({ id: 'u-1', email: 'ada@example.com' }));
    expect(desktop.identify).toHaveBeenCalledTimes(1);
    act(() => auth.set(null));
    expect(desktop.reset).toHaveBeenCalledTimes(1);
  });

  it('reports no sign-out for a session that never had a user', () => {
    mount();
    act(() => auth.set(null));
    expect(desktop.reset).not.toHaveBeenCalled();
  });
});
