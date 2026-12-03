# Utils Dismiss Cookie

The Utils Dismiss Cookie module provides the shared persistence primitives for dismissible frontend surfaces. It records the identifier of the last dismissed item, reads that identifier safely, compares it with the currently active item, and removes the stored dismissal when required.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this repository's web application. Its source is [dismiss-cookie.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/dismiss-cookie.ts).

## Purpose and Scope

Utils Dismiss Cookie standardizes dismissal behavior for surfaces such as announcement bars and floating walkthrough videos. Its central rule is identifier matching:

- A stored value represents the identifier of the last dismissed item.
- A surface is dismissed only when the stored identifier equals the active item's identifier.
- An absent active identifier is never considered dismissed.
- A newly published item becomes visible even when an older item's dismissal remains stored.

The module also handles two browser environments:

1. HTTP or HTTPS documents use a cookie as the primary persistence tier.
2. Cookie-averse documents, such as selected native-shell custom schemes, use `localStorage` under the same key as a fallback.

The module is deliberately safe to import in server-rendered code. Pure matching logic works without browser globals, and DOM-touching functions return safely when `document` is unavailable.

## Architecture Overview

The module is a small policy layer around two storage mechanisms. Cookie persistence is preferred because server-rendered code can read cookies, while local storage supplies persistence where the document URL makes cookies unavailable.

```mermaid
flowchart TD
    Caller["Dismissible Surface"] --> Match["isDismissedCookieValue"]
    Caller --> Read["readDismissCookie"]
    Caller --> Write["writeDismissCookie"]
    Caller --> Clear["clearDismissCookie"]
    Caller --> Paint["dismissedBeforePaintScript"]
    Read --> Scheme{"HTTP or HTTPS?"}
    Write --> Scheme
    Scheme -->|"Yes"| Cookie["document.cookie"]
    Scheme -->|"No"| Storage["localStorage fallback"]
    Clear --> Cookie
    Clear --> Storage
    Paint --> Cookie
    Storage --> Adapter["createLocalStorageAdapter"]
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `isDismissedCookieValue` | Applies the identifier-equality rule without accessing the DOM. |
| `readDismissCookie` | Reads and decodes a dismissal from the selected persistence tier. |
| `writeDismissCookie` | Persists an item identifier in the selected persistence tier. |
| `clearDismissCookie` | Removes the value from both tiers. |
| `dismissedBeforePaintScript` | Generates an inline cookie check that can hide a dismissed surface before first paint. |
| `canUseCookies` | Selects the cookie tier from the document URL scheme. It is internal to the module. |
| `fallbackStore` | Creates a typed local-storage adapter using the caller's key. It is internal to the module. |

## Persistence Tiers

### Cookie Tier

For documents whose URL begins with `http:` or `https:`, the module writes a cookie with these attributes:

- The caller-provided name is used as the cookie name.
- The item identifier is encoded with `encodeURIComponent`.
- `path=/` makes the dismissal available across the web application.
- `max-age=31536000` gives the cookie a one-year lifetime.
- `SameSite=Lax` limits cross-site cookie transmission while preserving normal navigation behavior.

The cookie tier is the primary tier wherever cookies can work. This allows server-side code to suppress a dismissed surface during rendering instead of waiting for client hydration.

### Local-Storage Fallback Tier

For non-HTTP(S) documents, the module uses `createLocalStorageAdapter<string>` with the caller-provided name as its key. The adapter validates that loaded data is a string. The fallback has no explicit expiry, so a dismissal in a cookie-averse native shell is effectively permanent until it is cleared or the storage bucket is removed.

The fallback is not a mirror of the cookie. The write path selects one tier, rather than writing to both. This preserves the meaning of clearing a cookie on web documents and avoids two stores disagreeing about whether a surface was dismissed.

```mermaid
flowchart LR
    Document["Document URL"] --> Scheme{"URL starts with http: or https:?"}
    Scheme -->|"Yes"| CookieTier["Cookie tier"]
    Scheme -->|"No"| FallbackTier["Local-storage fallback tier"]
    CookieTier --> Server["Readable by server-rendered code"]
    FallbackTier --> Native["Persistent in cookie-averse document"]
