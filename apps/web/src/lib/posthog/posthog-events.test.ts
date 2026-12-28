import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({ desktop: false, mobile: false }));

vi.mock('@/lib/platform', () => ({
  isAppShell: () => shell.desktop || shell.mobile,
}));

import { capturePaywallOpened, captureSignInRequiredClick, SIGN_IN_REQUIRED_CLICK_EVENT } from './posthog-events';

const win = window as unknown as { posthog?: unknown };

afterEach(() => {
  shell.desktop = false;
  shell.mobile = false;
  delete win.posthog;
});

describe('captureSignInRequiredClick', () => {
  const CLICK = {
    app_mode: 'saas-tenant',
    shell: 'web',
    target_url: 'https://qa.openframe.build/auth/login/',
    fallback: false,
  };
  const sdk = window as unknown as { posthog?: unknown };

  it('captures on the loaded SDK with a beacon, so it survives the navigation', () => {
    const capture = vi.fn();
    sdk.posthog = { capture };
    captureSignInRequiredClick(CLICK);
    expect(capture).toHaveBeenCalledWith(SIGN_IN_REQUIRED_CLICK_EVENT, CLICK, { transport: 'sendBeacon' });
  });

  it('does nothing while PostHog is missing or still a call queue', () => {
    expect(() => captureSignInRequiredClick(CLICK)).not.toThrow();
    const queue: unknown[] = [];
    sdk.posthog = queue;
    expect(() => captureSignInRequiredClick(CLICK)).not.toThrow();
    expect(queue).toEqual([]);
  });

  it('never throws into sign-in when the SDK does', () => {
    sdk.posthog = {
      capture: () => {
        throw new Error('sdk');
      },
    };
    expect(() => captureSignInRequiredClick(CLICK)).not.toThrow();
  });

  it.each(['desktop', 'mobile'] as const)('does not capture in the %s shell', kind => {
    shell[kind] = true;
    const capture = vi.fn();
    sdk.posthog = { capture };
    captureSignInRequiredClick(CLICK);
    expect(capture).not.toHaveBeenCalled();
  });
});

describe('capturePaywallOpened', () => {
  const OPENED = { surface: 'lock_screen', subscription_status: 'TRIAL_EXPIRED' } as const;

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('waits for an SDK that loads after the page, and captures once', () => {
    capturePaywallOpened(OPENED);
    const capture = vi.fn();
    vi.advanceTimersByTime(3_000);
    win.posthog = { capture };
    vi.advanceTimersByTime(30_000);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith('paywall_opened', OPENED, { transport: 'sendBeacon' });
  });

  it('gives up on an SDK that never loads, and stops when the paywall is gone', () => {
    capturePaywallOpened(OPENED);
    vi.advanceTimersByTime(30_000);
    expect(vi.getTimerCount()).toBe(0);
    capturePaywallOpened(OPENED)();
    expect(vi.getTimerCount()).toBe(0);
  });
});
