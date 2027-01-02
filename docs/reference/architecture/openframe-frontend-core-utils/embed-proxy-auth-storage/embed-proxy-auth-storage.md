# Embed Proxy Auth Storage

The Embed Proxy Auth Storage module provides the browser-side credential boundary for embedded OpenFrame surfaces. It persists a platform API key, the email identity being impersonated, and optional identity or visitor metadata, then applies those values to requests that use the embed proxy contract.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed from OpenFrame OSS Library. The frontend pins the package to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. The source file documented here is [embed-proxy-auth-storage.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/embed-proxy-auth-storage.ts).

## Responsibilities

The module has four responsibilities:

- Persist proxy credentials in namespaced browser storage.
- Validate and normalize persisted values before exposing them to callers.
- Preserve the legacy storage key and wire-level header names used by existing embedded sessions.
- Add proxy authentication and optional context headers to fetch requests without changing the URL.

When no proxy credentials are available, request inputs are returned with cookie-session behavior intact. This makes the module an adapter rather than a replacement for ordinary authenticated sessions.

## Architecture Overview

The module sits between embedded UI surfaces and the request transport. Its storage adapter supplies persistence and validation, while the application-type resolver supplies the namespace that separates credentials between application variants.

```mermaid
flowchart LR
    Surface["Embedded Surface"] --> AuthApi["Embed Proxy Auth API"]
    AuthApi --> Storage["Namespaced Local Storage"]
    AuthApi --> Request["Request Header Application"]
    Request --> Route["Chat or Embedded Route"]
    Storage --> AuthApi
    AppType["Application Type"] --> Storage
    Route --> Server["Proxy Authentication Middleware"]
```

The module is intentionally small: it does not mint keys, verify permissions, contact the server, or decide whether a route requires proxy authentication. Those concerns belong to the administrative key-management and server-side proxy-authentication systems. This module only stores, retrieves, clears, and transports the client-side representation.

## Public Contract

### EmbedProxyAuth

`EmbedProxyAuth` is the persisted and transport-facing credential shape:

```typescript
export type EmbedProxyAuth = {
  secret: string;
  email: string;
} & Partial<Record<EmbedProxyOptionalField, string>>;
```

The required fields are:

| Field | Purpose | Normalization |
| --- | --- | --- |
| `secret` | Platform API key used as a bearer credential | Must be a non-empty string; otherwise rejected during persisted-value validation |
| `email` | Customer identity represented by the embedded surface | Trimmed and lowercased when read or saved |

The `secret` property name is retained for compatibility with the established storage contract. It represents the platform API key even though the field is not named `apiKey`.

### Optional Header Registry

`EMBED_PROXY_OPTIONAL_HEADERS` is the single registry for optional fields. Validation, normalization, persistence, and request-header generation all iterate over this list.

| Field | Group | Wire header | Meaning |
| --- | --- | --- | --- |
| `firstName` | `identity` | `X-Chat-First-Name` | Acting user's first name |
| `lastName` | `identity` | `X-Chat-Last-Name` | Acting user's last name |
| `avatarUrl` | `identity` | `X-Chat-Avatar-Url` | Acting user's avatar URL |
| `originUrl` | `visitor` | `X-Chat-Origin-Url` | Visitor origin context |
| `ip` | `visitor` | `X-Chat-Ip` | Visitor IP context |
| `country` | `visitor` | `X-Chat-Country` | Visitor country context |
| `visitorId` | `visitor` | `X-Chat-User-Id` | Visitor identifier |

Optional values are omitted when absent, empty, or whitespace-only. Keeping omission distinct from an empty header preserves the server's required-versus-optional header shape.

## Storage Model

The implementation creates a `LocalStorageAdapter` with the following configuration:

| Property | Value | Effect |
| --- | --- | --- |
| Backend | `local` | Credentials survive tab close, new tabs, and browser restarts |
| Storage key | `chat.proxy-auth.v1` | Preserves the legacy persisted-state contract |
| Namespace | Application type from `getAppType()` | Separates values between application variants |
| Validation | `isValidPersistedAuth` | Rejects malformed or incomplete saved values |
| Log tag | `[embed-proxy-auth-storage]` | Identifies adapter diagnostics |

