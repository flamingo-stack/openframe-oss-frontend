# Chat Proxy Credentials Panel

The Chat Proxy Credentials Panel is a client-side credential-entry and header-preview component for embedded chat and MCP surfaces. It lets an operator configure a platform API key, the user the proxy should act as, and optional identity or visitor-context headers. The component persists the configuration through the shared embed-proxy authentication storage helpers and presents the resulting request headers without exposing the full API key.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application. The source file is [`proxy-credentials-panel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/proxy-credentials-panel.tsx).

## Purpose And Scope

The panel provides one shared form for the chat-proxy header contract used by the hub's administrative debug surface and the embedding example. Its responsibilities are:

- Collect a platform API key and an act-as email address.
- Collect optional acting-user identity fields and visitor context.
- Validate optional values that have format requirements.
- Persist valid credentials through `setEmbedProxyAuth`.
- Restore saved values after client hydration.
- Clear stored proxy credentials and return requests to the session.
- Preview the headers that the next request will carry, using a masked API key.

The panel does not mint keys, authenticate the operator, send requests, or decide whether a key is a SERVICE key. Those responsibilities belong to the platform API-key workflow and the proxy or gateway that consumes the headers.

## Architecture Overview

`ProxyCredentialsPanel` is a hydration-aware wrapper around the internal `ProxyCredentialsForm`. The wrapper prevents server rendering from reading browser-only storage. Once hydration completes, it remounts the form with the saved credentials as initial state.

```mermaid
flowchart TD
    Host["Chat or embedding host"] --> Panel["ProxyCredentialsPanel"]
    Panel --> Hydration["useIsHydrated"]
    Hydration --> Form["ProxyCredentialsForm"]
    Form --> Storage["Embed proxy auth storage"]
    Form --> Ui["Button, Card, Field, Input, StatusBadge"]
    Form --> Preview["Masked header preview"]
    Storage --> Request["Chat or MCP request"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `ProxyCredentialsPanel` | Reads hydration state and supplies saved credentials only after the browser is hydrated. |
| `ProxyCredentialsForm` | Owns input state, validation, save and clear actions, status messages, and header preview generation. |
| `OPTIONAL_FIELD_COPY` | Provides labels, hints, placeholders, input types, and validators for every optional header field. |
| `GROUPS` | Organizes optional fields into Identity and Visitor context sections. |
| `maskKey` | Retains the `fpk_<platform>_` prefix and exposes only a short tail of the key. |
| `Section` | Renders a titled form section with explanatory text. |
| `HeaderName` | Displays the corresponding wire header name beside each field. |

## Public API

### `ProxyCredentialsPanelProps`

`ProxyCredentialsPanelProps` contains one optional property:

| Property | Type | Description |
| --- | --- | --- |
| `description` | `ReactNode` | One line shown below the panel title to explain where the credentials apply. |

### `ProxyCredentialsPanel`

`ProxyCredentialsPanel` is the exported component. It renders a card containing the credential fields, optional fields, preview, status text, and actions.

The component is marked as a client component because it uses React state, browser hydration state, and browser-backed credential storage.

## Credential Model

The required fields map directly to proxy headers:

| UI Field | Header | Behavior |
| --- | --- | --- |
| Platform API key | `Authorization` | Sent as a Bearer credential. The full value is stored, but the form input is cleared after saving. |
| Act as | `X-Chat-Act-As` | Trimmed and lowercased before saving and previewing. |

The key hint distinguishes two authorization modes: a SERVICE key may act as any user, while a personal key may act only as its owner. The panel records the requested act-as email; authorization remains the responsibility of the receiving service.

### Optional Headers

Optional fields are driven by `EMBED_PROXY_OPTIONAL_HEADERS`, rather than being hard-coded into the render loop. This keeps the storage contract, field rendering, grouping, and preview aligned. `OPTIONAL_FIELD_COPY` is typed as a record over `EmbedProxyOptionalField`, so adding a field to the shared contract requires corresponding UI copy before the TypeScript build can succeed.

| Field | Purpose | Validation |
| --- | --- | --- |
| `avatarUrl` | Avatar for the acting user. | Must begin with `https://`. |
| `country` | Visitor country context. | Must contain two alphabetic characters. The hub currently derives country from forwarded IP instead. |
| `firstName` | Acting user's display first name. | No additional format validator. |
| `ip` | Visitor IP forwarded by a gateway for visitor-level rate limiting. | No additional format validator. |
| `lastName` | Acting user's display last name. | No additional format validator. |
| `originUrl` | Page where chat is opened; an OpenFrame app origin can help answers link to that app's screens. | Must begin with `https://`, or use `http://localhost` with an optional port and path. |
| `visitorId` | Stable visitor identifier used when no attributable IP is available. | No additional format validator. |

Visitor context is described as being honored only when the request uses a SERVICE key. The panel does not enforce that rule; the hub or gateway must enforce it.

## State And Persistence

The form maintains separate local state for the secret, email, optional values, saved-key display, active email, and status message.

```mermaid
stateDiagram-v2
    [*] --> ServerSeed
    ServerSeed --> HydratedSeed: browser hydrates
    HydratedSeed --> Editing
    Editing --> Editing: type or validate fields
    Editing --> Saved: save valid credentials
    Saved --> Editing: edit fields
    Saved --> Cleared: clear credentials
    Cleared --> Editing: enter new credentials
    Saved --> [*]
    Cleared --> [*]
```

### Hydration Behavior

The saved credentials live in `localStorage`, which is unavailable during server rendering and the initial hydration pass. The wrapper therefore uses the hydration result as a React `key`:

- Before hydration, the form receives `saved: null` and starts with empty credentials.
- After hydration, the key changes and the form remounts with `getEmbedProxyAuth()` as its saved input.
- The remount avoids trying to repair initial state with an effect-driven state write.

This approach also means the saved API key is never placed into the password input as a visible default after loading. Instead, the form displays a masked value as the replacement placeholder.

### In-Memory State

The internal form tracks:

- `secret`: newly typed key material, cleared after a successful save.
- `email`: the current act-as email input.
- `optional`: current optional field values.
- `savedKeyTail`: masked representation of the persisted key.
- `activeEmail`: the email associated with the active saved credentials.
- `status`: user-facing success or validation feedback.

## Validation And Save Flow

Validation is calculated with `useMemo` from the optional field state. Empty optional values are accepted. Non-empty values use the validator defined in `OPTIONAL_FIELD_COPY`.

The Save action is enabled only when:

1. The email is non-empty after trimming.
2. A new key is present, or a previously saved key exists.
3. No optional field has a validation error.

```mermaid
flowchart TD
    Start["User edits credentials"] --> Validate["Trim and validate optional values"]
    Validate --> Valid{{"Required values and formats valid?"}}
    Valid -->|"No"| Disabled["Keep Save disabled or show correction status"]
    Valid -->|"Yes"| Save["Save credentials"]
    Save --> ResolveKey["Use typed key or stored key"]
    ResolveKey --> Normalize["Lowercase act-as email"]
    Normalize --> Persist["setEmbedProxyAuth"]
    Persist --> ResetSecret["Clear typed secret and update masked key"]
    ResetSecret --> Active["Show active email and success status"]
```

When `save` runs, it uses the newly typed key if one exists; otherwise it retrieves the existing stored key. It trims the act-as email, lowercases it, writes the complete credential object and optional values through `setEmbedProxyAuth`, updates the active identity, masks the key, clears the secret input, and reports that requests now act as the normalized email.

If the action is invoked without a usable key or email, or while validation errors remain, it does not persist anything and reports either a correction message or that the required credentials are missing.

## Clear Flow

The Clear action calls `clearEmbedProxyAuth` and resets every form value:

- Active identity is removed.
- Saved-key display is removed.
- Secret and email inputs are emptied.
- Optional fields are emptied.
- Status changes to indicate that requests use the session again.

The Clear button is disabled when there is no active email, typed secret, or typed email. This is a UI convenience only; storage clearing remains centralized in the shared helper.

## Header Preview

The preview is generated from current form values, not only from persisted values. This lets an operator inspect changes before saving. The preview includes:

1. `Authorization: Bearer <masked key>` when a typed or saved key is available.
2. `X-Chat-Act-As: <lowercased email>` when an email is present.
3. Each non-empty optional header, with its value trimmed.

The API key is intentionally masked. Therefore, the preview shows the shape and selected identifier of the header set, not secret material. If no values are available, it displays that requests use the session.

```mermaid
sequenceDiagram
    participant User as User
    participant Form as Credentials Form
    participant Store as Browser Storage
    participant Proxy as Chat Proxy
    User->>Form: Enter key, act-as email, and optional context
    Form->>Form: Validate and build masked preview
    User->>Form: Select Save
    Form->>Store: setEmbedProxyAuth(credentials)
    User->>Proxy: Start chat or MCP request
    Proxy->>Store: Apply persisted proxy auth through host integration
    Proxy-->>User: Request handled using proxy headers
```

The panel itself does not call `applyProxyAuth`; the surrounding embedded surface applies the saved values to outgoing requests. The panel's role is to maintain the shared configuration and make the resulting header set understandable.

## UI Structure

The rendered card contains these regions:

1. **Header** — title, optional host-provided description, and an active-email success badge.
2. **Credentials** — platform API key and act-as email in a responsive two-column grid.
3. **Identity** — optional first name, last name, and avatar URL fields according to the shared header list.
4. **Visitor context** — optional origin URL, IP, country, and visitor ID fields according to the shared header list.
5. **Headers sent** — monospaced preview of the next request's masked headers.
6. **Actions** — status text, Clear, and Save buttons.

Optional fields are rendered by grouping `EMBED_PROXY_OPTIONAL_HEADERS` against the two `GROUPS` entries. This allows the shared header contract to determine which fields exist and where they appear.

## Dependency Boundaries

The component depends on the following shared library contracts:

- `useIsHydrated` supplies the browser-readiness signal.
- `getEmbedProxyAuth`, `setEmbedProxyAuth`, and `clearEmbedProxyAuth` own persisted proxy-auth state.
- `EMBED_PROXY_OPTIONAL_HEADERS` defines optional field names, wire header names, and groups.
- `EmbedProxyAuth` and `EmbedProxyOptionalField` provide the storage and field types.
- `Button`, `Card`, `CardContent`, `Field`, `Input`, and `StatusBadge` provide the design-system presentation layer.

At the repository level, the web application consumes the OpenFrame Frontend Core package from the OpenFrame OSS Library. The pinned package reference recorded for this application is `@flamingo-stack/openframe-frontend-core` at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend web app"] --> Core["OpenFrame Frontend Core"]
    Core --> Panel["ProxyCredentialsPanel"]
    Panel --> AuthStorage["Embed proxy auth storage"]
    Panel --> DesignSystem["Shared UI primitives"]
    App --> HostRequest["Embedded request integration"]
    AuthStorage --> HostRequest
    HostRequest --> Gateway["Chat proxy or gateway"]
```

## Security And Privacy Considerations

- The API key input uses password behavior, disables autocomplete, and disables spell checking.
- The saved key is represented in the UI by its platform prefix and a short suffix; the full secret is not shown in the preview or success message.
- Credentials are persisted in browser `localStorage`, so users should treat the browser profile and origin as sensitive.
- Clearing the panel removes the stored proxy credentials and causes subsequent requests to use the session again.
- Optional visitor data such as IP address, country, and visitor ID can be sensitive. It should be collected and forwarded only when the embedding and gateway privacy model permits it.
- The panel does not determine whether a key is personal or SERVICE, nor does it authorize acting as another user. The receiving platform must validate those rules.
- Origin URLs are constrained to HTTPS except for localhost development origins, reducing accidental use of insecure production origins.

## Operational Guidance

When embedding the panel:

1. Supply `description` with the scope of the credentials, such as the debug or embedding surface where they apply.
2. Ensure the surrounding request integration reads the same stored proxy-auth contract.
3. Keep the gateway's authorization rules authoritative for SERVICE-key impersonation and visitor-context handling.
4. Test hydration in both server-rendered and client-only environments.
5. Verify that clearing the panel removes credentials from the browser storage used by the embedding surface.
6. Test optional-header additions end to end: the shared header list, field copy, validation, persistence, request application, and gateway handling must remain consistent.

## Failure Modes And Diagnostics

| Symptom | Likely cause | Diagnostic focus |
| --- | --- | --- |
| Saved values do not appear after reload | The component has not hydrated, storage is unavailable, or the storage origin changed. | Confirm `useIsHydrated` transitions and inspect the origin's browser storage. |
| Save remains disabled | Email, key, or an optional field is invalid. | Inspect the required fields and the inline optional-field error. |
| A saved key cannot be replaced | The replacement input is empty or an optional validation error remains. | Paste the new key and correct all highlighted fields. |
| Requests still use the session | Credentials were cleared or the host request integration did not apply stored auth. | Check the active badge, storage contents, and the integration that applies proxy auth. |
| Act-as request is rejected | The key is not permitted to act as the selected user. | Check whether the key is personal or SERVICE and inspect gateway authorization. |
| Visitor context is ignored | The request does not use a SERVICE key or the gateway does not forward the fields. | Check key class and gateway header forwarding behavior. |

## Source And Ownership

The authoritative implementation for this module is the OpenFrame OSS Library source file linked in the introduction. This repository consumes that library component through its web application rather than defining a separate local implementation. Changes to the form contract should therefore be coordinated with the shared storage helpers, optional-header contract, request integration, and gateway behavior.
