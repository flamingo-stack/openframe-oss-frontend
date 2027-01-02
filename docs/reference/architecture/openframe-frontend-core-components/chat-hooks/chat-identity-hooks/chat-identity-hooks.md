# Chat Identity Hooks

The Chat Identity Hooks module provides the client-side identity capability used by embedded chat surfaces. It resolves the current chat session's authentication tier, identity source, attachment permission, and display identity without requiring the user to send a chat message first.

The module is implemented by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its source implementation is [`use-chat-identity.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-chat-identity.ts).

## Responsibilities

The module has four related responsibilities:

- Resolve the identity endpoint configured by the host runtime.
- Expose a stable response shape for anonymous, session-authenticated, and bearer-act-as sessions.
- Derive whether chat attachments are enabled from server-provided authorization state.
- Share one in-flight resolution across independent chat surfaces when an optional provider is mounted.

It deliberately does not implement authentication, persist identity data, or cache responses in a client query cache. The server remains the source of truth for the identity tier and display identity.

## Module Architecture

```mermaid
flowchart TD
    HostApp["Host Application"] --> Runtime["Chat Runtime Context"]
    Runtime --> Hook["useChatIdentity"]
    Runtime --> Provider["ChatIdentityProvider"]
    Hook --> Resolver["Identity Resolver"]
    Provider --> Resolver
    Resolver --> ProxyAuth["Embed Proxy Auth Storage"]
    Resolver --> Fetch["Authenticated Embed Fetch"]
    Fetch --> IdentityEndpoint["Configured Identity Endpoint"]
    IdentityEndpoint --> Response["Chat Identity Response"]
    Response --> Surface["Chat Identity Surface"]
    Surface --> ChatUI["Chat and Ticket UI"]
```

The hook and provider use the same internal resolver. The standalone hook resolves independently by default. The provider lifts that resolution into React context so separate descendants can consume one result without issuing duplicate requests.

## Core Components

### `ChatIdentityResponse`

`ChatIdentityResponse` describes the wire-compatible response returned by the host identity route:

| Field | Type | Meaning |
| --- | --- | --- |
| `authTier` | `session \| bearer-act-as \| anon` | The authentication tier resolved by the server. |
| `source` | `string \| null` | The identity source associated with the current request. |
| `attachmentsEnabled` | `boolean` | Server-derived permission for chat attachments. |
| `user` | object \| `null` | Server-resolved display identity, or `null` for anonymous sessions. |

The `user` object contains `name` and `email`, plus optional `firstName`, `lastName`, and `avatarUrl` fields. Every sub-field may be absent or `null`. Consumers should render missing values as empty values and omit UI lines that depend on them; they should not invent placeholder identity data.

`avatarUrl` is expected to be validated as an HTTPS URL by the server. The hook does not reimplement that server-side validation.

### `ChatIdentitySurface`

`ChatIdentitySurface` extends `ChatIdentityResponse` with `isLoading`:

- `isLoading` is `true` while the enabled resolver has no answer for its current request.
- A failed request resolves to anonymous defaults rather than leaving the hook permanently loading.
- A disabled resolver returns anonymous defaults and does not make a request.

This shape lets consumers render synchronously and gate optional UI without handling rejected promises or thrown identity errors.

### `ChatIdentityProvider`

`ChatIdentityProvider` is an opt-in context provider. It accepts `children` and an optional `enabled` flag, which defaults to `true`.

Mount it inside the chat runtime provider and near the embed root when independent React subtrees need the same identity resolution. A typical use case is a persistent chat widget in the application shell alongside a ticket surface in a router outlet.

When `enabled` is `false`, the provider supplies anonymous defaults and makes no identity request. This supports lazy activation, such as starting resolution only after a chat drawer is opened.

The provider is not a persistent cache. It owns one lifted `useState` and `useEffect` resolution for its subtree, and it refetches when the relevant endpoint or proxy credential identity changes.

### `useChatIdentity`

`useChatIdentity(enabled = true)` returns a `ChatIdentitySurface`.

Its behavior depends on context:

1. If a `ChatIdentityProvider` exists above the component, the hook returns the provider's value.
2. If no provider exists and `enabled` is `true`, the hook resolves identity itself.
3. If no provider exists and `enabled` is `false`, the hook returns anonymous defaults without fetching.
4. The resolver is called unconditionally to preserve the Rules of Hooks, but its effect is disabled when it has no work to perform.

## Identity Resolution Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer Component
    participant Hook as useChatIdentity
    participant Context as Identity Context
    participant Runtime as Chat Runtime
    participant Fetch as Authenticated Fetch
    participant Endpoint as Identity Endpoint

    Consumer->>Hook: Request identity surface
    Hook->>Context: Read shared provider value
    alt Provider value exists
        Context-->>Hook: Return shared resolution
        Hook-->>Consumer: Return identity surface
    else No provider
        Hook->>Runtime: Read identityUrl
        Hook->>Fetch: Fetch configured endpoint
        Fetch->>Endpoint: Send authenticated request
        Endpoint-->>Fetch: Return identity response
        Fetch-->>Hook: Resolve response or anonymous fallback
        Hook-->>Consumer: Return identity surface
    end
```

The endpoint is read from `useRequiredChatRuntime().endpoints.identityUrl`. This allows an embedding application to use a reverse-proxy topology different from the default hub route. The default host route is documented in the implementation as `/api/auth/identity`.

The request uses `embedAuthedFetch`, allowing the embedding authentication mechanism to participate in the request. The resolver also reads the proxy-auth email from embed proxy auth storage. That email is not used as the identity response; it is included in the request key so credential changes trigger a fresh resolution.

## Request Lifecycle And Loading Semantics

The resolver creates a request key from the enabled state, configured URL, and current proxy-auth email. The resolved state stores both the response and the key that produced it.

This produces two important guarantees:

- A response for an older URL or credential set cannot be displayed as the answer for the current request.
- Credential rotation immediately causes the current render to use anonymous defaults and report loading until the new request answers, avoiding a one-render flash of the previous identity.

The effect creates an `AbortController` for each request. Cleanup marks the request as cancelled and aborts it. Abort errors caused by unmounting are ignored. Other failures are logged with a warning and recorded as anonymous defaults, which ends loading and keeps the UI usable.

```mermaid
flowchart TD
    Start["Render Resolver"] --> Enabled{{"Resolution Enabled?"}}
    Enabled -->|"No"| Anonymous["Return Anonymous Defaults"]
    Enabled -->|"Yes"| Key["Build URL and Credential Request Key"]
    Key --> Match{{"Resolved Key Matches?"}}
    Match -->|"Yes"| Existing["Return Resolved Identity"]
    Match -->|"No"| Loading["Return Anonymous Data and isLoading"]
    Loading --> Request["Start Abortable Fetch"]
    Request --> Result{{"Request Result"}}
    Result -->|"OK"| Store["Store Response with Request Key"]
    Result -->|"HTTP Failure or Error"| Fallback["Store Anonymous Defaults with Request Key"]
    Result -->|"Unmount or Key Change"| Abort["Cancel Previous Request"]
    Store --> Existing
    Fallback --> Existing
```

## Authorization And Attachment Semantics

`attachmentsEnabled` is intentionally computed by the server. The documented rule is:

- the resolved authentication tier must not be `anon`, and
- the source must satisfy the server's self-scoped-source policy.

Consumers must use `attachmentsEnabled` directly. They should not reconstruct the rule by combining `authTier` and `source`, because doing so could duplicate or drift from server authorization logic.

The same response can therefore gate several client capabilities, including an attachment button, a drawer composer, or a ticket-related surface. The hook reports capability state; it does not decide how each UI surface should present a disabled or unavailable state.

## Anonymous Defaults And Error Handling

The shared anonymous defaults are:

| Field | Anonymous value |
| --- | --- |
| `authTier` | `anon` |
| `source` | `null` |
| `attachmentsEnabled` | `false` |
| `user` | `null` |
| `isLoading` | `false` when disabled or after a failed request |

The hook never throws identity-fetch errors to consumers. This is important for chat shells and embedded applications, where identity discovery is a capability check rather than the primary page operation. Authentication failures, unavailable identity services, and malformed non-success responses therefore degrade to the same safe anonymous state.

## Consumer Integration Pattern

A consumer can gate UI with the returned capability bag and use the server-resolved name for greeting content:

```typescript
const identity = useChatIdentity();

const canAttach = identity.attachmentsEnabled;
const firstName = identity.user?.firstName ?? '';
const greeting = firstName ? `Hey ${firstName}, I'm Mingo` : "Hey, I'm Mingo";
```

For a surface that is mounted unconditionally but only becomes relevant behind a feature flag, pass `false` until the surface is active:

```typescript
const identity = useChatIdentity(isTicketSurfaceEnabled);
```

For independent surfaces, mount one provider near the embed root:

```typescript
<ChatIdentityProvider enabled={isChatOpen}>
  <PersistentChatWidget />
  <RouterOutlet />
</ChatIdentityProvider>
```

The provider must be inside the runtime context because resolution reads the runtime's configured identity endpoint.

## Data-Flow Guidance

The preferred data-flow order is:

1. Resolve identity at a parent boundary.
2. Use `identity.user?.email` or another appropriate capability to gate authenticated content.
3. Drill the identity surface to descendants that need it.
4. Use `ChatIdentityProvider` only when descendants cannot share the value through normal props because they belong to independent subtrees.

This design avoids a client cache and makes server truth explicit. It also prevents duplicate requests when a shared provider is present: descendants still invoke `useChatIdentity`, but their self-resolution is disabled and the context value wins.

## Dependencies And Boundaries

The module depends on the following runtime boundaries:

- **Chat runtime context:** supplies `endpoints.identityUrl` through `useRequiredChatRuntime`.
- **Authenticated embed fetch:** sends the identity request using the host's embed authentication behavior.
- **Embed proxy-auth storage:** exposes the current proxy credential email so credential changes invalidate the current resolution.
- **Host identity endpoint:** applies the same chat authentication chain as chat requests and returns the wire response represented by `ChatIdentityResponse`.
- **React state and context:** provide the non-cached request lifecycle and optional subtree sharing.

The module does not own endpoint routing, token storage, server authorization policy, or persistent identity storage.

## Operational Considerations

- Mount the provider only inside the chat runtime context.
- Set `enabled` to `false` for providers that should remain dormant while the chat is closed.
- Treat `user` and all nested fields as nullable or optional.
- Gate attachments with `attachmentsEnabled`, not with locally recomputed tier logic.
- Expect a refetch after proxy credential rotation.
- Do not add a query-cache layer without revisiting the module's explicit no-cache contract.
- Treat an anonymous result after an error as a safe fallback, not as proof that a user is unauthenticated when the identity service is unavailable.

## Summary

Chat Identity Hooks is a small identity-capability boundary for chat-aware frontend surfaces. `useChatIdentity` provides a synchronous, non-throwing surface; `ChatIdentityProvider` lifts the same resolver for independent descendants; and the server remains authoritative for authentication tier, source, attachment capability, and display identity. The no-cache design, request-key matching, and abortable effects keep identity current without introducing stale client state.
