# Data fetching: strategy, gateway requests, REST, legacy GraphQL, toasts

> Moved verbatim from `apps/web/CLAUDE.md`; not loaded automatically. Paths and commands are relative to
> `apps/web/`. A rule here that also has a short form in `apps/web/CLAUDE.md` ("Rules every change follows")
> changes together with it.
>
> Sections: "Data Fetching Strategy", "REST Fetching with TanStack React Query", "Legacy GraphQL Usage (do not extend)", "API Error Handling with useToast".

### Data Fetching Strategy

The app is **gradually migrating GraphQL data fetching to react-relay**. The rules:

1. **New GraphQL code against `/api/graphql` → react-relay.** Queries, fragments, mutations, pagination — all through Relay.
2. **REST APIs → `@tanstack/react-query`** with `apiClient` (this is not changing).
3. **Legacy GraphQL** (raw POST through `apiClient` or react-query wrappers) still exists — leave it working, but migrate it to Relay when touching it substantially. Do not add new code in that style.
4. **Exception — the `/chat/graphql` domain (tickets, mingo, AI settings)**: it talks to the saas-ai-agent service whose schema is NOT in `schema.graphql`, so it stays on raw-POST permanently. Extending raw-POST there is correct, not a violation. The same holds for the auth server's one query on `/sas/graphql` (`authErrorMessage`, read by `/auth/error` through `authApiClient.authErrorMessage`): a different service, a different schema, pre-authentication.
5. No Apollo Client anywhere.

**Every first-party request to the tenant gateway carries `X-OpenFrame-Client`** (format and the backend-agreed
contract in `src/lib/client-identity.ts`), so the backend can tell which frozen shell bundles are still
live before a schema field is removed. `apiClient`, Relay, the upload helpers and the embedded chat already add it; a
new raw `fetch` to the gateway spreads `clientIdentityHeaders()`. Never send it to the shared auth host (it would
make CORS-simple login calls preflight), presigned storage URLs, or third parties, nor to a gateway URL that redirects to storage (`fetchRecordingBytes`: the header
would follow the redirect and force a preflight). The bundle version is inlined
at build time from `OPENFRAME_BUNDLE_VERSION` (`next.config.mjs`) — the Docker build gets it as a build-arg.
The gateway answers a mobile bundle below the policy's `minBundleVersion` with **426**, and every place that sends the
header handles it (`src/lib/version-check.ts`): bail out with `UpdateRequiredError` while `isUpdateRequired()`, and run
`noteUpgradeRequired(response)` *before* any 401 → refresh → logout branch. That flips the app into the blocking
"Update required" screen (`AppUpdateGate` in the root layout) and keeps the request off every retry path.
The same places feed **session health** (`src/lib/session-health.ts`), right after the 426 check: bail out with
`SessionGoneError` while `isSessionGone()`, and run `noteGatewayResponse(response)` on tenant-gateway answers only. A
`text/html` 410 is the shared gateway's deleted-tenant page and shows the "Workspace deleted" screen; a JSON 410 is a
service's own answer and goes back to the caller. A 401 that survives a successful refresh pauses the session, except
on the tool proxies (`/tools/*`), where a 401 is the tool's own answer.
**A 403 never signs anyone out, with one exception**: `TENANT_MISMATCH` (`isTenantMismatch`, `src/lib/session-health.ts`),
the gateway's answer to a browser signed in to another tenant, whose session cookie reaches every tenant. On `/api/me` it
means "not signed in here" (`use-auth-session.ts`); on any other request `apiClient` and Relay ask `/api/me` again. That
other session is alive: never refresh it, end it or clear its cookies.
**A query that polls the gateway** uses `sessionRetry` + a gated `refetchInterval` (`sessionInterval`, or
`sessionPollsAllowed()` first in an interval function) **and** `meta: sessionPollMeta` (`src/lib/session-poll.ts`):
without the meta it stops on a pause and never restarts.
**A request the backend refused** (RBAC, `FORBIDDEN`) is asked once: the client's default `retry` (`src/lib/query-client.ts`)
and `sessionRetry` stop at `isAccessRefusal(error)`; a query with a count of its own takes `retry: retryUnlessRefused(n)`
(`src/lib/access.ts`), never a bare number. That needs the error to keep its code, so a raw-POST read takes its answer
through `extractGraphQlData` (`tickets/utils/graphql.ts`), never `throw new Error(errors[0].message)`; a new one joins
`src/lib/refused-reads.test.tsx`. Where the UI already knows the person lacks the permission (`usePermissionGate`), do not
ask at all. A read made by hand (`queryClient.fetchQuery`) is one try unless it passes a `retry`.

