# Utils Same Page Hash Nav

The Utils Same Page Hash Nav module provides the browser-side primitives used to resolve, write, and navigate to URL fragments without leaving the current page. It coordinates URL state, browser history, synthetic hash events, sticky-header offsets, and smooth scrolling for in-page links.

The module is implemented by the shared `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [same-page-hash-nav.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/same-page-hash-nav.ts).

## Module Role

Utils Same Page Hash Nav sits between application navigation code and the browser platform. It is used when a target remains on the current pathname and query string, but points at a different fragment or needs to scroll to an anchor.

Its responsibilities are deliberately separated into three concerns:

- **Resolution:** Find an element for a fragment using raw, decoded, and normalized identifiers.
- **State synchronization:** Update the URL hash without adding history entries or initiating a scroll when the hash represents the reader's current position.
- **Navigation:** Claim same-page hash targets, update browser history, emit the event that normal browser navigation would emit, and perform an offset-aware smooth scroll.

It does not own routing for another pathname, query string, or origin. Callers must allow their normal router to handle targets that the module does not claim.

## Architecture Overview

```mermaid
flowchart LR
    Caller["Application Link or Router"] --> Nav["navigateSamePageHash"]
    Caller --> Replace["replaceLocationHash"]
    Nav --> Normalize["normalizeHashFragment"]
    Nav --> Resolve["getHashTargetElement"]
    Resolve --> Anchor["anchor-id Normalization"]
    Nav --> Scroll["scroll-into-view Scrolling"]
    Replace --> Browser["Location and History APIs"]
    Nav --> Browser
    Browser --> Events["hashchange or locationhashsync"]
    Events --> Consumers["Hash State and Scroll Consumers"]
```

The implementation is part of the shared library rather than application-specific route code. In this repository, the application consumes that library at the pinned package version recorded for OpenFrame OSS Frontend: `@flamingo-stack/openframe-frontend-core@0.0.977`.

## Public API

### `NavigateSamePageHashOptions`

`NavigateSamePageHashOptions` configures same-page navigation:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `headerOffset` | `number` | `0` | Pixels subtracted for sticky browser chrome before scrolling. |
| `history` | `'push' \| 'replace'` | `'push'` | Whether navigation creates a history entry or overwrites the current entry. |

Use `push` for user-visible navigation that should participate in Back and Forward. Use `replace` for table-of-contents-style navigation where every section click should not add a separate history entry.

### `normalizeHashFragment`

```typescript
normalizeHashFragment(hash: string): string
```

Returns only the first fragment segment. The function preserves the leading `#` and returns an empty string for an empty input.

| Input | Result |
| --- | --- |
| `''` | `''` |
| `'#overview'` | `'#overview'` |
| `'#overview#details'` | `'#overview'` |

This protects the URL and DOM lookup from malformed fragments containing more than one `#`. The same normalization is used before navigation and by downstream hash-scrolling behavior so the address bar and element lookup remain consistent.

### `getHashTargetElement`

```typescript
getHashTargetElement(id: string): HTMLElement | null
```

Resolves an element in the current document using three increasingly tolerant passes:

1. Look up the raw identifier with `document.getElementById`.
2. Decode the identifier with `decodeURIComponent`, then retry the DOM lookup. This supports links such as `#ticket-a%2Fb` targeting an element whose ID is `ticket-a/b`.
3. Use normalized anchor matching from the library's `anchor-id` utility. This accommodates heading IDs generated from GitHub-authored Markdown, including differences caused by stripped emoji and leftover hyphens.

Malformed percent escapes do not throw out of the helper. The decoder failure is ignored and the normalized lookup is attempted with the original identifier.

The function returns `null` for an empty ID or when no element can be resolved.

### `replaceLocationHash`

```typescript
replaceLocationHash(id: string | null): void
```

Writes the current page hash as state rather than as a navigation:

- Uses `history.replaceState`, so no history entry is added.
- Does not scroll.
- Does not dispatch `hashchange`.
- Dispatches the module's `locationhashsync` event when the hash actually changes.
- Stores the written hash under an internal history-state key.

Pass `null` to clear the hash. Repeating an already synchronized write is a no-op. Existing router state is preserved when it is a record, and the module adds its marker beside that state.

The intended consumers are scroll spies and URL-backed tabs. A scroll spy can mirror the section currently being read without making the browser interpret that update as a new navigation.

### `isScrollSyncedHash`

```typescript
isScrollSyncedHash(): boolean
```

Returns `true` only when the current non-empty hash matches the internal marker written into the current history entry by `replaceLocationHash`.

