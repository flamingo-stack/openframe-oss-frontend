# Chat Identity Hooks

The Chat Identity Hooks module provides a client-side capability surface for the current chat session. It resolves the server's authentication tier, identity source, attachment eligibility, and display identity without requiring the user to send a chat message first.

The module is implemented in the OpenFrame Frontend Core library and is consumed at runtime by applications in this repository. Its source is [`use-chat-identity.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-chat-identity.ts).

## Purpose and Scope

Chat Identity Hooks supports UI decisions that depend on chat identity, including:

- Showing or hiding attachment controls.
- Gating ticket or drawer experiences.
- Rendering a greeting using the server-resolved first name.
- Distinguishing session, bearer act-as, and anonymous access.
- Sharing one identity resolution across independent React subtrees when an embed needs it.

The hook deliberately does not implement authentication, persist identity, or maintain a client query cache. The server remains the source of truth for both identity and attachment eligibility.

## Architecture Overview

The module has two public entry points and one internal resolver:

- `useChatIdentity` is the default consumer API. Without a provider, it resolves identity for the component that calls it.
- `ChatIdentityProvider` is an opt-in context provider for a subtree containing independent surfaces that should share one resolution.
- `useResolveChatIdentity` performs the actual request and state management. It is internal and is used by both public APIs.

```mermaid
flowchart TD
    Runtime["Chat Runtime Context"] --> Resolver["Identity Resolver"]
    AuthStorage["Embed Proxy Auth Storage"] --> Resolver
    Resolver --> IdentityEndpoint["Host Identity Endpoint"]
    Resolver --> Hook["useChatIdentity"]
    Resolver --> Provider["ChatIdentityProvider"]
    Provider --> Context["Shared Identity Context"]
    Context --> Consumers["Chat UI Consumers"]
    Hook --> Consumers
```

The resolver reads the endpoint from the required chat runtime and reads the proxy credential email from embed authentication storage. The email is part of the request key so a credential change causes a fresh resolution.

## Package and Runtime Boundary

The implementation belongs to the upstream `@flamingo-stack/openframe-frontend-core` package. This repository's web applications run the library code rather than reimplementing the identity behavior locally.

At runtime, the hook calls the host identity route. The documented default is `/api/auth/identity`; an embedded host can override it with `runtime.endpoints.identityUrl`. The endpoint is expected to apply the same three-tier `requireChatAuth` chain used by chat itself.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Hook["Chat Identity Hooks"]
    Hook --> Runtime["Chat Runtime Configuration"]
    Runtime --> Endpoint["Configured Identity Endpoint"]
    Endpoint --> Response["Chat Identity Response"]
```

## Public Components

### `ChatIdentityResponse`

`ChatIdentityResponse` describes the wire-shaped identity payload returned by the host endpoint.

| Field | Type | Meaning |
| --- | --- | --- |
| `authTier` | `'session' \| 'bearer-act-as' \| 'anon'` | Authentication tier resolved by the server. |
| `source` | `string \| null` | Identity source associated with the request. |
| `attachmentsEnabled` | `boolean` | Server-computed permission for chat attachments. |
| `user` | object or `null` | Server-resolved display identity; `null` for anonymous access. |

The `user` object contains `name` and `email`, plus optional `firstName`, `lastName`, and `avatarUrl` fields. Optional or null values must be treated as absent. Consumers should not invent placeholder values or render an empty identity line.

The server validates avatar URLs as HTTPS URLs. The client should display the returned value rather than deriving identity from embed configuration.

### `ChatIdentitySurface`

`ChatIdentitySurface` extends `ChatIdentityResponse` with `isLoading`:

| Field | Type | Meaning |
| --- | --- | --- |
| `isLoading` | `boolean` | Whether the enabled resolver has an unanswered request for its current request key. |

The hook never throws for an identity request failure. It returns anonymous defaults instead, allowing consumers to render a safe anonymous state synchronously.

### `useChatIdentity`

```typescript
function useChatIdentity(enabled?: boolean): ChatIdentitySurface
```

The optional `enabled` argument defaults to `true`.

- When `enabled` is `true` and no provider is present, the hook fetches identity.
- When `enabled` is `false` and no provider is present, the hook returns anonymous defaults and issues no request.
- When a `ChatIdentityProvider` is present, the hook returns the provider value and does not issue a duplicate request. Its local resolver is still invoked in accordance with the Rules of Hooks, but its fetch is disabled.

### `ChatIdentityProvider`

```typescript
function ChatIdentityProvider(props: {
  children: ReactNode;
  enabled?: boolean;
}): ReactElement
```

The provider resolves identity once for its React subtree and exposes the result to every nested `useChatIdentity` call. Its `enabled` property defaults to `true`.

Set `enabled` to `false` when the provider is mounted before the chat is needed, such as in a persistent application shell. In that state it supplies anonymous defaults and does not call the identity endpoint. Enable it when the host opts into identity resolution, for example when the chat drawer first opens.

The provider must be mounted inside `ChatRuntimeContext.Provider`, because the resolver reads `runtime.endpoints.identityUrl`.

## Identity Resolution Flow

```mermaid
sequenceDiagram
    participant Consumer as Chat Consumer
    participant Hook as useChatIdentity
    participant Resolver as Identity Resolver
    participant Runtime as Chat Runtime
    participant Host as Identity Endpoint

    Consumer->>Hook: Request identity surface
    Hook->>Runtime: Read identityUrl
    Hook->>Resolver: Resolve with enabled state
    Resolver->>Host: Fetch configured identity endpoint
    Host-->>Resolver: Identity response or HTTP failure
    Resolver-->>Hook: Data and isLoading
    Hook-->>Consumer: ChatIdentitySurface
```

The resolver builds a request key from the configured URL and the current embed proxy email. When the key changes, the current data is treated as anonymous until the new request is answered. This prevents the previous user's identity from being displayed during credential rotation.

## Attachment Eligibility

`attachmentsEnabled` is intentionally supplied by the server. Consumers must use this field directly rather than recomputing it from `authTier` and `source`.

The documented server rule is:

- The authentication tier must not be `anon`.
- The source must be self-scoped according to the server's `isSelfScopedSource` rule.

The client receives only the resulting boolean. Keeping this decision server-side prevents different UI surfaces from applying inconsistent authorization logic.

```mermaid
flowchart TD
    Request["Identity Request"] --> Auth["Server Auth Chain"]
    Auth --> Tier["Resolve Auth Tier"]
    Tier --> Source["Resolve Identity Source"]
    Source --> Attachments["Compute Attachment Eligibility"]
    Attachments --> Payload["Return attachmentsEnabled"]
    Payload --> UI["Gate Attachment UI"]
```

## Loading, Failure, and Cancellation Behavior

The resolver uses plain React state and an effect. It does not use a client-side cache.

### Initial Loading

For an enabled standalone consumer, `isLoading` is true when the current request key has not yet received an answer. The data fields simultaneously expose anonymous defaults, so a consumer can render a safe fallback while showing a loading indicator.

A disabled resolver is never loading. It has no active request and returns anonymous defaults.

### HTTP and Fetch Failures

If the response is not successful, the resolver records anonymous defaults as the answer. Other fetch failures are logged with a warning and also resolve to anonymous defaults. This ensures that `isLoading` does not remain true indefinitely after a failed request.

### Abort and Unmount

Each request uses an `AbortController`. Cleanup marks the request as cancelled and aborts it. Abort failures caused by cleanup are ignored; late responses from cancelled requests cannot update state.

### Credential Rotation

The resolver reads the proxy-auth email during render. When that email changes, the request key changes and the effect starts a new request. Until the new response arrives, the resolver exposes anonymous defaults rather than the previous identity.

## Data-Flow Patterns

### Prop Drilling from a Gated Parent

The preferred pattern is to resolve identity in a parent that already gates the relevant surface, then pass the result to children. This avoids multiple requests and keeps identity ownership explicit.

```typescript
function ParentSurface() {
  const identity = useChatIdentity();

  if (!identity.user?.email) {
    return null;
  }

  return createElement(ChildSurface, { identity });
}
```

A child should use the already-resolved value when its parent owns the gate. It should not independently refetch the same identity.

### Provider for Independent Subtrees

Use the provider when surfaces cannot share identity through props, such as a persistent chat widget in an application shell and a ticket surface in a router outlet.

```typescript
function EmbedRoot({ children }: { children: ReactNode }) {
  return createElement(
    ChatIdentityProvider,
    { enabled: true },
    children,
  );
}

function ChatSurface() {
  const identity = useChatIdentity();
  return createElement(ChatGreeting, { identity });
}
```

The provider is not a persistent cache. It is a lifted `useState` and `useEffect` resolution for one subtree. It refetches when the configured endpoint or proxy credential email changes.

### Conditional Consumer

A consumer that is mounted unconditionally but only matters behind a feature flag can disable its own resolution.

```typescript
function OptionalTicketSurface({ enabled }: { enabled: boolean }) {
  const identity = useChatIdentity(enabled);

  if (!enabled || !identity.user?.email) {
    return null;
  }

  return createElement(TicketSurface, { identity });
}
```

If a provider is present above this component, the provider controls whether a request is made. The consumer's `enabled` value does not override an already-provided identity resolution.

## Consumer Responsibilities

Consumers should:

1. Treat `user === null` as anonymous identity.
2. Treat missing optional user fields as absent and omit the affected UI line.
3. Use `attachmentsEnabled` directly for attachment controls.
4. Use `isLoading` only for presentation such as skeletons or deferred controls.
5. Avoid passing user identity into runtime configuration; the server-resolved identity is authoritative.
6. Prefer prop drilling from an existing gated parent.
7. Use `ChatIdentityProvider` only when independent subtrees need one shared resolution.
8. Mount the provider inside the chat runtime context.

Consumers should not:

- Combine `authTier` and `source` to calculate attachment permissions.
- Add a TanStack Query or other client cache around this hook.
- Display the previous user's identity while a credential-rotation request is pending.
- Substitute placeholder names for missing identity fields.
- Assume a failed request throws an exception.

## State Model

```mermaid
stateDiagram-v2
    [*] --> Anonymous
    Anonymous --> Loading: "enabled request starts"
    Loading --> Resolved: "successful response"
    Loading --> Anonymous: "failure or non-success response"
    Resolved --> Loading: "URL or proxy email changes"
    Resolved --> Anonymous: "provider disabled"
    Loading --> Anonymous: "provider disabled or cleanup"
```

The anonymous state is both the safe initial state and the failure state. A successful response may still describe an anonymous session; the `authTier` and `user` fields identify that case explicitly.

## Integration Checklist

Before integrating Chat Identity Hooks into a surface:

- Confirm the component is rendered below the chat runtime provider.
- Decide whether identity should be passed from a gated parent or shared through `ChatIdentityProvider`.
- Set `enabled` to `false` when an always-mounted surface should not resolve identity yet.
- Gate protected UI using the resolved fields, especially `user?.email` where an authenticated identity is required.
- Use `attachmentsEnabled` as the sole client-side attachment gate.
- Render a loading state only when useful; anonymous defaults remain valid during loading.
- Test endpoint failure, request cancellation, missing optional user fields, and proxy credential rotation.

## Operational Characteristics

| Concern | Behavior |
| --- | --- |
| Request method | Fetches the configured identity URL through `embedAuthedFetch`. |
| Default endpoint | `/api/auth/identity`. |
| Endpoint override | `runtime.endpoints.identityUrl`. |
| Client cache | None. |
| Shared resolution | Available through `ChatIdentityProvider`. |
| Failure behavior | Warn, then resolve to anonymous defaults. |
| Stale response protection | Cancellation flag plus `AbortController`. |
| Credential-change detection | Proxy email is folded into the request key. |
| Authorization source | Server identity endpoint and server-computed fields. |

## Source Reference

The implementation and inline behavioral contract are maintained in [`use-chat-identity.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/hooks/use-chat-identity.ts).
