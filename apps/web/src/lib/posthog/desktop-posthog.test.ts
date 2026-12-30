/**
 * The desktop app's PostHog client: loaded only in the desktop shell with a key, events only, the
 * person following sign-in and sign-out, and nothing it does can throw into the app.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Loaded = (instance: unknown) => void;

const state = vi.hoisted(() => ({
  shell: 'desktop' as 'web' | 'mobile' | 'desktop',
  key: 'phc_test' as string | undefined,
  host: 'https://us.i.posthog.com' as string | undefined,
  shellVersion: '1.0.320' as string | null,
  imported: 0,
}));

const sdk = vi.hoisted(() => {
  const persisted: Record<string, unknown> = {};
  const instance = {
    distinctId: 'anon-1',
    init: vi.fn((_key: string, config: { loaded?: Loaded }) => {
      config.loaded?.(instance);
      return instance;
    }),
    register: vi.fn((properties: Record<string, unknown>) => {
      Object.assign(persisted, properties);
    }),
    reset: vi.fn(() => {
      for (const key of Object.keys(persisted)) delete persisted[key];
      instance.distinctId = 'anon-2';
    }),
    identify: vi.fn((id: string) => {
      instance.distinctId = id;
      persisted.$user_state = 'identified';
    }),
    capture: vi.fn(),
    get_property: (key: string) => persisted[key],
    get_distinct_id: () => instance.distinctId,
  };
  return { instance, persisted };
});

vi.mock('posthog-js/dist/module.slim.no-external', () => {
  state.imported += 1;
  return { default: sdk.instance };
});
vi.mock('@/lib/platform', () => ({ isDesktopShell: () => state.shell === 'desktop' }));
vi.mock('@/lib/runtime-config', () => ({
  runtimeEnv: { posthogKey: () => state.key, posthogHost: () => state.host },
}));
vi.mock('@/lib/native-shell', () => ({ nativeShellVersion: () => Promise.resolve(state.shellVersion) }));
vi.mock('@/lib/client-identity', () => ({ clientBundleVersion: () => '1.0.319' }));
vi.mock('@/lib/posthog/desktop-tenant-urls', () => ({ moveToTenantOrigin: vi.fn() }));

const load = () => import('./desktop-posthog');
let analytics: Awaited<ReturnType<typeof load>>;

/** The module keeps its client in module state, so every test gets a fresh copy. */
beforeEach(async () => {
  vi.resetModules();
  analytics = await load();
});

afterEach(() => {
  vi.clearAllMocks();
  Object.assign(state, {
    shell: 'desktop',
    key: 'phc_test',
    host: 'https://us.i.posthog.com',
    shellVersion: '1.0.320',
    imported: 0,
  });
  for (const key of Object.keys(sdk.persisted)) delete sdk.persisted[key];
  sdk.instance.distinctId = 'anon-1';
});

async function started() {
  analytics.startDesktopPostHog();
  await vi.waitFor(() => expect(sdk.instance.init).toHaveBeenCalled());
}

/** Waits out a start that is expected to do nothing. */
async function settled() {
  await vi.dynamicImportSettled();
  await new Promise(resolve => setTimeout(resolve, 0));
}

describe('loading', () => {
  it.each(['web', 'mobile'] as const)('never imports the SDK in the %s build', async shell => {
    state.shell = shell;
    analytics.startDesktopPostHog();
    analytics.captureDesktopPageview();
    analytics.identifyDesktopUser('ada@example.com');
    await settled();
    expect(state.imported).toBe(0);
    expect(sdk.instance.init).not.toHaveBeenCalled();
  });

  it.each([
    ['key', { key: '' }],
    ['host', { host: undefined }],
  ])('never imports the SDK without a %s', async (_missing, env) => {
    Object.assign(state, env);
    analytics.startDesktopPostHog();
    await settled();
    expect(state.imported).toBe(0);
  });

  it('sends an event from before it loaded once it has', async () => {
    analytics.captureDesktopEvent('app_link_opened', { action: 'ai/playbook' });
    expect(sdk.instance.capture).not.toHaveBeenCalled();
    await started();
    expect(sdk.instance.capture.mock.calls.filter(([name]) => name === 'app_link_opened')).toEqual([
      ['app_link_opened', { action: 'ai/playbook' }],
    ]);
  });

  it('keeps no event for a client that never comes', async () => {
    state.key = '';
    analytics.captureDesktopEvent('app_link_opened', { action: 'before' });
    analytics.startDesktopPostHog();
    analytics.captureDesktopEvent('app_link_opened', { action: 'after' });
    state.key = 'phc_test';
    await started();
    analytics.captureDesktopEvent('app_link_opened', { action: 'started' });
    expect(sdk.instance.capture.mock.calls.filter(([name]) => name === 'app_link_opened')).toEqual([
      ['app_link_opened', { action: 'started' }],
    ]);
  });

  it('starts once, with the injected key and host', async () => {
    await started();
    analytics.startDesktopPostHog();
    await settled();
    expect(sdk.instance.init).toHaveBeenCalledTimes(1);
    expect(sdk.instance.init).toHaveBeenCalledWith(
      'phc_test',
      expect.objectContaining({ api_host: 'https://us.i.posthog.com' }),
    );
  });

  it('a failed load is reported and throws nothing', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    state.shellVersion = null;
    sdk.instance.init.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    analytics.startDesktopPostHog();
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
    expect(() => analytics.captureDesktopPageview()).not.toThrow();
    warn.mockRestore();
  });
});