This distinction prevents a scroll-to-hash effect from scrolling twice after a browser restore. It returns `false` for a fresh hash navigation, a missing hash, or an entry whose hash was rewritten by another navigation.

### `navigateSamePageHash`

```typescript
navigateSamePageHash(
  target: string,
  options?: NavigateSamePageHashOptions,
): boolean
```

Claims and executes a target only when it resolves to the current origin, pathname, and query string. The target may be:

- A bare hash such as `#details`.
- An origin-stripped path such as `/tickets/123#details`.
- A complete URL that is still same-origin and has the current pathname and query string.

The return value is the routing contract:

- `true`: the helper handled the target, including an exact current-URL re-click without a hash.
- `false`: the target is cross-origin, cross-page, has a different query string, is malformed, or is otherwise left for the normal router.

## Navigation Flow

```mermaid
flowchart TD
    Start["Receive target"] --> BrowserCheck{{"Browser environment?"}}
    BrowserCheck -->|"No"| Decline["Return false"]
    BrowserCheck -->|"Yes"| Parse["Resolve target URL"]
    Parse --> ParseOk{{"URL parses?"}}
    ParseOk -->|"No"| Decline
    ParseOk -->|"Yes"| SamePage{{"Same origin, pathname, and query?"}}
    SamePage -->|"No"| Decline
    SamePage -->|"Yes"| Normalize["Keep first hash segment"]
    Normalize --> HashCheck{{"Hash exists or exact URL re-click?"}}
    HashCheck -->|"No"| Decline
    HashCheck -->|"Yes"| History["pushState or replaceState"]
    History --> Event["Dispatch synthetic hashchange when URL changes"]
    Event --> Resolve["Resolve target element"]
    Resolve --> Scroll["Smooth scroll with header offset"]
    Scroll --> Claim["Return true"]
```

### Target Parsing and Same-Page Detection

Bare hashes are expanded with the current pathname and search string before parsing. URL parsing uses the current location as an explicit base, which prevents an absolute cross-origin URL from being mistaken for a same-page relative target.

The helper compares:

- `url.origin` with `window.location.origin`.
- `url.pathname` with `window.location.pathname`.
- `url.search` with `window.location.search`.

Any mismatch returns `false` without changing the URL or scrolling. This lets a caller fall through to its router safely.

### History and Hash Events

When the normalized target differs from the current URL, the helper uses the selected history mode and then dispatches a synthetic `HashChangeEvent`. The synthetic event is required because `pushState` and `replaceState` do not fire `hashchange` themselves.

The event contains both `oldURL` and `newURL`, allowing hash-bound consumers such as FAQ expansion or other section state to react as they would to a browser-generated hash navigation.

If the target is already the current URL, no history mutation or synthetic event occurs, but the helper still resolves the anchor and performs the requested smooth scroll. This supports a user clicking the active in-page link again.

### Anchor Resolution and Missing Anchors

For a non-empty fragment, navigation resolves the element through `getHashTargetElement`. If no element is found, development builds log a warning and scroll to `document.documentElement`. Scrolling the document element provides a single top-of-page fallback path.

Production navigation does not emit the diagnostic warning, but it still performs the top-of-page fallback. A missing anchor therefore does not leave the user at an arbitrary scroll position.

## Event Model

The module intentionally exposes two different signals for two different meanings of a hash change.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Nav as "Hash Navigation"
    participant History as "Browser History"
    participant Scroll as "Scroll Consumer"
    participant State as "Hash State Consumer"

    User->>Nav: Click same-page hash link
    Nav->>History: pushState or replaceState
    Nav->>State: Synthetic hashchange
    Nav->>Scroll: Smooth scroll to resolved element
    Scroll->>Nav: replaceLocationHash(current anchor)
    Nav->>History: replaceState with sync marker
    Nav->>State: locationhashsync
```

### `hashchange`

`hashchange` means navigation. `navigateSamePageHash` emits it after changing the URL with the History API so listeners that expand or navigate to hash-bound content can react.

### `locationhashsync`

`locationhashsync` means synchronization. `replaceLocationHash` emits it after replacing the current hash to reflect state such as the active section or selected tab. Consumers should update their state but should not initiate a second scroll.

This separation prevents a scroll spy from feeding its own URL update back into the navigation path.

## Sticky Header Offsets

The source defines two reusable offset constants for callers that need to keep anchors visible below fixed UI:

| Constant | Value | Intended layout |
| --- | ---: | --- |
| `STICKY_HEADER_OFFSET_PX` | `96` | A global hub header plus a section-navigation strip. |
| `HUB_HEADER_OFFSET_PX` | `80` | A page with only the global hub header. |

`navigateSamePageHash` itself defaults to an offset of `0`; callers select the appropriate layout-specific value through `headerOffset`. The actual scroll operation is delegated to the shared `scroll-into-view` utility, which applies the offset while preserving smooth behavior.

## State and History Details

The implementation stores the last synchronized hash in the current history entry under an internal `__hashSync` key. The marker is intentionally colocated with the host router's existing state rather than replacing that state wholesale.

The state machine is:

```mermaid
stateDiagram-v2
    [*] --> Unmarked
    Unmarked --> Navigated: "pushState or replaceState"
    Navigated --> Synced: "replaceLocationHash"
    Synced --> Synced: "same marked hash write"
    Synced --> Navigated: "new navigation"
    Navigated --> Unmarked: "hash removed or unrelated entry"
    Synced --> Unmarked: "history entry has no matching marker"
