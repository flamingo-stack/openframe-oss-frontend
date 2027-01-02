/**
 * Product analytics in the desktop app: a bundled PostHog client that sends events only.
 *
 * The web gets PostHog from GTM (`posthog-events.ts`). The desktop app loads no GTM (CU-17tkuw6abhg):
 * the container brought session recording, surveys and ad pixels into the app's one long-lived page.
 * This client is PostHog's slim build that never loads a script (`module.slim.no-external`: no
 * recorder, surveys, heatmaps, feature flags or toolbar code), and the config turns the same features
 * off again, so swapping the entry point cannot bring them back unnoticed.
 *
 * Desktop only, and only when the shell injected a key. The web must never fetch the chunk: it has
 * PostHog through GTM, and two instances would count everything twice. The phone's store privacy
 * labels do not cover it either. The instance is never put on `window.posthog`, which the web-only
 * helpers read.
 */

import type { PostHogConfig, PostHogInterface } from 'posthog-js/dist/module.slim.no-external';
import { clientBundleVersion } from '@/lib/client-identity';
import { nativeShellVersion } from '@/lib/native-shell';
import { isDesktopShell } from '@/lib/platform';
import { moveToTenantOrigin } from '@/lib/posthog/desktop-tenant-urls';
import { runtimeEnv } from '@/lib/runtime-config';

/** The SDK's persisted identity state: `anonymous` or `identified`. */
const USER_STATE = '$user_state';

let started = false;
let client: PostHogInterface | undefined;
let superProperties: Record<string, string> = {};
/** The signed-in person's distinct id, `null` after a sign-out, `undefined` until the bridge reports either. */
let person: string | null | undefined;
let pageviewPending = false;
/** Events from before the client has loaded: a link that started the app is followed at once. */
let pendingEvents: { name: string; properties: object }[] = [];
/** This build has no analytics, or they failed to load: nothing is kept for a client that never comes. */
let unavailable = false;

function giveUp(): void {
  unavailable = true;
  pendingEvents = [];
}

export function desktopPostHogConfig(apiHost: string): Partial<PostHogConfig> {
  return {
    api_host: apiHost,
    // Cookies are unreliable on the `tauri://` origin.
    persistence: 'localStorage',
    person_profiles: 'identified_only',
    autocapture: false,
    // Sent by `captureDesktopPageview` instead.
    capture_pageview: false,
    capture_pageleave: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_external_dependency_loading: true,
    // No `/flags` and no remote config, so project settings cannot turn recording or surveys back on.
    advanced_disable_flags: true,
    // The macOS bundle's hostname is `localhost`, which the SDK would mark as an internal user (#769).
    internal_or_test_user_hostname: null,
    before_send: moveToTenantOrigin,
  };
}

/** `reset()` clears what `register` stored, so this runs after every reset as well as at start. */
function registerSuperProperties(instance: PostHogInterface): void {
  instance.register(superProperties);
}

function applyPerson(): void {
  if (!client || person === undefined) return;
  try {
    const identified = client.get_property(USER_STATE) === 'identified';
    if (person === null) {
      if (identified) {
        client.reset();
        registerSuperProperties(client);
      }
      return;
    }
    if (client.get_distinct_id() === person) return;
    // Someone else was identified on this install and their sign-out never reached here. Identifying
    // on top of them would neither merge nor start clean, so start a new anonymous id first.
    if (identified) {
      client.reset();
      registerSuperProperties(client);
    }
    client.identify(person, { email: person });
  } catch {
    // Analytics is best-effort.
  }
}

function capturePageview(): void {
  pageviewPending = false;
  try {
    client?.capture('$pageview');
  } catch {
    // Analytics is best-effort.
  }
}

/** Loads and starts the client. Idempotent; a no-op off the desktop shell or without a key. */
export function startDesktopPostHog(): void {
  if (started || !isDesktopShell()) return;
  const key = runtimeEnv.posthogKey();
  const host = runtimeEnv.posthogHost();
  if (!key || !host) {
    giveUp();
    return;
  }
  started = true;
  unavailable = false;
  void Promise.all([import('posthog-js/dist/module.slim.no-external'), nativeShellVersion()])
    .then(([{ default: posthog }, shellVersion]) => {
      superProperties = { app_platform: 'desktop', app_version: shellVersion ?? clientBundleVersion() };
      posthog.init(key, {
        ...desktopPostHogConfig(host),
        // Runs before anything is sent, so the first page view already carries all of it.
        loaded: instance => {
          client = instance;
          registerSuperProperties(instance);
          applyPerson();
          if (pageviewPending) capturePageview();
          for (const { name, properties } of pendingEvents) captureDesktopEvent(name, properties);
          pendingEvents = [];
        },
      });
    })
    .catch((error: unknown) => {
      giveUp();
      console.warn('[Desktop analytics] PostHog did not start:', error);
    });
}

/**
 * A page view. The SDK's own history tracking counts pathname changes only, and here a detail page
 * keeps its path and changes `?id=`, so `DesktopAnalytics` decides what a new page is. One that comes
 * before the client has loaded is sent when it does.
 */
export function captureDesktopPageview(): void {
  if (!started) return;
  if (client) capturePageview();
  else pageviewPending = true;
}

/** One product event; the app's version is on every one. Nothing outside the desktop app. */
export function captureDesktopEvent(name: string, properties: object): void {
  if (!isDesktopShell() || unavailable) return;
  if (!client) {
    pendingEvents.push({ name, properties });
    return;
  }
  try {
    client.capture(name, { ...properties });
  } catch {
    // Analytics is best-effort.
  }
}

/**
 * The person behind the next events. The distinct id is the email: what the web's GTM PostHog tag
 * identifies by (`pushIdentify`), so the same person's web and desktop activity is one person.
 */
export function identifyDesktopUser(email: string | undefined): void {
  if (!isDesktopShell() || !email) return;
  person = email;
  applyPerson();
}

/** Signed out: the next events are a new anonymous person's. */
export function resetDesktopUser(): void {
  if (!isDesktopShell()) return;
  person = null;
  applyPerson();
}
