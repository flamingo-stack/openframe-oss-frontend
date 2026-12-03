# Utils First Touch Attribution

## Overview

The Utils First Touch Attribution module preserves the attribution context from a visitor's first landing page and makes it available to later form submissions. It captures selected campaign parameters, the landing page path, and a capture timestamp in per-tab session storage. Subsequent submit payloads can merge that record without overwriting values explicitly collected by the form.

The module is implemented in the shared OpenFrame Frontend Core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package. The implementation source is [`first-touch-attribution.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/first-touch-attribution.ts).

## Why This Module Exists

Server-side attribution extraction commonly examines the submitted request body and, as a fallback, the `referer` header. The `referer` header identifies the page from which a form was submitted, not necessarily the page where the visitor first arrived. A visitor can land on a URL containing campaign parameters, navigate through several pages, and eventually submit a form with a clean referrer.

Utils First Touch Attribution addresses that gap by capturing attribution on the first page view and replaying it into later submit bodies. The server can continue to prefer body-supplied attribution over referrer-derived values, so the client-side utility does not require a server-side protocol change.

## Responsibilities

The module has six primary responsibilities:

- Define the supported attribution record shape through `FirstTouchAttribution`.
- Extract a controlled set of campaign parameters from a URL with `parseAttributionFromUrl`.
- Capture the first non-empty attribution record with `captureFirstTouchAttribution`.
- Read the current per-tab record with `getFirstTouchAttribution`.
- Merge stored values into a submit body with `withFirstTouchAttribution`.
- Remove the stored record with `clearFirstTouchAttribution`.

It also sanitizes the landing page value before storage and validates records loaded from Web Storage.

## Architecture Overview

The module is a small client-side boundary around URL parsing, storage, and form-payload enrichment. It delegates storage mechanics to the shared `createLocalStorageAdapter` utility rather than accessing Web Storage directly.

```mermaid
flowchart LR
    Browser["Browser Page View"] --> Capture["captureFirstTouchAttribution"]
    Capture --> Parse["parseAttributionFromUrl"]
    Capture --> Sanitize["sanitizeLandingUrl"]
    Capture --> Adapter["createLocalStorageAdapter"]
    Adapter --> Session["sessionStorage"]
    Form["Form Submit"] --> Merge["withFirstTouchAttribution"]
    Merge --> Read["getFirstTouchAttribution"]
    Read --> Adapter
    Merge --> Payload["Enriched Submit Body"]
```

### Dependency Boundary

The only implementation dependency shown in the supplied source is `createLocalStorageAdapter` from the shared `local-storage-adapter` utility. That adapter provides `load`, `save`, `clear`, and key resolution while handling unavailable storage, malformed JSON, and storage write failures.

The attribution module configures the adapter with:

- Key: `of.first_touch_attribution`.
- Backend: `session`.
- Diagnostic tag: `[first-touch-attribution]`.
- A runtime validator that permits only allowlisted keys with string values.

This dependency is supplied by the OpenFrame Frontend Core artifact rather than implemented in this repository's application layer.

## Data Model

`FirstTouchAttribution` is an object whose fields are all optional strings:

| Field | Meaning |
| --- | --- |
| `utm_source` | Traffic source, such as a campaign publisher. |
| `utm_medium` | Marketing medium. |
| `utm_campaign` | Campaign identifier or name. |
| `utm_content` | Content or creative identifier. |
| `utm_term` | Search or targeting term. |
| `rdt_cid` | Reddit Ads click identifier. |
| `landing_url` | Sanitized landing page containing only the origin and pathname. |
| `captured_at` | ISO timestamp for the first successful capture. |

The storage key is exported as `FIRST_TOUCH_ATTRIBUTION_KEY` and is set to `of.first_touch_attribution`.

## Supported Attribution Parameters

The URL parser recognizes only the following query parameters:

```typescript
const TRACKED_PARAMS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'rdt_cid',
] as const;
```

For each parameter, the parser reads the first URL value, trims surrounding whitespace, and stores it only when the result is non-empty. Unknown query parameters are ignored.

Invalid URLs are treated as having no attribution and return an empty object. Parsing is intentionally tolerant so malformed input cannot prevent the surrounding page or form from functioning.

## Landing URL Sanitization

The landing page is reduced to `origin + pathname`. Query strings and fragments are always discarded, rather than selectively filtering supposedly safe parameters.

This is a security boundary. A raw browser URL can contain OAuth codes, state values, magic-link tokens, password-reset tokens, access tokens in fragments, email addresses, or other personally identifiable information. The attribution record is later spread into request bodies and may be forwarded to CRM integrations. Storing only the origin and pathname prevents those unrelated values from being copied into downstream systems.

Non-HTTP and non-HTTPS schemes are rejected. Invalid URL strings also produce `undefined` instead of throwing.

```mermaid
flowchart TD
    Url["Landing URL"] --> ParseUrl["Parse as URL"]
    ParseUrl --> ValidScheme{"HTTP or HTTPS?"}
    ValidScheme -->|"No"| Omit["Omit landing_url"]
    ValidScheme -->|"Yes"| KeepPath["Keep origin and pathname"]
    KeepPath --> DropQuery["Drop query and fragment"]
    DropQuery --> SafeLanding["Sanitized landing_url"]