describe('desktopPostHogConfig', () => {
  it('sends events only and lets no remote setting turn anything back on', async () => {
    const { moveToTenantOrigin } = await import('@/lib/posthog/desktop-tenant-urls');
    expect(analytics.desktopPostHogConfig('https://us.i.posthog.com')).toEqual({
      api_host: 'https://us.i.posthog.com',
      persistence: 'localStorage',
      person_profiles: 'identified_only',
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_dead_clicks: false,
      capture_heatmaps: false,
      capture_performance: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_external_dependency_loading: true,
      advanced_disable_flags: true,
      internal_or_test_user_hostname: null,
      before_send: moveToTenantOrigin,
    });
  });
});

describe('super properties and page views', () => {
  it('tags every event with the platform and the shell version', async () => {
    await started();
    expect(sdk.persisted).toEqual({ app_platform: 'desktop', app_version: '1.0.320' });
  });

  it("falls back to the bundle's version when the shell does not answer", async () => {
    state.shellVersion = null;
    await started();
    expect(sdk.persisted.app_version).toBe('1.0.319');
  });

  it('sends a page view asked for before the SDK loaded once it has, after the super properties', async () => {
    analytics.startDesktopPostHog();
    analytics.captureDesktopPageview();
    await vi.waitFor(() => expect(sdk.instance.capture).toHaveBeenCalledWith('$pageview'));
    expect(sdk.instance.capture).toHaveBeenCalledTimes(1);
    expect(sdk.instance.register.mock.invocationCallOrder[0]).toBeLessThan(
      sdk.instance.capture.mock.invocationCallOrder[0],
    );
  });

  it('sends each later page view at once', async () => {
    await started();
    analytics.captureDesktopPageview();
    analytics.captureDesktopPageview();
    expect(sdk.instance.capture).toHaveBeenCalledTimes(2);
  });

  it('a failing capture throws nothing into the app', async () => {
    await started();
    sdk.instance.capture.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect(() => analytics.captureDesktopPageview()).not.toThrow();
  });
});

describe('the person', () => {
  it('identifies by email, from the anonymous id, when the user resolved before the SDK loaded', async () => {
    analytics.identifyDesktopUser('ada@example.com');
    await started();
    expect(sdk.instance.reset).not.toHaveBeenCalled();
    expect(sdk.instance.identify).toHaveBeenCalledWith('ada@example.com', { email: 'ada@example.com' });
  });

  it('leaves the person alone when this install already identified them', async () => {
    sdk.instance.distinctId = 'ada@example.com';
    sdk.persisted.$user_state = 'identified';
    await started();
    analytics.identifyDesktopUser('ada@example.com');
    expect(sdk.instance.identify).not.toHaveBeenCalled();
    expect(sdk.instance.reset).not.toHaveBeenCalled();
  });

  it('starts a new anonymous id before identifying someone other than the person stored', async () => {
    sdk.instance.distinctId = 'grace@example.com';
    sdk.persisted.$user_state = 'identified';
    await started();
    analytics.identifyDesktopUser('ada@example.com');
    expect(sdk.instance.reset).toHaveBeenCalledTimes(1);
    expect(sdk.instance.reset.mock.invocationCallOrder[0]).toBeLessThan(
      sdk.instance.identify.mock.invocationCallOrder[0],
    );
    expect(sdk.persisted.app_platform).toBe('desktop');
  });

  it('resets on sign-out and keeps tagging events as desktop', async () => {
    await started();
    analytics.identifyDesktopUser('ada@example.com');
    analytics.resetDesktopUser();
    expect(sdk.instance.reset).toHaveBeenCalledTimes(1);
    expect(sdk.persisted).toEqual({ app_platform: 'desktop', app_version: '1.0.320' });
  });

  it('a sign-out reported before the SDK loaded resets the person it stored', async () => {
    sdk.persisted.$user_state = 'identified';
    analytics.resetDesktopUser();
    await started();
    expect(sdk.instance.reset).toHaveBeenCalledTimes(1);
  });

  it('does not reset an anonymous session', async () => {
    await started();
    analytics.resetDesktopUser();
    expect(sdk.instance.reset).not.toHaveBeenCalled();
  });

  it('does nothing for a user with no email', async () => {
    await started();
    analytics.identifyDesktopUser(undefined);
    expect(sdk.instance.identify).not.toHaveBeenCalled();
  });

  it('a failing identify throws nothing into the app', async () => {
    await started();
    sdk.instance.identify.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect(() => analytics.identifyDesktopUser('ada@example.com')).not.toThrow();
  });
});
