# Utils Embed Proxy Auth Storage

## Overview

The Utils Embed Proxy Auth Storage module provides client-side persistence and request decoration for credentials used by embedded OpenFrame surfaces. It lets an embedded chat, ticket center, or future React surface identify the customer being impersonated without changing the normal cookie-authenticated path.

The module stores a platform API key, an impersonation email, and optional identity or visitor context in namespaced browser `localStorage`. It can then apply those values to fetch headers as a Bearer credential and `X-Chat-*` headers. When no proxy credentials are available, requests remain unchanged and continue to use cookie authentication.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. The frontend consumes that artifact at the pinned package URL recorded in the repository ecosystem metadata. The source file for this module is [embed-proxy-auth-storage.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/embed-proxy-auth-storage.ts).

## Responsibilities

The module has five closely related responsibilities:

1. Define the optional proxy headers and their storage fields in one registry.
2. Validate and normalize persisted proxy credentials.
3. Persist credentials across tabs, browser restarts, and new-tab opens.
4. Provide the previously saved email for credential-entry user interfaces.
5. Decorate fetch URLs and headers without changing the URL or breaking cookie-authenticated callers.

It is a storage and transport-boundary utility, not an authentication server. The server still verifies the platform key, its platform binding, its tier, and the permitted act-as identity.

## Architecture Overview

```mermaid
flowchart LR
    Surface["Embedded Surface"] -->|"get, set, or clear credentials"| Storage["Utils Embed Proxy Auth Storage"]
    Storage -->|"namespace and application type"| AppConfig["Application Configuration"]
    Storage -->|"load, save, validate, and clear"| Adapter["Local Storage Adapter"]
    Storage -->|"Bearer and X-Chat headers"| Fetch["Embedded Fetch Call"]
    Fetch --> Gateway["Chat or Ticket Gateway"]
    Gateway --> Verify["Server-Side Key and Act-As Verification"]
```

### Runtime Boundaries

- **Embedded surface:** Supplies credentials or asks the module to decorate a request.
- **Storage utility:** Owns persistence, validation, normalization, and header mapping.
- **Local storage adapter:** Encapsulates browser storage access and applies the application namespace.
- **Gateway route:** Receives the decorated request. Routes protected by the chat-auth requirement can use the proxy headers.
- **Server verification:** Confirms that the key is valid, platform-bound, revocable, and authorized to act as the requested email.

The module does not mint keys, refresh keys, contact the server, or decide whether a user may impersonate a customer.

## Credential Model

### Required Fields

`EmbedProxyAuth` requires:

| Field | Meaning | Normalization |
| --- | --- | --- |
| `secret` | Platform API key sent as a Bearer token | Must be a non-empty string; preserved as supplied |
| `email` | Customer identity used for act-as behavior | Trimmed and lowercased before persistence and retrieval |

The field name `secret` is retained for compatibility with the persisted object and the existing wire contract. It represents the platform API key even though the name predates the per-platform key migration.

### Optional Fields

`EMBED_PROXY_OPTIONAL_HEADERS` is the single registry used by validation, normalization, persistence, and request decoration:

| Field | Group | Header | Purpose |
| --- | --- | --- | --- |
| `firstName` | Identity | `X-Chat-First-Name` | Acting user's display first name |
| `lastName` | Identity | `X-Chat-Last-Name` | Acting user's display last name |
| `avatarUrl` | Identity | `X-Chat-Avatar-Url` | Acting user's avatar URL |
| `originUrl` | Visitor | `X-Chat-Origin-Url` | Visitor origin context |
| `ip` | Visitor | `X-Chat-Ip` | Visitor IP context |
| `country` | Visitor | `X-Chat-Country` | Visitor country context |
| `visitorId` | Visitor | `X-Chat-User-Id` | Visitor identifier |

Optional fields are accepted only when they are strings. Blank and whitespace-only values are removed, so an empty optional value is never emitted as a header.

The `identity` group describes the acting user's display identity. The `visitor` group describes visitor context that a gateway can forward. Server-side handling may apply additional restrictions, including service-key requirements for visitor fields.

## Storage Behavior

The internal adapter is created with the following policy:

| Setting | Behavior |
| --- | --- |
| Backend | Browser `localStorage` |
| Storage key | `chat.proxy-auth.v1` |
| Namespace | Derived from `getAppType()` |
| Validation | Required fields and optional-field string checks |
| Logging tag | `[embed-proxy-auth-storage]` |