```

## Capture Lifecycle

`captureFirstTouchAttribution` is safe to invoke on every page view. Its behavior is:

1. Return `{}` during server-side rendering when `window` is unavailable.
2. Create a session-backed adapter.
3. Load the existing record.
4. Return the existing record unchanged when any stored fields are present.
5. Read the supplied `options.url`, or use `window.location.href` when no URL is supplied.
6. Parse the tracked parameters.
7. Return `{}` when no tracked parameters are present.
8. Add the sanitized landing page when available.
9. Add an ISO `captured_at` timestamp.
10. Save the new record.
11. Read the record back and return only what storage verifiably persisted.

The read-after-write step is significant. The adapter deliberately swallows storage errors, including blocked storage and quota failures. Returning an in-memory record after a failed write would make the current page appear attributed while later pages could not recover the same data.

```mermaid
flowchart TD
    Start["Page View"] --> SSR{"Browser available?"}
    SSR -->|"No"| EmptySsr["Return empty object"]
    SSR -->|"Yes"| Load["Load session record"]
    Load --> Existing{"Record exists?"}
    Existing -->|"Yes"| Preserve["Return existing first touch"]
    Existing -->|"No"| Parse["Parse tracked parameters"]
    Parse --> HasParams{"Any attribution?"}
    HasParams -->|"No"| Empty["Return empty object"]
    HasParams -->|"Yes"| Build["Build record"]
    Build --> Save["Save to session storage"]
    Save --> Verify["Load record again"]
    Verify --> Result["Return persisted record or empty object"]
```

## First-Touch Invariant

The first non-empty record wins. Once a record is present, later calls with different campaign parameters are ignored. This preserves the original acquisition source instead of changing attribution when the visitor later returns through a bookmark, direct URL, or another campaign.

The function is idempotent for a given session: calling it repeatedly does not refresh `captured_at`, replace values, or change the landing page.

## Session Scope and Privacy Model

The module intentionally uses `sessionStorage`, even though the underlying adapter is named `createLocalStorageAdapter`.

Session scope provides three properties:

- The record represents a single visit rather than a long-lived visitor identifier.
- The record disappears when the browser tab or session ends, reducing persistence and consent concerns.
- Storage is isolated per tab, avoiding the cross-tab race that would occur if two tabs loaded an empty `localStorage` record and then both attempted to write a first touch.

The module does not offer a local-storage option. Web Storage has no compare-and-swap operation, so a shared `localStorage` backend could not reliably preserve the first-write invariant. If cross-session attribution is required in the future, it should be designed as a server-side cookie or another atomic server-controlled mechanism.

## Storage Validation

Values loaded from session storage are not trusted merely because they are JSON. The adapter validator requires all of the following:

- The parsed value is a non-null object.
- The parsed value is not an array.
- Every key belongs to the module's allowlist.
- Every value is a string.

The allowlist contains the tracked parameters plus `landing_url` and `captured_at`. Invalid stored values cause `load()` to return `null`, preventing arbitrary keys or non-string values from being spread into an API payload.

## Submit-Payload Enrichment

`withFirstTouchAttribution` reads the persisted record and merges it with a caller-provided body. The caller's body is spread last, so explicit form values take precedence over stored attribution.

After merging, entries whose values are `undefined`, `null`, or the empty string are removed. This keeps empty optional fields out of the resulting request body while retaining other falsy values, such as `false` or `0`.

```typescript
const body = withFirstTouchAttribution({
  email,
  name,
  utm_source: explicitlyCollectedSource,
});