```

## Identifier-Match Semantics

The module does not treat cookie presence as sufficient evidence of dismissal. `isDismissedCookieValue` returns `true` only when both of the following are true:

1. The active identifier is defined and truthy.
2. The stored value is exactly equal to that identifier.

This prevents a dismissal of one announcement or walkthrough from suppressing a later item. Passing an undefined active identifier returns `false`, which means a surface with no active item remains eligible to be shown.

```mermaid
flowchart TD
    Start["Stored value and active identifier"] --> Active{"Active identifier exists?"}
    Active -->|"No"| Visible["Not dismissed"]
    Active -->|"Yes"| Equal{"Stored value equals active identifier?"}
    Equal -->|"Yes"| Hidden["Dismissed"]
    Equal -->|"No"| Visible
```

## Read Flow

`readDismissCookie` follows a fail-open policy. It returns `undefined` when the document is unavailable, the selected store has no value, or the stored value cannot be decoded or parsed.

For the cookie tier, the function:

1. Splits `document.cookie` on `; `.
2. Finds the entry beginning with the exact `${name}=` prefix.
3. Decodes the value with `decodeURIComponent`.
4. Returns `undefined` if decoding throws, including malformed percent-encoding.

For the fallback tier, it loads the typed string value from the local-storage adapter. The adapter absorbs invalid JSON or unusable stored data, so callers receive the same `undefined` result for an unreadable fallback value.

Failing open is intentional: an unreadable dismissal should show the surface rather than permanently hiding it because a storage read failed.

```mermaid
flowchart TD
    ReadStart["readDismissCookie"] --> DocumentCheck{"document exists?"}
    DocumentCheck -->|"No"| ReadAbsent["Return undefined"]
    DocumentCheck -->|"Yes"| Tier{"Cookie tier available?"}
    Tier -->|"No"| LoadStorage["Load typed local-storage value"]
    Tier -->|"Yes"| FindCookie["Find exact cookie name"]
    FindCookie --> Found{"Cookie found?"}
    Found -->|"No"| ReadAbsent
    Found -->|"Yes"| Decode["Decode cookie value"]
    Decode --> DecodeResult{"Decode succeeds?"}
    DecodeResult -->|"No"| ReadAbsent
    DecodeResult -->|"Yes"| ReturnValue["Return identifier"]
    LoadStorage --> StorageResult{"Valid value loaded?"}
    StorageResult -->|"No"| ReadAbsent
    StorageResult -->|"Yes"| ReturnValue
```

## Write Flow

`writeDismissCookie` persists the caller's identifier only when `document` exists. It selects the storage tier using the document URL scheme:

- On HTTP(S), it writes the encoded identifier to a one-year cookie.
- On a non-HTTP(S) document, it saves the identifier through the local-storage adapter.
- During server rendering, it performs no work because there is no document.

The function does not validate the identifier's business meaning. The caller is responsible for supplying the identifier of the currently dismissible item.

```mermaid
sequenceDiagram
    participant Surface as Dismissible Surface
    participant Module as Utils Dismiss Cookie
    participant Browser as Browser Storage
    Surface->>Module: writeDismissCookie(name, id)
    Module->>Module: Check document availability
    Module->>Module: Select tier from document URL
    alt HTTP(S) document
        Module->>Browser: Write encoded cookie with one-year max age
    else Cookie-averse document
        Module->>Browser: Save string in local storage
    end
```

## Clear Behavior

`clearDismissCookie` removes a dismissal from both tiers, regardless of which tier the current document uses. This differs from writing, where the module deliberately chooses one tier.

The two-tier clear is unconditional because a clear operation must not leave a stale value in the other store. The function performs no write that could resurrect a dismissal:

- The local-storage adapter is cleared.
- The cookie is expired with `max-age=0` and `path=/`.

The implementation does not attempt to migrate data when a shell changes its serving scheme. A scheme change can move the application to a different origin and therefore a different storage bucket; the old bucket is not reachable by this clear operation.

## Pre-Paint Dismissal

`dismissedBeforePaintScript` creates a self-executing inline script intended to run early in the document body. It addresses a specific rendering problem: a page may be rendered identically for every visitor, including through a cache or CDN, so the server cannot always personalize the initial markup from the request cookie.

The generated script:

1. Builds the exact cookie-name prefix.
2. Scans the document cookie string.
3. Decodes candidate values with `decodeURIComponent`.
4. Compares the decoded value with the active item identifier.
5. Sets the supplied attribute on `document.documentElement` when the identifiers match.
6. Does nothing when a read, decode, or DOM operation throws.

The host's CSS is expected to hide the dismissible surface when that attribute is present. This keeps a previously dismissed surface from painting briefly and then disappearing during hydration, avoiding both a flash and a layout shift.

This helper intentionally checks only the cookie tier. Cookie-averse native shells are not cached web pages and use the regular client-side fallback path instead.

```mermaid
flowchart TD
    Page["Cached or shared page response"] --> Script["Pre-paint dismissal script"]
    Script --> Cookie["Read and decode cookie"]
    Cookie --> Match{"Cookie value matches active id?"}
    Match -->|"Yes"| Attribute["Set root dismissal attribute"]
    Match -->|"No"| Paint["Allow surface to paint"]
    Attribute --> Css["Host CSS hides surface"]
    Css --> Stable["No hydration flash or layout shift"]