```

A synchronized hash is safe to ignore during automatic scroll restoration because the browser is already responsible for restoring the position represented by that history entry. A normal navigated hash remains eligible for the scroll-to-hash behavior.

## Dependency Boundaries

Utils Same Page Hash Nav depends on two shared utilities from `openframe-frontend-core`:

- **Anchor ID resolution:** The `anchor-id` utility provides normalized matching for heading identifiers whose authored and rendered forms differ.
- **Scroll positioning:** The `scroll-into-view` utility performs the smooth scroll and applies the requested sticky-header offset.

The module also depends on browser APIs, guarded for server-side rendering:

- `window.location`
- `window.history`
- `window.dispatchEvent`
- `HashChangeEvent` and `Event`
- `document.getElementById`
- `document.documentElement`

No application router, React hook, or framework-specific navigation API is required by the primitive.

## Usage Patterns

### In-Body Link

Use the helper when a link points to a section on the current page and the page has fixed chrome that would cover the destination.

```typescript
const handled = navigateSamePageHash('#configuration', {
  headerOffset: HUB_HEADER_OFFSET_PX,
});

if (!handled) {
  router.push('/current-route#configuration');
}
```

In application code, the fallback target should be passed to the existing router rather than invented by this utility.

### Table Of Contents

Use replacement history for a contents navigator that should update the visible section without filling the browser history with every heading.

```typescript
navigateSamePageHash('#authentication', {
  headerOffset: HUB_HEADER_OFFSET_PX,
  history: 'replace',
});
```

### Scroll Spy

A scroll spy should call `replaceLocationHash` as the active section changes. It should listen for `locationhashsync` when other state needs to follow the URL, and avoid treating that event as a request to scroll.

```typescript
replaceLocationHash('authentication');

window.addEventListener('locationhashsync', () => {
  // Update hash-backed state without starting another scroll.
});
```

## Error Handling And Diagnostics

The module favors safe fall-through and non-throwing browser behavior:

- Server-side calls return without touching browser globals.
- Malformed URLs return `false` from navigation.
- Malformed percent escapes do not escape from hash resolution.
- Cross-page and cross-origin targets return `false`.
- Missing anchors scroll to the top instead of failing silently at an arbitrary position.
- Development builds warn about multi-fragment hashes and unresolved anchors.

The multi-fragment warning identifies the upstream composer as the defect source. The navigation helper repairs the URL by retaining only the first fragment, but callers should still correct the code that produced the malformed target.

## Testing Considerations

Tests for this module should cover behavior rather than implementation details:

1. `normalizeHashFragment` preserves a single fragment and truncates later `#` characters.
2. `getHashTargetElement` resolves raw IDs, percent-decoded IDs, normalized heading IDs, and returns `null` for missing IDs.
3. A malformed percent escape does not throw.
4. `replaceLocationHash` uses `replaceState`, preserves unrelated history state, writes the marker, and emits only `locationhashsync` when the hash changes.
5. Repeating an already synchronized hash write is a no-op.
6. `isScrollSyncedHash` distinguishes marked entries from fresh or unrelated hash entries.
7. `navigateSamePageHash` claims bare hashes on the current page.
8. Cross-origin, cross-path, and different-query targets return `false` without scrolling.
9. `push` and `replace` history modes call the corresponding History API.
10. A changed target emits a synthetic `hashchange` with correct old and new URLs.
11. A repeated current target still scrolls to its resolved anchor.
12. A missing target scrolls the document root and produces a development warning only in development mode.
13. Server-side execution does not access `window` or `document`.

## Design Summary

Utils Same Page Hash Nav is a small but central navigation boundary. It keeps three operations distinct: finding a target, representing the reader's position in the URL, and navigating to a target. That separation allows OpenFrame pages to support reliable deep links, encoded identifiers, GitHub-authored headings, sticky headers, browser history, scroll restoration, and URL-backed UI state without coupling those behaviors to a particular router.