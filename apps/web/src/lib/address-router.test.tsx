/**
 * The router the app gives the core library: a filter whose address the gateway would refuse is written by the browser
 * itself, everything else goes through Next's router. Over the library's real `useApiParams` and the real registration.
 */

import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { defineParamSchema } from '@flamingo-stack/openframe-frontend-core/utils';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAddressRouter } from '@/lib/address-router';
import '@/lib/register-embed-shims';

/** Next's side: a router that only records what it was asked, and native history writes that reach `useSearchParams`. */
const env = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
    notify: () => {
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react');
  return {
    useRouter: () => env.router,
    usePathname: () => window.location.pathname,
    useSearchParams: () => {
      const read = () => window.location.search;
      const search = useSyncExternalStore(env.subscribe, read, read);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
    useParams: () => ({}),
    redirect: vi.fn(),
    permanentRedirect: vi.fn(),
    notFound: vi.fn(),
  };
});

const SCHEMA = defineParamSchema({
  action: { type: 'array', default: [] },
  search: { type: 'string', default: '' },
});
/** As many as Select All picks in the audit log's Action filter. */
const EVERY_ACTION = Array.from({ length: 249 }, (_, i) => `SOME_AUDITED_ACTION_${i}`);

type Params = ReturnType<typeof useApiParams<typeof SCHEMA>>;
const drawn = vi.fn<(params: Params) => void>();
function List() {
  drawn(useApiParams(SCHEMA));
  return null;
}
/** The list's params as its last render read them. */
const latest = () => {
  const last = drawn.mock.lastCall;
  if (!last) throw new Error('nothing drawn yet');
  return last[0];
};

let container: HTMLDivElement;
let root: Root;
const nativePush = vi.spyOn(window.history, 'pushState');
const nativeReplace = vi.spyOn(window.history, 'replaceState');

async function open(address: string) {
  window.history.replaceState(null, '', address);
  await act(async () => root.render(<List />));
  nativePush.mockClear();
  nativeReplace.mockClear();
}

async function write(change: () => void) {
  await act(async () => {
    change();
    env.notify();
  });
}

/** How many addresses Next's router was asked for. */
const routed = () => env.router.push.mock.calls.length + env.router.replace.mock.calls.length;

/** A search text that makes `/logs-page/?search=…` exactly this long. */
const searchForAddressOf = (length: number) => 'a'.repeat(length - '/logs-page/?search='.length);

beforeEach(() => {
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

/** Every router the hook has given out: one, while Next's own stays the same. */
const held = vi.fn<(router: ReturnType<typeof useAddressRouter>) => void>();
function Router() {
  const router = useAddressRouter();
  useEffect(() => {
    held(router);
  }, [router]);
  return null;
}

describe('a filter in the address', () => {
  it('is applied without asking the server for the page when Select All makes the address too long', async () => {
    await open('/logs-page/?tab=audit');

    await write(() => latest().setParams({ action: EVERY_ACTION }));

    expect(env.router.push).not.toHaveBeenCalled();
    expect(env.router.replace).not.toHaveBeenCalled();
    expect(latest().params.action).toEqual(EVERY_ACTION);
    expect(new URLSearchParams(window.location.search).get('tab')).toBe('audit');
    expect(window.location.pathname).toBe('/logs-page/');
  });

  it('goes through the router while the address is short', async () => {
    await open('/logs-page/?tab=audit');

    await write(() => latest().setParams({ action: EVERY_ACTION.slice(0, 3) }));

    expect(routed()).toBe(1);
    expect(nativePush).not.toHaveBeenCalled();
    expect(nativeReplace).not.toHaveBeenCalled();
  });

  it('goes back through the router once a long filter is cleared', async () => {
    await open('/logs-page/?tab=audit');
    await write(() => latest().setParams({ action: EVERY_ACTION }));

    await write(() => latest().setParams({ action: [] }));

    const calls = [...env.router.push.mock.calls, ...env.router.replace.mock.calls];
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).not.toContain('action=');
  });

  it('turns to the browser one character over the limit, not at it', async () => {
    await open('/logs-page/');

    await write(() => latest().setParam('search', searchForAddressOf(4000)));
    expect(routed()).toBe(1);

    await write(() => latest().setParam('search', searchForAddressOf(4001)));
    expect(routed()).toBe(1);
    expect(window.location.search).toBe(`?search=${searchForAddressOf(4001)}`);
  });
});

describe('useAddressRouter', () => {
  const LONG = `?tab=affected&action=${'A'.repeat(5000)}`;

  async function router() {
    window.history.replaceState(null, '', '/incidents/details/?id=1');
    await act(async () => root.render(<Router />));
    nativePush.mockClear();
    nativeReplace.mockClear();
    return held.mock.calls[0][0];
  }

  it('keeps a push a new entry and a replace the same one', async () => {
    const { push, replace } = await router();
    const before = window.history.length;

    replace(`/incidents/details/${LONG}`);
    expect(window.history.length).toBe(before);
    expect(nativeReplace).toHaveBeenCalledTimes(1);

    push(LONG);
    expect(window.history.length).toBe(before + 1);
    expect(nativePush).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe(LONG);
    expect(routed()).toBe(0);
  });

  it('leaves the address of another page to the router, however long', async () => {
    const { push } = await router();

    push(`/logs-page/${LONG}`, { scroll: false });

    expect(env.router.push).toHaveBeenCalledExactlyOnceWith(`/logs-page/${LONG}`, { scroll: false });
    expect(window.location.pathname).toBe('/incidents/details/');
  });

  it('is the same object on every render', async () => {
    await router();
    await act(async () => root.render(<Router />));

    expect(held).toHaveBeenCalledTimes(1);
  });
});
