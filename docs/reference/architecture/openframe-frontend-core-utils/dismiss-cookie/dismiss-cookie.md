# Dismiss Cookie

The Dismiss Cookie module provides the shared persistence primitives for dismissible frontend surfaces. It records the identifier of the most recently dismissed item, restores that identifier on later mounts, and removes it when a test or story needs a clean state.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/dismiss-cookie.ts). OpenFrame OSS Frontend consumes that artifact at `0.0.1124` through the `pkg.pr.new` dependency shown in the repository ecosystem metadata.

## Purpose and Scope

Dismiss Cookie standardizes one policy across announcement bars, floating walkthrough videos, and future dismissible surfaces:

- A dismissal is tied to an item identifier, not merely to the presence of stored data.
- A newly published identifier becomes visible even when an older identifier was dismissed.
- HTTP and HTTPS documents use a cookie as the primary persistence tier.
- Cookie-averse documents, such as supported native-shell schemes, use `localStorage` under the same key.
- Reads fail open: missing, malformed, or unreadable state is treated as not dismissed.
- A server or an early inline script can apply the same identifier-match rule before the first paint.

The module does not render UI, decide which surface is active, or define the CSS that hides a pre-dismissed surface. Those responsibilities remain with the consuming application.

## Architecture Overview

Dismiss Cookie is a small, platform-aware utility layer. Its public functions share a key and an identifier contract, while private helpers select the persistence tier and construct the fallback adapter.

```mermaid
flowchart TD
    Surface["Dismissible Surface"] --> Read["readDismissCookie"]
    Surface --> Match["isDismissedCookieValue"]
    Surface --> Write["writeDismissCookie"]
    Surface --> Clear["clearDismissCookie"]
    PageShell["Server or Page Shell"] --> Paint["dismissedBeforePaintScript"]
    Read --> Select{"Document Scheme?"}
    Write --> SelectWrite{"Document Scheme?"}
    Select --> CookieRead["document.cookie"]
    Select --> StorageRead["localStorage Adapter"]
    SelectWrite --> CookieWrite["Cookie Tier"]
    SelectWrite --> StorageWrite["localStorage Fallback"]
    Clear --> CookieClear["Expire Cookie"]
    Clear --> StorageClear["Clear Fallback Key"]
    Paint --> CookieRead
```

The module imports `createLocalStorageAdapter` from the sibling `local-storage-adapter` utility in the same frontend-core library. That adapter supplies validated, exception-safe storage operations for the fallback tier. The cookie tier is implemented directly in this module so that its encoding, expiry, path, and same-site policy remain explicit.

## Public API

### `isDismissedCookieValue`

`isDismissedCookieValue(cookieValue: string | undefined, id: string | undefined): boolean` applies the core comparison rule. It returns `true` only when an active identifier exists and exactly equals the stored value.

This means the following states are not dismissed:

- No active item identifier exists.
- No stored value exists.
- The stored value belongs to an older item.
- The stored value is different from the active item identifier.

The helper is pure and does not access the DOM. It can therefore be used by server-rendered code, including a root layout that reads a request cookie to avoid rendering a dismissed surface.

### `readDismissCookie`

`readDismissCookie(name: string): string | undefined` reads the value associated with `name`.

Behavior:

1. On the server, where `document` is unavailable, it returns `undefined`.
2. On a cookie-averse document, it loads a string from the fallback `localStorage` adapter.
3. On an HTTP or HTTPS document, it finds the cookie entry with the requested name.
4. It decodes the cookie value with `decodeURIComponent`.
5. It returns `undefined` when the entry is absent, malformed, or unreadable.

A malformed percent-encoded cookie causes `decodeURIComponent` to throw a `URIError`; the function catches that failure and fails open. This prevents corrupted client state from permanently hiding the surface.

### `writeDismissCookie`

`writeDismissCookie(name: string, id: string): void` stores the dismissed item identifier.

For HTTP and HTTPS documents, it writes a cookie with these attributes:

- `path=/`, making the value available throughout the site.
- `max-age=31536000`, giving the cookie a one-year lifetime.
- `SameSite=Lax`, limiting cross-site transmission while retaining normal same-site navigation behavior.
- `encodeURIComponent(id)`, preserving cookie-safe encoding for arbitrary identifier text.

For cookie-averse documents, it writes the identifier to `localStorage` using the same key. It does not write both tiers. Cookies remain the authoritative tier wherever they work because server-rendered code can read them, while writing both tiers would make a later cookie clear incomplete.

### `clearDismissCookie`

`clearDismissCookie(name: string): void` removes the dismissal from both possible tiers:

- It clears the fallback storage key.
- It expires the cookie by writing the same name with `max-age=0` and `path=/`.

The unconditional two-tier clear is intentional. The active tier controls writes and reads, but clearing both tiers prevents stale state from surviving a test, story, or environment transition. The helper is not intended to migrate state when a native shell changes its serving scheme; that change can move data into an origin-specific storage bucket that the new origin cannot access.

### `dismissedBeforePaintScript`

`dismissedBeforePaintScript(name: string, id: string, attribute: string): string` returns a self-contained inline script string.

A host can place the generated script early in the document body. The script:

1. Builds the same `name=` prefix used by the cookie reader.
2. Scans `document.cookie`.
3. Decodes the stored value.
4. Compares it to the supplied item identifier.
5. Sets `attribute` on the document root only on an exact match.

The host's CSS can use that root attribute to hide the dismissed surface before the browser paints it. This avoids a flash of already-dismissed content and the resulting layout shift on pages whose HTML is rendered identically for all visitors or cached by a CDN.

The script is deliberately cookie-only. Native-shell documents are not treated as cached web pages, and the fallback storage tier is not read during this pre-paint path. Any error is swallowed, leaving the surface visible rather than risking permanent suppression.

## Storage Tiers and Scheme Selection

The private `canUseCookies` helper makes the tier decision from `document.URL`, not from `window.location` and not from a write probe. Cookies are considered usable only when the document URL starts with `http:` or `https:`.

```mermaid
flowchart TD
    Start["Dismissal Operation"] --> Document{"document Available?"}
    Document -->|"No"| Server["Return Undefined or No-op"]
    Document -->|"Yes"| Scheme{"URL Starts With http or https?"}
    Scheme -->|"Yes"| CookieTier["Use Cookie Tier"]
    Scheme -->|"No"| FallbackTier["Use localStorage Fallback"]
    CookieTier --> MatchCookie["Read, Write, or Match Cookie"]
    FallbackTier --> MatchStorage["Read or Write Same-Key Storage Value"]
```

This scheme-based decision covers the documented native-shell cases:

- Tauri on macOS and Linux uses `tauri://localhost` and therefore uses the fallback tier.
- Capacitor on iOS uses `capacitor://localhost` and therefore uses the fallback tier.
- Tauri on Windows and Capacitor on Android use HTTP or HTTPS and remain on the cookie tier.

The implementation intentionally does not detect cookies blocked by user or enterprise policy on an HTTP or HTTPS origin. Such documents stay on the cookie tier, and the surface can reappear when the browser refuses cookie persistence. The module also accepts the known limitation that `about:blank` and `about:srcdoc` use the fallback tier even when their creator's origin can provide cookies.

## Dismissal Lifecycle

A consumer typically reads the stored identifier, compares it with its active item, and writes the active identifier after the user dismisses the surface.

```mermaid
sequenceDiagram
    participant Browser
    participant Surface
    participant DismissCookie
    participant Store
    Browser->>Surface: Mount with active item id
    Surface->>DismissCookie: readDismissCookie(name)
    DismissCookie->>Store: Read cookie or fallback value
    Store-->>DismissCookie: Stored item id or no value
    DismissCookie-->>Surface: Value or undefined
    Surface->>DismissCookie: isDismissedCookieValue(value, active id)
    alt Exact identifier match
        DismissCookie-->>Surface: true
        Surface-->>Browser: Keep surface hidden
    else Missing or different identifier
        DismissCookie-->>Surface: false
        Surface-->>Browser: Show surface
        Browser->>Surface: User selects dismiss
        Surface->>DismissCookie: writeDismissCookie(name, active id)
        DismissCookie->>Store: Persist active item id
    end
```