**Every request goes out BELOW `SubscriptionGuard`.** The guard (`src/app/components/subscription-lock/subscription-guard.tsx`) wraps the whole app tree in `app-layout.tsx`, and the network gate it feeds (`src/lib/subscription-gate.ts`) holds app *queries* until the subscription answers (at most 10 s, then it opens) and while it locks. **Mutations bypass that gate by design** — they are user actions, and the paywall's own are what a locked workspace needs (`useMutation` takes no `cacheConfig`, so there is no per-call opt-out either). So a mutation fired by a timer/effect rather than by a click goes straight out on a locked workspace and fails on every interval — which `recordPresence` did, once every ten seconds behind the lock screen.

Rules for anything automatic (heartbeats, registrations, telemetry, hydrators):
- Mount it **under** `SubscriptionGuard` — do not add siblings beside it in `AppLayoutInner`.
- Gate it on `useSubscriptionOpen()` (from `subscription-guard.tsx`): `false` until the answer lands, `false` while locked. It fails closed and `console.error`s in dev when there is no guard above it, so a component mounted in the wrong place says so instead of silently spamming the API.
- `useSubscriptionLock()` is the *other* hook — `{ status, isLocked, isResolved }` for UI that renders differently when locked. It falls back to unlocked with no guard above; do not use it to decide whether to send traffic.

### REST Fetching with TanStack React Query

REST (non-GraphQL) server state uses `@tanstack/react-query` with `apiClient`.

**Query pattern:**
```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { apiClient } from '@/lib/api-client';

// Define query keys
export const devicesQueryKeys = {
  all: ['devices'] as const,
  detail: (id: string) => ['devices', id] as const,
};

// Query hook
export function useDevices() {
  return useQuery({
    queryKey: devicesQueryKeys.all,
    queryFn: async () => {
      const response = await apiClient.get('/api/devices');
      if (!response.ok) throw new Error(response.error || 'Failed to fetch devices');
      return response.data;
    },
  });
}

// Mutation hook with toast feedback
export function useDeleteDevice() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (deviceId: string) => {
      const response = await apiClient.delete(`/api/devices/${deviceId}`);
      if (!response.ok) throw new Error(response.error || 'Failed to delete device');
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: devicesQueryKeys.all });
      toast({ title: 'Success', description: 'Device deleted', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to delete device',
        variant: 'destructive',
      });
    },
  });
}
```

**QueryClient configuration** (`makeQueryClient` in `src/lib/query-client.ts`):
```typescript
new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,          // 1 minute
      refetchOnWindowFocus: false,
    },
  },
});
```

### Legacy GraphQL Usage (do not extend)

Older code sends GraphQL queries as raw POST requests through `apiClient`:
```typescript
const response = await apiClient.post('/api/graphql', {
  query: GET_DEVICES_QUERY,
  variables: { limit: 20, cursor: null },
});
```
This style is being migrated to react-relay. Don't write new code like this; when substantially reworking a feature that uses it, migrate it to Relay. The exception is the `/chat/graphql` domain (tickets/mingo/AI settings) — permanently raw-POST, see Data Fetching Strategy.

The GraphQL endpoint is determined at runtime: `${NEXT_PUBLIC_TENANT_HOST_URL || window.location.origin}/api/graphql` (the Relay environment resolves the same endpoint); with the `graphql-router` flag on, both use `/api/router/graphql`.

### API Error Handling with useToast

**MANDATORY:** All API operations must provide user feedback via `useToast`:

```typescript
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';

// In mutations — use onSuccess/onError callbacks
const mutation = useMutation({
  mutationFn: someApiCall,
  onSuccess: () => {
    toast({ title: 'Success', description: 'Operation completed', variant: 'success' });
  },
  onError: (err) => {
    toast({
      title: 'Error',
      description: err instanceof Error ? err.message : 'Operation failed',
      variant: 'destructive',
    });
  },
});
```

Use `src/lib/handle-api-error.ts` for reusable error extraction:
```typescript
import { handleApiError, getErrorMessage } from '@/lib/handle-api-error';
```