The effective storage namespace is therefore conceptually `<application-type>.chat.proxy-auth.v1`. The client helpers use the Embed naming even though the persisted key and server headers retain their historical chat naming.

### Why the Legacy Key Remains

The storage key is a compatibility boundary. Renaming it would make existing administrators appear logged out because their previously saved credentials would no longer be found. The same compatibility requirement applies to the `secret` field and the `X-Chat-*` wire headers.

### Persistence and Logout

`localStorage` is a deliberate usability and security trade-off. It allows credentials to survive tab changes and browser restarts, avoiding repeated credential pasting. It also means that an XSS vulnerability on the application origin could read the value for as long as it remains stored.

The supported logout path is `clearEmbedProxyAuth()`, exposed by the implementation alongside the documented core helpers. Closing a tab does not clear the credentials.

## API Reference

### getEmbedProxyAuth

```typescript
getEmbedProxyAuth(): EmbedProxyAuth | null
```

Loads the saved value and returns a normalized copy. It returns `null` when no valid value is saved, allowing callers to fall back to cookie authentication.

The returned email is trimmed and lowercased. Optional fields are independently trimmed, and blank values are removed. The stored object is not returned directly, which prevents callers from depending on unnormalized persisted state.

### getPersistedProxyEmail

```typescript
getPersistedProxyEmail(): string | null
```

Returns only the last saved email, normalized to lowercase. Credential-bar interfaces can use this value to pre-fill an email field without loading or exposing the full secret to presentation code.

### setEmbedProxyAuth

```typescript
setEmbedProxyAuth(value: EmbedProxyAuth): void
```

Saves the required secret and email and includes only non-empty optional fields. The email is trimmed and lowercased before persistence. Optional values are trimmed; whitespace-only values are dropped.

The function does not validate the authority of the key or the relationship between the key and email. Those checks occur when the server receives the request.

### clearEmbedProxyAuth

```typescript
clearEmbedProxyAuth(): void
```

Clears the namespaced persisted credential object. Embedded surfaces should use this operation for an explicit sign-out or a user-selected credential reset.

### applyProxyAuth

```typescript
applyProxyAuth(
  url: string,
  baseHeaders?: Record<string, string>,
): { url: string; headers: Record<string, string> }
```

Loads the current credentials and returns a new request object:

1. Copies the supplied headers so the caller's object is not mutated.
2. Adds `Authorization: Bearer <secret>` when a secret is available.
3. Adds `X-Chat-Act-As: <email>` when an email is available.
4. Adds each optional `X-Chat-*` header only when its value is present.
5. Returns the original URL unchanged.

The default header set is `Content-Type: application/json`. Callers can supply another base header set when the route needs a different request configuration.

```typescript
const request = applyProxyAuth('/api/chat', {
  'Content-Type': 'application/json',
});

await fetch(request.url, {
  method: 'POST',
  headers: request.headers,
  body: JSON.stringify(payload),
});
```

When no credentials are saved, the result contains the caller's original URL and headers. In particular, the function does not add an empty bearer token or an empty act-as header.

## Credential Lifecycle

```mermaid
flowchart TD
    Start["Embedded Surface Starts"] --> Read["Read Persisted Credentials"]
    Read --> Valid{"Valid Secret and Email?"}
    Valid -->|"No"| Cookie["Use Cookie Authentication"]
    Valid -->|"Yes"| Normalize["Normalize Email and Optional Fields"]
    Normalize --> Request["Build Request Headers"]
    Request --> Bearer["Add Bearer Credential"]
    Bearer --> ActAs["Add Act-As Identity"]
    ActAs --> Optional["Add Present Optional Headers"]
    Optional --> Send["Send Request"]
    Send --> Clear["Explicit Clear Action"]
    Clear --> Remove["Remove Persisted Credentials"]
```

### Save Flow

1. An administrative or embedded-surface UI obtains a platform API key and impersonation email.
2. The UI calls `setEmbedProxyAuth`.
3. The email is canonicalized to lowercase.
4. Optional identity and visitor values are trimmed and blank values are removed.
5. The local-storage adapter writes the resulting object under the application namespace.

