/* oxlint-disable no-new-func -- The test runs the script the root layout puts into <head> the way a browser does. The
 * source is our own constant. */
/** What a landing page may draw before the setup answer: the `<head>` mark, and the hook that takes over from it. */

import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/(auth)/auth/stores/auth-store';
import { landingPaths } from '@/app/components/app-shell-chrome';
import { AUTH_STORAGE_KEY } from '@/lib/super-user-seed';
import { useSetupDone } from '../hooks/use-setup-done';
import { SETUP_UNKNOWN_SEED_ATTRIBUTE, setupUnknownSeedScript, storeSetupDone } from './setup-done';

const mode = vi.hoisted(() => ({ saas: true }));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isSaasTenantMode: () => mode.saas,
}));

const marked = () => document.documentElement.hasAttribute(SETUP_UNKNOWN_SEED_ATTRIBUTE);

const LANDING = ['/dashboard', '/mingo', '/onboarding'];

function seed(path: string, userId?: string, paths = LANDING): boolean {
  window.history.replaceState(null, '', path);
  if (userId) window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ state: { user: { id: userId } } }));
  // The script is ours, built from constants: what runs in `<head>` runs here.
  new Function(setupUnknownSeedScript(paths))();
  return marked();
}

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute(SETUP_UNKNOWN_SEED_ATTRIBUTE);
  useAuthStore.setState({ user: null });
  window.history.replaceState(null, '', '/');
});

describe('setupUnknownSeedScript', () => {
  it.each(['/mingo/', '/mingo', '/dashboard/', '/onboarding/'])('hides %s for a user it does not know', path => {
    expect(seed(path, 'u-1')).toBe(true);
  });

  it('hides nothing for a user past the setup, but does for another user of the device', () => {
    storeSetupDone('u-1', true);
    expect(seed('/mingo/', 'u-1')).toBe(false);
    expect(seed('/mingo/', 'u-2')).toBe(true);
  });

  it.each(['/devices/', '/mingo/chat/', '/setup/', '/'])('hides nothing on %s', path => {
    expect(seed(path, 'u-1')).toBe(false);
  });
});

describe('landingPaths', () => {
  it.each([true, false])('has /onboarding on a SaaS tenant only (saas: %s), and the script follows it', saas => {
    mode.saas = saas;
    expect(landingPaths()).toEqual(saas ? LANDING : ['/dashboard', '/mingo']);
    expect(seed('/onboarding/', 'u-1', landingPaths())).toBe(saas);
  });
});

describe('useSetupDone', () => {
  const seen: (boolean | null)[] = [];
  function Probe() {
    const done = useSetupDone();
    seen.push(done);
    return <p>{String(done)}</p>;
  }

  it.each([true, false])('hydrates as the server drew it, then answers %s and lifts the mark', done => {
    seen.length = 0;
    const container = document.createElement('div');
    container.innerHTML = renderToString(<Probe />);
    expect(container.textContent).toBe('null');
    useAuthStore.setState({ user: { id: 'u-1', email: 'u@example.com' } });
    storeSetupDone('u-1', done);
    document.documentElement.setAttribute(SETUP_UNKNOWN_SEED_ATTRIBUTE, '');

    let root: Root | undefined;
    act(() => {
      root = hydrateRoot(container, <Probe />);
    });
    expect(container.textContent).toBe(String(done));
    expect(new Set(seen)).toEqual(new Set([null, done]));
    expect(marked()).toBe(false);
    act(() => root?.unmount());
  });
});