The identifier match is what allows content updates to be shown. If item `release-1` is dismissed and the active item changes to `release-2`, the stored value remains useful history but does not suppress the new item.

## First-Paint Suppression

For server-rendered or CDN-cached pages, the request that produces the page may not have access to the visitor's cookie. The pre-paint helper provides a client-side bridge that runs before hydration.

```mermaid
flowchart LR
    Html["Initial HTML"] --> Script["Generated Pre-Paint Script"]
    Script --> Cookie["Read Encoded Cookie"]
    Cookie --> Compare{"Stored Value Equals Active Id?"}
    Compare -->|"Yes"| Attribute["Set Root Attribute"]
    Compare -->|"No"| Visible["Leave Surface Visible"]
    Attribute --> Css["Host CSS Hides Surface"]
    Css --> Paint["First Paint Without Flash"]
    Visible --> Paint
```

The script duplicates the cookie tier's matching and encoding rules rather than treating any cookie value as a dismissal. Its `try`/`catch` boundary is also part of the behavior contract: a parsing problem must fail open and preserve discoverability.

## Error Handling and Safety Properties

### Fail-Open Reads

Both read paths treat unavailable state as not dismissed. This is important for reveal paths: an uncaught storage or decoding error could hide content permanently or interrupt mounting. The cookie reader catches invalid percent encoding, while the local-storage adapter validates that a parsed fallback value is a string and handles parse failures internally.

### No Cross-Tier Mirroring

The fallback tier is not a synchronized copy of the cookie. Only one tier is written for a given document scheme. This preserves the cookie's role as the only server-readable representation and prevents a cookie clear from appearing successful while a second tier still suppresses the surface.

### Identifier-Based Suppression

The stored value is an item identifier, not a boolean. This prevents a dismissal of an old announcement or walkthrough from suppressing a later publication under the same surface key.

### Safe Cookie Encoding

Writes encode identifiers with `encodeURIComponent`, and reads decode them with `decodeURIComponent`. The pre-paint script uses the same encoded representation. Invalid encoded data is ignored rather than propagated.

### DOM Guards

Every DOM-touching public helper returns early when `document` is unavailable. This keeps the module importable in server-rendered environments and permits the pure comparison helper to be shared by server and client code without a client-only module directive.

## Integration Guidance

A consuming surface should:

1. Choose a stable cookie name for the surface.
2. Assign a distinct identifier to each publishable item.
3. Read the stored identifier when deciding whether the active item is visible.
4. Use `isDismissedCookieValue` rather than checking whether a value merely exists.
5. Call `writeDismissCookie` only after the user explicitly dismisses the active item.
6. Call `clearDismissCookie` in tests or stories that need to reset state.
7. If the page is rendered before hydration, generate `dismissedBeforePaintScript` and pair its attribute with host CSS.

Do not add a second dismissal encoding, a second storage key, or a separate cookie-presence rule for a new dismissible surface. The module is intended to remain the single implementation of dismissal semantics.

## Operational Considerations

The cookie tier expires after one year. The local-storage fallback has no expiry envelope and is therefore permanent until cleared or until the browser or native shell removes the storage bucket. This difference is intentional: adding a second expiration format would create a policy that the current module does not require.

A change to the cookie name is a data migration from the consumer's perspective: existing users will no longer have a value under the new name and may see the surface again. A change to an item identifier is also meaningful: it publishes a new item without requiring the previous dismissal to be cleared.

## Source Reference

The complete implementation and inline rationale are maintained in the OpenFrame OSS Library:

- [dismiss-cookie.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/dismiss-cookie.ts)
- [OpenFrame OSS Frontend repository](https://github.com/flamingo-stack/openframe-oss-frontend)