### Read Flow

1. `getEmbedProxyAuth` asks the adapter to load and validate the saved object.
2. Invalid, missing, or incomplete values produce `null`.
3. Valid values are copied into a normalized result.
4. Consumers use the result to choose proxy headers or cookie authentication.

### Request Flow

```mermaid
sequenceDiagram
    participant Surface as Embedded Surface
    participant Storage as Auth Storage
    participant Route as Embedded Route
    participant Server as Proxy Auth Server
    Surface->>Storage: Read saved proxy auth
    Storage-->>Surface: Credentials or null
    Surface->>Surface: Apply bearer, act-as, and optional headers
    Surface->>Route: Send request without URL identity parameters
    Route->>Server: Forward authenticated request
    Server-->>Route: Verify key tier and acting identity
    Route-->>Surface: Return route response
```

Putting the impersonated email in `X-Chat-Act-As` instead of a query parameter keeps the identity out of URL-oriented telemetry such as access logs, browser history, Sentry breadcrumbs, and CDN analytics. Header transport does not remove the need for server-side authorization or careful request logging.

## Validation and Normalization

Persisted values pass `isValidPersistedAuth` before they are exposed:

- The value must be an object.
- `secret` must be a non-empty string after trimming.
- `email` must be a non-empty string after trimming.
- Every optional field, when present, must be a string.

Validation deliberately does not require optional fields to be non-empty. Empty optional values are accepted as a storage shape and then omitted by `getEmbedProxyAuth`, `setEmbedProxyAuth`, and `applyProxyAuth`.

The normalization rules are summarized below:

| Input | Result |
| --- | --- |
| Email with surrounding whitespace | Trimmed |
| Email with uppercase characters | Lowercased |
| Optional value with surrounding whitespace | Trimmed |
| Optional value containing only whitespace | Omitted |
| Missing optional value | Omitted |
| Invalid required value | Persisted object rejected |

The module does not perform email-format validation. It also does not inspect the key prefix, decode the key, or determine whether the key is a service or personal key. These are server-side concerns.

## Authentication Semantics

The generated request headers represent two related assertions:

- `Authorization: Bearer <platform API key>` identifies the platform credential.
- `X-Chat-Act-As: <email>` identifies the customer identity on whose behalf the request is made.

The server remains responsible for enforcing the key's scope. A service key can act as an arbitrary email, while a personal key is limited to its owner. Optional visitor fields are also subject to server-side policy; visitor context is honored from a service key according to the proxy contract.

The module therefore transports authority but does not grant authority. Treat the persisted secret as sensitive even though it is client-side data.

## Integration Guidance

Use the module at the boundary where an embedded surface constructs a request to a route protected by the proxy contract, including chat, agent, and ticket-center operations.

Recommended integration pattern:

```typescript
const { url, headers } = applyProxyAuth('/api/chat/messages', {
  Accept: 'application/json',
  'Content-Type': 'application/json',
});

const response = await fetch(url, {
  method: 'POST',
  headers,
  body: JSON.stringify(input),
});
```

Integration rules:

- Call `applyProxyAuth` close to the actual fetch so the latest saved credentials are used.
- Pass a fresh or caller-owned header object; the helper returns a copy and does not mutate the base object.
- Do not place the act-as email in a URL query string when the proxy header contract is available.
- Do not implement a second optional-header list; add a new optional field to `EMBED_PROXY_OPTIONAL_HEADERS` so validation, storage, normalization, and transport remain aligned.
- Use `getPersistedProxyEmail` when a UI only needs to restore the email field.
- Call `clearEmbedProxyAuth` for explicit logout rather than relying on tab closure.
- Continue to support cookie-authenticated callers because the helper intentionally leaves requests unchanged when proxy credentials are absent.

## Failure and Edge-Case Behavior

