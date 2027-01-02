# Same Page Hash Nav

The Same Page Hash Nav module provides the browser-side primitives used for reliable in-page navigation. It coordinates URL fragments, history entries, hash-bound state, anchor resolution, and smooth scrolling while preserving the distinction between user navigation and scroll-position synchronization.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package and is implemented in [`same-page-hash-nav.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/same-page-hash-nav.ts).

## Purpose and Scope

Same-page navigation is more subtle than assigning a fragment to the browser location. The application must account for several concerns at once:

- A hash may identify an element directly, through a percent-encoded identifier, or through a normalized heading identifier.
- Sticky global and section headers can cover the target after scrolling.
- `history.pushState` and `history.replaceState` do not emit the native `hashchange` event.
- A scroll spy should update the URL without creating history entries or triggering a second navigation scroll.
- Browser history restoration may already have positioned the reader at a synchronized hash.
- Malformed fragments containing multiple hash characters must be reduced to one canonical fragment.

The module therefore exposes two complementary paths:

1. `navigateSamePageHash` performs an explicit same-page navigation.
2. `replaceLocationHash` records the current reader position or tab state without navigating.

## Architecture Overview

The module is a small coordination layer over two neighboring utilities from the same frontend core library:

- `anchor-id` supplies normalized heading lookup through `findAnchorElementByNormalizedId`.
- `scroll-into-view` performs scrolling with a configurable header offset through `scrollElementIntoView`.

```mermaid
flowchart TD
    Caller["Navigation caller or scroll spy"] --> Coordinator["Same Page Hash Nav"]
    Coordinator --> Parser["normalizeHashFragment"]
    Coordinator --> Resolver["getHashTargetElement"]
    Resolver --> DomLookup["Direct and decoded DOM lookup"]
    Resolver --> AnchorLookup["Normalized heading lookup"]
    Coordinator --> History["Browser history API"]
    Coordinator --> Events["hashchange or locationhashsync"]
    Coordinator --> Scroller["scrollElementIntoView"]
    AnchorLookup --> AnchorUtility["anchor-id utility"]
    Scroller --> ScrollUtility["scroll-into-view utility"]
```

## Public API

### `NavigateSamePageHashOptions`

`NavigateSamePageHashOptions` configures explicit same-page navigation:

- `headerOffset?: number` subtracts pixels for sticky page chrome. The default is `0`.
- `history?: 'push' | 'replace'` selects whether navigation creates a history entry. The default is `'push'`. Use `'replace'` for table-of-contents-style navigation when each click should overwrite the current entry.

### `normalizeHashFragment`

```typescript
function normalizeHashFragment(hash: string): string
```

Returns only the first fragment segment. The function preserves the leading hash and returns an empty string for an empty input.

| Input | Output |
| --- | --- |
| `''` | `''` |
| `'#overview'` | `'#overview'` |
| `'#overview#details'` | `'#overview'` |

The same normalization is used before URL updates and before target lookup, keeping the address bar and DOM resolution consistent.

### `getHashTargetElement`

```typescript
function getHashTargetElement(id: string): HTMLElement | null
```

Resolves an element for a hash identifier using three ordered passes:

1. **Raw lookup:** calls `document.getElementById(id)`, covering ordinary anchors.
2. **Decoded lookup:** calls `decodeURIComponent` and retries if decoding changes the identifier. Malformed escape sequences are ignored after the raw lookup fails.
3. **Normalized lookup:** delegates to `findAnchorElementByNormalizedId(decoded, document)` to handle heading IDs whose authored slug differs from the application’s normalized form.

The function returns `null` for an empty identifier or when no element matches. It assumes a browser document and is intended for client-side code.

### `navigateSamePageHash`

```typescript
function navigateSamePageHash(
  target: string,
  options?: NavigateSamePageHashOptions,
): boolean
```

Attempts to claim a hash navigation when `target` resolves to the current origin, pathname, and query string. The target may be either:

- A bare fragment such as `#settings`.
- An origin-stripped path such as `/account?view=profile#settings`.

The return value identifies ownership of the navigation:

- `true`: the helper handled a same-page target and performed the appropriate scroll.
- `false`: the target is cross-page, malformed, or otherwise not owned by this helper. The caller can pass it to a router or normal link handling.

A hash-less target is claimed only when it is an exact re-click of the current URL. This prevents the helper from accidentally intercepting a route transition without a fragment.

### `replaceLocationHash`

```typescript
function replaceLocationHash(id: string | null): void
```

Updates the current URL fragment with `history.replaceState` without adding a history entry, scrolling, or emitting `hashchange`. It is the writer for scroll-spy state and URL-addressable tabs.

The function records the resulting hash in the current history entry under a private state key. It dispatches `locationhashsync` only when the visible hash actually changes.

### `isScrollSyncedHash`

```typescript
function isScrollSyncedHash(): boolean
```

Returns `true` when the current non-empty URL hash matches the private history-state marker written by `replaceLocationHash`. A synchronized hash represents a position restored or written as state, rather than a fresh navigation that should trigger another scroll.

### `LOCATION_HASH_SYNC_EVENT`

`LOCATION_HASH_SYNC_EVENT` is the string `locationhashsync`. Listeners use it for state followers, such as a tab controller or a hook that reads the current location hash without treating the update as a navigation.

### `ACTIVE_ANCHOR_ATTRIBUTE`

`ACTIVE_ANCHOR_ATTRIBUTE` is the string `data-active-anchor`. It is the attribute name used by a scroll spy to mark the child anchor associated with the section whose hash it writes.

### Header Offset Constants

The implementation also exports two layout constants:

- `STICKY_HEADER_OFFSET_PX` is `96`, for pages with both a global hub header and a section-navigation strip.
- `HUB_HEADER_OFFSET_PX` is `80`, for pages with only the global hub header.

These values are intended to keep a resolved anchor visible below fixed chrome. Callers choose the appropriate constant and pass it as `headerOffset`.

## Explicit Navigation Flow

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Nav as "navigateSamePageHash"
    participant Browser as "Location and history"
    participant Resolver as "getHashTargetElement"
    participant Scroll as "scrollElementIntoView"
    Caller->>Nav: "target and options"
    Nav->>Nav: "Build URL and normalize fragment"
    Nav->>Browser: "Check origin, pathname, and search"
    alt "Cross-page or malformed target"
        Nav-->>Caller: "false"
    else "Same-page target"
        Nav->>Browser: "pushState or replaceState"
        Nav->>Browser: "Dispatch synthetic hashchange"
        Nav->>Resolver: "Resolve fragment identifier"
        Resolver-->>Nav: "Element or null"
        Nav->>Scroll: "Smooth scroll with header offset"
        Nav-->>Caller: "true"
    end
```

### URL Ownership Checks

The function parses the target with `new URL(normalizedTarget, window.location.href)`. It rejects a target when any of these differ from the current location:

- `origin`
- `pathname`
- `search`

The explicit origin check also prevents an absolute cross-origin URL from reaching the history API and causing a same-origin exception.

### History Behavior

When the normalized target differs from the current URL:

- `history: 'push'` calls `window.history.pushState(null, '', next)`.
- `history: 'replace'` calls `window.history.replaceState(null, '', next)`.

Because neither method emits `hashchange`, the function dispatches a synthetic `HashChangeEvent` containing the previous and new URLs. This allows hash-bound features such as FAQ expansion to react consistently to both ordinary fragment navigation and programmatic navigation.

### Missing Targets

If the fragment has no matching element, development builds log a warning and scroll to the document root. The scroll operation still uses the smooth behavior and requested header offset, so the caller receives a consistent result rather than a no-op.

## Hash Synchronization Flow

`replaceLocationHash` deliberately follows a different event path from explicit navigation.

```mermaid
flowchart LR
    ScrollSpy["Scroll spy or tab state"] --> Replace["replaceLocationHash"]
    Replace --> ReplaceState["history.replaceState"]
    ReplaceState --> Marker["Private hash marker in history state"]
    Replace --> SyncEvent["locationhashsync"]
    SyncEvent --> StateFollower["Hash state follower"]
    Marker --> BrowserRestore["Reload or back and forward"]
    BrowserRestore --> IsSynced["isScrollSyncedHash"]
    IsSynced --> SkipScroll["Avoid duplicate scroll"]
```

The private marker is stored beside any existing router state rather than replacing it:

- Existing object state is spread into a new state object.
- Non-object state is treated as an empty object.
- The marker value is the exact hash written to the entry.

If the visible hash is unchanged and the marker already matches, the function returns without touching history. Clearing the hash with `null` also avoids redundant work when there is no hash to clear.

## Event Semantics

The module intentionally separates two event meanings:

| Event | Emitted by | Meaning | Typical response |
| --- | --- | --- | --- |
| `hashchange` | Browser navigation or synthetic dispatch from `navigateSamePageHash` | The user or application navigated to a fragment | Resolve the anchor and scroll or open the associated content |
| `locationhashsync` | `replaceLocationHash` | The reader’s current position or tab state changed | Update state without creating history or scrolling again |

This separation prevents a scroll spy from feeding its own URL update back into a navigation handler. It also lets a restored browser position remain synchronized without being treated as a new scroll request.

## Processing Details

### Fragment Normalization

`navigateSamePageHash` normalizes `url.hash` before comparing and writing URLs. In development builds, a multi-fragment input produces a warning that identifies both the malformed and normalized values. The warning points maintainers toward the upstream URL composer instead of hiding the source defect.

The normalized fragment is converted to an element identifier by removing its leading `#`. An empty fragment or a fragment consisting only of `#` produces an empty identifier.

### Decoding and Heading Compatibility

Fragment composers can percent-encode an identifier while rendered rows retain the raw value. For example, a fragment containing an encoded slash can still resolve to an element whose ID contains the decoded slash.

Heading content introduces another compatibility case. Documentation authored on GitHub can retain a hyphen left by a stripped leading emoji, while the application’s heading ID normalizer trims that artifact. The normalized fallback in `getHashTargetElement` makes these links resolve through the same resolver used by deep links and in-body markdown clicks.

### Smooth Scrolling

After history handling, `navigateSamePageHash` resolves the target and calls `scrollElementIntoView` with:

```typescript
{
  behavior: 'smooth',
  headerOffset,
}
```

When no element is found, `document.documentElement` is used as the fallback target. This provides one scrolling path for both successful and missing-anchor cases.

## Runtime and Browser Safety

The public navigation functions guard against server-side execution:

- `navigateSamePageHash` returns `false` when `window` is unavailable.
- `replaceLocationHash` returns without work when `window` is unavailable.
- `isScrollSyncedHash` returns `false` when `window` is unavailable.

`getHashTargetElement` is DOM-oriented and should be called after the document exists. Development-only diagnostics are protected by `process.env.NODE_ENV === 'development'` and do not affect production navigation behavior.

## Integration Guidance

Use `navigateSamePageHash` when a click represents an intentional move to an anchor on the current page. Pass a header offset whenever fixed navigation chrome could cover the destination.

Use `replaceLocationHash` when the URL should reflect the current section or tab without implying a new navigation. Pair it with `isScrollSyncedHash` in the initial hash-scroll path so browser-restored positions are not animated to twice.

Keep all hash resolution behind `getHashTargetElement`. Duplicating direct `getElementById` calls can reintroduce failures for encoded IDs and normalized documentation headings.

When a target may cross pages, use the boolean result from `navigateSamePageHash` as the handoff signal: a `false` result means the caller should continue with its router or standard navigation mechanism.

## Failure Modes and Diagnostics

| Situation | Behavior |
| --- | --- |
| Server-side invocation | Navigation is not claimed and browser state is untouched |
| Malformed URL input | `navigateSamePageHash` returns `false` |
| Cross-origin target | `navigateSamePageHash` returns `false` |
| Different pathname or query | `navigateSamePageHash` returns `false` |
| Multiple `#` characters | Fragment is truncated to the first segment and a development warning is emitted |
| Percent-encoded ID | Decoded DOM lookup is attempted |
| Malformed percent escape | Raw lookup is retained and normalized lookup follows |
| Missing anchor | Development warning is emitted and the page scrolls to the root |
| Repeated synchronized hash write | No history update or event is emitted |
| Programmatic push or replace | A synthetic `hashchange` is dispatched when the URL changes |

## Design Invariants

The module preserves the following invariants across its callers:

1. Same-page navigation is claimed only when origin, pathname, and query match.
2. URL fragments are normalized before navigation and lookup.
3. Explicit navigation emits `hashchange`; state synchronization emits `locationhashsync`.
4. Scroll-spy updates do not create history entries or trigger scrolling.
5. Existing history state is preserved when a synchronization marker is added.
6. Anchor resolution is centralized and supports raw, decoded, and normalized identifiers.
7. Every claimed navigation results in a smooth-scroll attempt, including a missing-anchor fallback.

## Source Reference

The implementation and inline rationale are maintained in the OpenFrame OSS Library:

- [`openframe-frontend-core/src/utils/same-page-hash-nav.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/same-page-hash-nav.ts)