Although the client helpers use the `Embed` name, the storage key remains chat-prefixed. That key is a compatibility contract. Changing it would make existing persisted credentials inaccessible and effectively sign administrators out.

Using `localStorage` intentionally preserves credentials after a tab closes, when a new tab opens, and after a browser restart. This supports embedded development and debugging workflows where repeatedly pasting credentials was considered a greater operational cost. The tradeoff is that an XSS vulnerability on the same origin could read the value for as long as it remains stored. The supported logout behavior is therefore the explicit Clear action, implemented by `clearEmbedProxyAuth` in the source file.

## Public API

### `EMBED_PROXY_OPTIONAL_HEADERS`

A readonly registry of optional fields, groups, and wire header names. Consumers should use this registry as the source of truth rather than duplicating the header list.

### `EmbedProxyAuth`

The credential shape:

- Required `secret` and `email` strings.
- Optional string properties for identity and visitor context.

### `getEmbedProxyAuth()`

Loads and validates persisted credentials.

- Returns `null` when no valid credentials are stored.
- Returns the normalized email in lowercase.
- Returns the secret unchanged.
- Returns only non-empty, trimmed optional fields.

Callers can interpret `null` as “use cookie authentication.”

### `getPersistedProxyEmail()`

Returns the last saved, trimmed, lowercase email, or `null` when no credentials are persisted. This is intended for pre-filling a proxy credential form without exposing the full secret to the form state.

### `setEmbedProxyAuth(value)`

Persists credentials after normalizing the email and optional fields. The required secret and email are stored; empty optional values are omitted.

The function does not verify the credential with the server. A syntactically valid value can still represent an expired, revoked, incorrectly scoped, or unauthorized key.

### `clearEmbedProxyAuth()`

Clears the persisted credential object. This is the explicit logout path for proxy-authenticated embedded sessions.

### `applyProxyAuth(url, baseHeaders)`

Returns a new `{ url, headers }` object:

- Preserves the URL exactly as supplied.
- Copies the supplied base headers instead of mutating them.
- Adds `Authorization: Bearer <secret>` when a secret exists.
- Adds `X-Chat-Act-As: <email>` when an email exists.
- Adds registered optional headers only when their values are present.
- Leaves the inputs effectively unchanged when no proxy credentials are stored.

The default base header is `Content-Type: application/json`.

## Validation And Normalization

Persistence is guarded by `isValidPersistedAuth`, which is internal to the module. A stored value is accepted only when:

1. It is an object.
2. `secret` is a non-empty string after trimming.
3. `email` is a non-empty string after trimming.
4. Every present optional field is a string.

Validation does not validate email syntax, key format, key ownership, platform binding, revocation status, or server authorization. Those checks belong to the server-side contract.

Normalization occurs at the public API boundary:

- Required email values are trimmed and lowercased.
- Optional values are trimmed.
- Optional values that become empty are dropped.
- The secret is not trimmed or transformed during save and retrieval.

This design keeps storage tolerant of old valid records while ensuring callers receive a stable, whitespace-free shape.

## Request Flow

```mermaid
sequenceDiagram
    participant Surface as Embedded Surface
    participant Store as Proxy Auth Storage
    participant Adapter as Local Storage Adapter
    participant Gateway as Protected Gateway
    participant Server as Auth Verifier
    Surface->>Store: applyProxyAuth(url, baseHeaders)
    Store->>Adapter: load namespaced credentials
    Adapter-->>Store: persisted credentials or null
    Store-->>Surface: URL and copied headers
    Surface->>Gateway: fetch with Bearer and X-Chat headers
    Gateway->>Server: verify key and act-as identity
    Server-->>Gateway: authorize or reject
    Gateway-->>Surface: response
```

### No Proxy Credentials

When `getEmbedProxyAuth()` returns `null`, `applyProxyAuth` still returns the URL and a copied header object. No Authorization or act-as header is added. A caller can therefore use the same request construction path for regular cookie sessions and embedded proxy sessions.

### Proxy Credentials Present

When credentials are available, the secret and email are added to the request. Optional fields are attached independently. For example, a request may carry identity fields without visitor fields, or vice versa.

The email is sent in `X-Chat-Act-As` rather than in a query parameter. This keeps personally identifying information out of URL-based access logs, browser history, Sentry breadcrumbs, and CDN analytics.

## Component Interaction