| Condition | Behavior |
| --- | --- |
| No storage entry | `getEmbedProxyAuth` returns `null`; request headers remain unchanged |
| Malformed storage entry | Adapter validation rejects it; callers receive no proxy auth |
| Missing secret | Persisted value is invalid; no bearer header is emitted |
| Missing email | Persisted value is invalid; no act-as header is emitted |
| Blank optional field | Field is omitted from the normalized object and request |
| Existing base `Authorization` header | Proxy auth replaces it when a saved secret exists |
| Existing base `X-Chat-Act-As` header | Proxy auth replaces it when a saved email exists |
| Storage unavailable or restricted | Adapter behavior governs persistence failure; callers should retain the cookie-auth fallback where possible |
| Server rejects key or identity | The request reaches the server with headers, but authorization remains denied server-side |

The replacement of caller-supplied `Authorization` and `X-Chat-Act-As` values is intentional: a saved proxy credential is the authoritative client-side proxy context for that request.

## Security Considerations

### Threat Model

The bearer key and impersonated email are stored in browser-readable local storage. Any script that can execute in the same origin can potentially read them. The design accepts this risk to support durable embedded sessions and reduce repeated administrator interaction.

Mitigations and boundaries include:

- The administrative debug surface is gated by the platform's `askAI.enabled` capability.
- Keys are server-verified and stored as hashes at rest.
- Keys are platform-bound and revocable through administrative API-key management.
- Personal and service key tiers constrain impersonation reach.
- Explicit clearing is available as the supported logout operation.
- The act-as identity is sent in a header rather than a URL parameter.

The module does not encrypt the value in browser storage and should not be described as a secure secret vault. Applications should protect the origin from XSS, minimize exposure of the credential bar, and avoid logging the secret or complete request headers.

### Compatibility Constraints

The following names are wire or persistence contracts and must not be changed casually:

- Storage key: `chat.proxy-auth.v1`
- Stored required field: `secret`
- Act-as header: `X-Chat-Act-As`
- Optional header prefix: `X-Chat-*`

A rename can invalidate existing sessions or break server interoperability without changing visible application behavior. Any migration must deliberately read the old shape, write a compatible replacement, and coordinate with the server contract.

## Testing Strategy

Tests for this module should cover behavior rather than implementation details of the storage adapter.

### Storage Tests

- Save and load a complete credential object.
- Verify application-type namespacing.
- Verify the legacy storage key remains unchanged.
- Reject missing, empty, or non-string required fields.
- Reject optional fields with non-string values.
- Clear the saved object and confirm subsequent reads return `null`.
- Confirm local-storage persistence survives simulated reloads where the test environment supports it.

### Normalization Tests

- Trim and lowercase emails on save and read.
- Trim optional values.
- Omit blank optional values.
- Preserve non-blank optional values exactly after trimming.
- Return only the persisted email from `getPersistedProxyEmail`.

### Request Tests

- Add the bearer header when a secret exists.
- Add the act-as header when an email exists.
- Add exactly the optional headers represented by non-empty values.
- Preserve the URL unchanged.
- Preserve unrelated base headers.
- Do not mutate the caller's base header object.
- Leave headers unchanged when proxy auth is absent.
- Confirm query strings do not receive the act-as email.

### Security and Compatibility Tests

- Confirm a stored personal-key scenario still sends the same wire shape as a service-key scenario; scope enforcement belongs to the server.
- Confirm legacy persisted data can still be read.
- Confirm clearing credentials removes all proxy context from subsequent requests.
- Confirm diagnostic logging does not include the bearer secret.

## Dependency Boundaries

The module directly depends on two utilities from the same frontend-core artifact:

- `getAppType` from `app-config` provides the namespace discriminator.
- `createLocalStorageAdapter` from `local-storage-adapter` provides browser persistence, validation dispatch, and adapter diagnostics.

The module is used alongside request and embed utilities such as authenticated fetch and embed adapter registration. Those utilities may decide when to make a request or refresh credentials, but this module remains the source of truth for the persisted proxy-auth value and the header transformation described here.

## Operational Summary

Embed Proxy Auth Storage is the durable client-side contract for embedded impersonation. It stores a platform key and customer identity under a namespaced legacy key, normalizes values at the boundary, and applies the resulting bearer and `X-Chat-*` headers only when credentials are available. Its most important design properties are backward-compatible storage, explicit optional-header registration, cookie-auth fallback, and clear separation between client-side transport and server-side authorization.