await fetch('/api/submit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
```

The utility does not make network requests, submit forms, or decide how the server uses attribution. It only returns an enriched object for the caller to serialize or pass to an API client.

```mermaid
sequenceDiagram
    participant Visitor as Visitor
    participant Page as Page Runtime
    participant Storage as Session Storage
    participant Form as Form Handler
    participant Api as Application API
    Visitor->>Page: Open URL with campaign parameters
    Page->>Storage: Load existing first-touch record
    Storage-->>Page: Empty or existing record
    Page->>Storage: Save first record when empty
    Visitor->>Form: Submit form later
    Form->>Storage: Read first-touch record
    Storage-->>Form: Stored attribution
    Form->>Form: Merge stored values, then apply explicit body values
    Form->>Api: Send enriched submit body
```

## Public API

### `FirstTouchAttribution`

The exported interface describing the persisted and replayed record. Every field is optional, allowing partial attribution records when only some campaign parameters are present.

### `captureFirstTouchAttribution(options?)`

Captures attribution from `options.url` or the current browser location. It preserves an existing first-touch record, is a no-op during SSR, and returns the record confirmed by a read-after-write.

### `getFirstTouchAttribution()`

Returns the validated session record, or `{}` when no record exists, the record is invalid, storage is unavailable, or the function runs during SSR.

### `withFirstTouchAttribution(body)`

Returns a copy of the supplied body enriched with stored attribution. Explicit values in `body` take precedence. Empty, null, and undefined values are removed from the merged result.

### `parseAttributionFromUrl(url)`

Extracts the supported campaign parameters from a URL. It returns `{}` for invalid URLs or URLs without non-empty tracked values.

### `clearFirstTouchAttribution()`

Clears the session record. It is available for tests and for a consent-withdrawal flow. During SSR it returns without performing any operation.

### `sanitizeLandingUrl(url)`

Reduces an HTTP or HTTPS URL to its origin and pathname. It returns `undefined` for invalid URLs or unsupported schemes. Although included in the implementation file and used by capture, it is the narrow security-focused helper for preventing raw URL persistence.

## Runtime and SSR Behavior

All public operations that touch storage guard against the absence of `window`. This matters because the shared utility is imported by server-safe consumers and may be evaluated during SSR. There is no module-scope browser access.

The adapter also resolves the storage backend at call time. If session storage is unavailable, reads return `null` and writes and clears become no-ops, with diagnostic warnings handled by the adapter when the browser exposes a failing storage implementation.

## Error Handling and Failure Modes

| Condition | Behavior |
| --- | --- |
| Invalid URL | Parsing or sanitization returns an empty result or `undefined`; no exception escapes. |
| No tracked parameters | Capture returns `{}` and does not create a record. |
| SSR or no `window` | Read, capture, and clear avoid browser access. |
| Missing storage | Reads return no record; writes do not report a false success because capture verifies persistence. |
| Storage quota or write failure | The adapter warns and capture returns `{}` after verification fails. |
| Malformed JSON | The adapter warns and treats the record as unavailable. |
| Invalid stored shape | Validation rejects the record and prevents replay. |
| Later URL with different attribution | Existing first-touch data is returned unchanged. |

## Integration Guidance

Applications should call `captureFirstTouchAttribution` at the earliest appropriate client-side page-view point, before a visitor can navigate away from the campaign landing URL. They should call `withFirstTouchAttribution` when constructing each supported conversion or lead-submission body.

A typical integration sequence is:

1. Run capture after the browser location is available.
2. Let the visitor navigate normally.
3. Build the form body from explicit form fields.
4. Pass that body through `withFirstTouchAttribution`.
5. Serialize and submit the returned object.
6. Clear the record only when the product flow requires removal, such as an approved consent-withdrawal path or test teardown.

Do not store or replay `window.location.href` directly. Do not replace the session-backed adapter with ad hoc storage access. Do not call capture only at form submission time, because the original campaign query may no longer be present.

## Testing Considerations

Tests should cover both the pure URL behavior and browser-backed lifecycle behavior:

- Parsing each supported parameter and trimming whitespace.
- Ignoring unknown parameters and empty values.
- Handling malformed URLs and unsupported schemes.
- Removing query strings and fragments from `landing_url`.
- Returning an empty object during SSR.
- Capturing only when attribution is present.
- Preserving the first record across later capture calls.
- Returning the record read back from storage after saving.
- Handling unavailable, blocked, malformed, or quota-exceeded storage.
- Rejecting planted records with unknown keys, arrays, non-string values, or null values.
- Ensuring explicit form fields override stored fields.
- Removing null, undefined, and empty-string fields after merging.
- Clearing the record successfully.

The shared adapter's `backend: 'session'` configuration should be reflected in test setup so tests model the per-tab lifecycle rather than cross-tab local storage.

## Security and Privacy Notes

The module treats attribution as data that will be copied into API requests and potentially CRM records. Its protections are therefore deliberate:

- The tracked key set is explicit.
- The stored object shape is validated on every read.
- The raw landing URL is never persisted.
- Query strings and fragments are discarded wholesale.
- Storage is session-scoped.
- No visitor identifier is generated or persisted by this module.
- Form-provided values override stored values, allowing the application to honor explicit user input.

These controls reduce accidental propagation of credentials, reset tokens, access tokens, and unrelated personal data while retaining the campaign context needed for first-touch reporting.

## Source And Ownership

The implementation belongs to the `openframe-oss-lib` repository's OpenFrame Frontend Core artifact. This repository consumes that artifact at the pinned package reference recorded in the repository ecosystem metadata. Application code should treat the exported functions as the integration surface and should not duplicate their storage, parsing, or sanitization logic.
