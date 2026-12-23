'use client';

import { type FetchQueryOptions, isServer, onlineManager, QueryClient, type QueryKey } from '@tanstack/react-query';
import { retryUnlessRefused } from './access';
import { subscribeConnectivity } from './connectivity';

/**
 * Point `onlineManager` at the real connectivity signal instead of the window
 * `online`/`offline` events it uses by default.
 *
 * Those events lag badly in WKWebView (measurements in `connectivity.ts`), and
 * `onlineManager` is what decides when a paused query may resume — so on the
 * mobile shell a connectivity blip left the whole app paused long after the
 * network was back. Nothing else about the pause/resume machinery needed
 * changing: once the signal arrives, paused queries resume within ~500ms and
 * `refetchOnReconnect` does the rest. That is why `networkMode` is deliberately
 * left at its default.
 *
 * Module scope, once. `setEventListener` invokes the setup immediately and keeps
 * its return as the cleanup, so `subscribeConnectivity` must (and does) return
 * synchronously. The `window` guard lives inside `subscribeConnectivity`, which
 * no-ops during a server render.
 */
onlineManager.setEventListener(setOnline => subscribeConnectivity(setOnline));

/** React Query's own default, which `retry` below replaces: three in the browser, none in a server render. */
const DEFAULT_RETRIES = isServer ? 0 : 3;

/**
 * A read made by hand (`fetchQuery`, and `prefetchQuery` and `ensureQueryData` through it) is one try unless it asks
 * for more. That is React Query's own rule, but it holds only while the client has no default `retry`: with one, a
 * failed read before a save would wait through three retries.
 */
class AppQueryClient extends QueryClient {
  override fetchQuery<
    TQueryFnData = unknown,
    TError = Error,
    TData = TQueryFnData,
    TQueryKey extends QueryKey = QueryKey,
    TPageParam = never,
  >(options: FetchQueryOptions<TQueryFnData, TError, TData, TQueryKey, TPageParam>): Promise<TData> {
    return super.fetchQuery({ ...options, retry: options.retry ?? false });
  }
}

/**
 * The app's single React Query client, reachable from outside the component
 * tree.
 *
 * It used to live in a `useState` inside `QueryClientProvider`, which made it
 * unreachable from `lib/` — and `forceLogout` is in `lib/`. So a forced sign-out
 * cleared the auth STORE but left the `['auth','session']` query reporting the
 * old, authenticated `/me`, and the app ran on two contradictory ideas of who was
 * signed in. In saas-tenant mode, where `forceLogout` deliberately does not
 * reload the page, that state was permanent: the shell kept `sessionReady` true
 * off the stale query while the stores it had just reset stayed empty, which is
 * what left the sidebar and header in their skeleton forever (see
 * `force-logout.ts` and the chrome fail-open in `components/app-layout.tsx`).
 *
 * Owning it here instead lets the sign-out path settle the session query in the
 * same breath as the stores.
 */
function makeQueryClient(): QueryClient {
  return new AppQueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 1000,
        refetchOnWindowFocus: false,
        // A refusal (RBAC) stays one, and the retries held the page on its skeleton for up to 18 seconds before it
        // could say so.
        retry: retryUnlessRefused(DEFAULT_RETRIES),
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

/**
 * The browser's client — created once, shared by the provider and by any
 * non-React caller that needs to settle a query (see `force-logout.ts`).
 *
 * A fresh client per server render on purpose: a module-level singleton would be
 * shared across concurrent requests in the Node process, so one user's cached
 * `/me` could be handed to the next. The provider seeds `useState` from this, so
 * the browser still gets exactly one client for the life of the tab.
 */
export function getQueryClient(): QueryClient {
  if (typeof window === 'undefined') return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