```mermaid
flowchart TD
    Set["setEmbedProxyAuth"] --> Normalize["Trim and lowercase required identity"]
    Normalize --> Optional["Normalize optional fields"]
    Optional --> Save["Adapter save"]
    Save --> Browser["Namespaced localStorage"]
    Read["getEmbedProxyAuth"] --> Load["Adapter load"]
    Load --> Validate["Validate persisted shape"]
    Validate --> NormalizeRead["Normalize returned value"]
    NormalizeRead --> Consumer["Embedded consumer"]
    Consumer --> Apply["applyProxyAuth"]
    Apply --> Headers["Authorization and X-Chat headers"]
```

The optional-header registry is deliberately shared by all stages. Adding a new supported optional header should involve adding one registry row and then updating the server-side contract and tests that consume it. Consumers should not independently reconstruct the mapping.

## Security And Privacy Considerations

- **Bearer credential exposure:** The secret is persisted in browser `localStorage`; any same-origin XSS can potentially read it until it is cleared or revoked.
- **Explicit clearing:** Closing a tab does not clear credentials. Users must use the supported Clear action, and administrators can revoke the platform key through the platform API-key management flow.
- **Server enforcement:** The server remains authoritative. A service key may act as any email within its allowed scope, while a personal key is restricted to its owner.
- **Platform binding:** Platform-bound keys prevent a credential from being treated as a general-purpose key across platforms.
- **PII placement:** The act-as email is transmitted in a header rather than a URL query parameter.
- **Optional context:** Visitor context is omitted when absent, preserving the exact required-versus-optional header shape expected by the server.
- **No client-side authorization claim:** Passing local validation means only that the data has the expected shape. It does not establish that the request is authorized.

## Failure And Recovery Behavior

| Situation | Result | Recommended caller behavior |
| --- | --- | --- |
| No stored value | `getEmbedProxyAuth()` returns `null` | Use cookie authentication or prompt for credentials |
| Malformed stored value | Adapter validation rejects it | Treat it as absent and allow re-entry |
| Empty optional value | Field is omitted | Continue without that optional context |
| Revoked or invalid key | Request reaches server and is rejected | Surface the server error and clear or replace credentials |
| Browser storage unavailable | Adapter behavior governs the failure | Handle storage errors at the UI boundary and provide retry or fallback |
| User signs out of proxy mode | Stored value is removed | Call `clearEmbedProxyAuth()` explicitly |

## Integration Guidance

1. Collect the platform API key and impersonation email through the embedded-surface credential UI.
2. Call `setEmbedProxyAuth` once the user submits the values.
3. Use `getPersistedProxyEmail` to pre-fill only the email on later mounts.
4. Route protected embedded requests through `applyProxyAuth`.
5. Preserve caller headers by passing them as the second argument rather than mutating a shared header object.
6. Call `clearEmbedProxyAuth` from the explicit Clear or logout action.
7. Treat server authorization failures separately from local validation failures.
8. Keep the storage key and wire header names stable unless both client and server contracts are intentionally migrated.

## Relationship To Neighboring Utilities

- The **Utils Embed Auth Adapter Registry** coordinates registered embed authentication adapters. It is a separate mechanism from this module's persisted proxy credential object.
- The **Utils Embed Authed Fetch** utility can consume embed credentials while handling authenticated asset or API fetch behavior. This module supplies the storage and header contract; it does not implement retry or refresh orchestration.
- The **Utils Local Storage Adapter** provides the storage abstraction used here, including namespacing and validation hooks.
- The **Utils App Config** utility supplies the application type used to namespace stored credentials.
- The **Utils Embed Content Fetch** utility concerns content retrieval and should not be treated as a replacement for proxy credential persistence.

These relationships are described by role only because the corresponding module documentation files were not provided or generated in this run.

## Maintenance Notes

The most important compatibility constraints are the storage key, the persisted `secret` field, and the `X-Chat-*` wire names. They may look chat-specific, but they are shared contracts used by more than one embedded surface. The client-facing helper names intentionally use `Embed` so ticket and future surfaces do not need to depend on chat-prefixed identifiers.

When extending this module:

- Add optional fields through `EMBED_PROXY_OPTIONAL_HEADERS` so validation and emission stay synchronized.
- Keep normalization deterministic and avoid silently changing the secret.
- Do not put act-as identity into URLs.
- Update the server contract before emitting a new header.
- Preserve backward compatibility with existing local storage records.
- Add coverage for both proxy-authenticated and cookie-authenticated request paths.

## Source Reference

The authoritative implementation is the upstream library file [embed-proxy-auth-storage.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/embed-proxy-auth-storage.ts). This repository consumes the implementation through `@flamingo-stack/openframe-frontend-core`; the module is not implemented directly in the application repository.