```

## Server- and Client-Side Boundaries

The module has no client-only directive because its responsibilities span rendering environments:

- `isDismissedCookieValue` is pure and can run in server code.
- The hub's root layout can use the pure rule with a server-readable cookie value to avoid rendering a dismissed surface.
- `readDismissCookie`, `writeDismissCookie`, and `clearDismissCookie` guard access to `document` and therefore safely no-op during server rendering.
- `dismissedBeforePaintScript` returns a string and does not access browser globals while generating that string.

Consumers should not assume that a client-side read can recover a server-side cookie in every environment. The module's tier selection is based on the document URL scheme, and server-side code can only participate directly in the cookie tier.

## API Reference

### `isDismissedCookieValue`

```typescript
isDismissedCookieValue(cookieValue: string | undefined, id: string | undefined): boolean
```

Returns `true` only when `id` is defined and exactly equals `cookieValue`.

### `readDismissCookie`

```typescript
readDismissCookie(name: string): string | undefined
```

Reads the dismissal identifier from the selected tier. Returns `undefined` when the document is unavailable, no value exists, or the stored value is unreadable.

### `writeDismissCookie`

```typescript
writeDismissCookie(name: string, id: string): void
```

Stores an identifier in the cookie tier for HTTP(S) documents or in the local-storage fallback for cookie-averse documents. It is a no-op without `document`.

### `clearDismissCookie`

```typescript
clearDismissCookie(name: string): void
```

Clears both the local-storage value and the cookie value. It is a no-op without `document`.

### `dismissedBeforePaintScript`

```typescript
dismissedBeforePaintScript(name: string, id: string, attribute: string): string
```

Returns an inline script string that sets `attribute` on the document root when the cookie contains the matching identifier. The script is fail-open and ignores errors.

## Integration Guidance

When adding a dismissible surface:

1. Define a stable storage key for the surface family.
2. Give each published or displayed item a stable identifier.
3. Read the stored identifier and compare it with the active identifier using `isDismissedCookieValue`.
4. On user dismissal, call `writeDismissCookie` with the active identifier.
5. If the surface is rendered from a cacheable page and must not flash, place the result of `dismissedBeforePaintScript` early in the document and make the host CSS respond to its attribute.
6. Use `clearDismissCookie` in tests, stories, or explicit reset flows.
7. Treat an unreadable value as not dismissed and allow the surface to render.

Avoid implementing a second cookie format, a second local-storage key, or a parallel expiration policy for the same surface. The module's shared semantics are specifically intended to keep announcement, walkthrough, and future dismissible surfaces consistent.

## Operational Considerations

- **Cookie blocking:** HTTP(S) documents whose cookies are blocked remain on the cookie tier. The surface can reappear, which preserves the user's choice to block cookies rather than silently introducing another persistence mechanism.
- **Malformed values:** Cookie decoding and fallback parsing fail open, so malformed data does not prevent the surface from being shown.
- **Native shells:** Non-HTTP(S) documents use local storage because `document.cookie` may silently ignore writes and return an empty string.
- **Lifetime differences:** Cookie dismissals expire after one year; fallback dismissals have no module-defined expiry.
- **Key reuse:** The same caller-provided name is used as the cookie name and fallback storage key, allowing callers to reason about one logical dismissal without maintaining separate names.
- **Visibility after updates:** Because matching uses the item identifier rather than presence, publishing a new identifier naturally re-enables the surface.

## Dependency And Ownership Summary

Utils Dismiss Cookie is an application-facing utility assembled from the OpenFrame frontend core library. Its direct implementation dependency is the library's local-storage adapter, which provides typed fallback persistence and absorbs invalid stored data. The module itself owns the dismissal policy, cookie encoding, scheme selection, clearing behavior, and pre-paint script generation.

The source implementation is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib) and consumed through the pinned `@flamingo-stack/openframe-frontend-core` artifact used by OpenFrame OSS Frontend.
