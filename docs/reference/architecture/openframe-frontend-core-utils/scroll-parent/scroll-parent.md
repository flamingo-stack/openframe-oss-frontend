# Scroll Parent

The Scroll Parent module provides browser-side utilities for discovering the scroll containers surrounding an element. It identifies every ancestor that can scroll and exposes a convenience function for selecting the nearest such ancestor.

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend applications. It is intentionally small and DOM-focused: it does not perform scrolling, mutate layout, observe resize events, or manage scroll state.

## Purpose and Scope

Scroll Parent answers two related questions:

- Which ancestors of an element are scrollable, ordered from the closest ancestor outward?
- What is the closest scrollable ancestor, if one exists?

This is useful for components that need to treat an application work area as the effective page. For example, a layout may scroll a `main` region instead of the document itself. In that case, the nearest scrollable ancestor identifies the region whose scroll position should be inspected or changed by higher-level code.

The module contains two exported functions:

| Export | Result | Responsibility |
| --- | --- | --- |
| `scrollableAncestorsOf` | `HTMLElement[]` | Finds all scrollable ancestors, nearest first. |
| `nearestScrollableAncestor` | `HTMLElement \| null` | Returns the first result from `scrollableAncestorsOf`, or `null`. |

## Architecture Overview

Scroll Parent has no internal state and no application-specific dependencies. Its runtime boundary is the browser DOM: callers provide an `HTMLElement`, the module walks its parent elements, and the browser supplies computed CSS values.

```mermaid
flowchart LR
    Caller["OpenFrame UI caller"] --> Utility["Scroll Parent utilities"]
    Utility --> DOM["HTMLElement parent chain"]
    Utility --> CSS["Computed overflow styles"]
    CSS --> Decision["Scrollable ancestor decision"]
    Decision --> Result["Ordered element result"]
```

The implementation is supplied by the shared OpenFrame frontend library rather than defined in this repository's application source. The consuming application receives the utility through the frontend-core package and uses the returned DOM elements in its own scrolling behavior.

## Component Relationships

`nearestScrollableAncestor` is a thin wrapper over `scrollableAncestorsOf`. There are no duplicated traversal rules: the collection function owns ancestor discovery and ordering, while the convenience function selects the first match.

```mermaid
flowchart TD
    Input["HTMLElement input"] --> All["scrollableAncestorsOf"]
    All --> Walk["Walk parentElement chain"]
    Walk --> Style["Read computed overflowX and overflowY"]
    Style --> Match{"Scrollable overflow?"}
    Match -->|"Yes"| Append["Append ancestor"]
    Match -->|"No"| Continue["Continue outward"]
    Append --> Continue
    Continue --> Stop{"Reached document body or root?"}
    Stop -->|"No"| Walk
    Stop -->|"Yes"| Ordered["Ancestors, innermost first"]
    Ordered --> Nearest["nearestScrollableAncestor"]
    Nearest --> First["Return first match or null"]
```

## `scrollableAncestorsOf`

### Contract

```typescript
function scrollableAncestorsOf(element: HTMLElement): HTMLElement[]
```

The function starts at `element.parentElement` and walks outward through the parent chain. For each ancestor, it calls `getComputedStyle` and tests both `overflowY` and `overflowX`. An ancestor is included when either value contains a scroll-capable mode.

The recognized modes are represented by the regular expression:

```typescript
const SCROLLABLE = /(auto|scroll|overlay)/
```

This recognizes CSS overflow values containing `auto`, `scroll`, or `overlay`. Values such as `hidden`, `clip`, or `visible` do not match and therefore do not make an ancestor eligible.

### Ordering

Results are ordered from the innermost matching ancestor to the outermost matching ancestor. The first result is therefore the closest scrollable container relative to the input element.

The input element itself is not examined. The walk begins with its parent, which is consistent with the function's definition of an ancestor.

### Traversal Boundary

The loop stops before `document.body`. The body element is not returned, even if its computed overflow styles would otherwise match. If no qualifying ancestor appears before that boundary, the function returns an empty array.

### Operational Flow

```mermaid
flowchart TD
    Start["Receive HTMLElement"] --> Parent["Set node to parentElement"]
    Parent --> Boundary{"Node exists and is not body?"}
    Boundary -->|"No"| EmptyOrResults["Return accumulated ancestors"]
    Boundary -->|"Yes"| Computed["Call getComputedStyle"]
    Computed --> Axes["Inspect overflowY and overflowX"]
    Axes --> Scrollable{"Either axis matches auto, scroll, or overlay?"}
    Scrollable -->|"Yes"| Add["Push node"]
    Scrollable -->|"No"| Next["Move to parentElement"]
    Add --> Next
    Next --> Boundary
```

## `nearestScrollableAncestor`

### Contract

```typescript
function nearestScrollableAncestor(element: HTMLElement): HTMLElement | null
```

The function delegates discovery to `scrollableAncestorsOf(element)` and returns its first element. When the collection is empty, it returns `null` through nullish fallback.

This delegation keeps the two exports behaviorally aligned. Any change to the traversal boundary, overflow test, or ordering in `scrollableAncestorsOf` automatically applies to nearest-ancestor lookup.

## Data Flow and Runtime Behavior

The module performs a read-only inspection of the DOM and computed styles:

1. A caller supplies an `HTMLElement`.
2. The utility obtains the element's parent.
3. Each ancestor is compared with the `document.body` boundary.
4. `getComputedStyle` reads the ancestor's rendered `overflowX` and `overflowY` values.
5. Matching ancestors are accumulated in traversal order.
6. The caller receives either the full ordered list or the nearest match.

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Utility as "Scroll Parent"
    participant DOM as "Browser DOM"
    participant CSS as "Computed style"
    Caller->>Utility: "Provide HTMLElement"
    Utility->>DOM: "Read parentElement"
    loop "For each ancestor before body"
        Utility->>CSS: "Read overflowX and overflowY"
        CSS-->>Utility: "Computed overflow values"
        Utility->>Utility: "Keep matching ancestor"
    end
    Utility-->>Caller: "Ordered ancestors or nearest match"
```

## Usage Example

The utility can be used by a higher-level component that needs to identify the work area associated with an element:

```typescript
import {
  nearestScrollableAncestor,
  scrollableAncestorsOf,
} from '@flamingo-stack/openframe-frontend-core/utils/scroll-parent'

const nearest = nearestScrollableAncestor(element)
const allAncestors = scrollableAncestorsOf(element)

if (nearest) {
  // A higher-level feature can inspect or control this work area.
  console.log(nearest)
}
```

The utility only discovers elements. A caller remains responsible for deciding whether to read `scrollTop`, call a scrolling method, apply focus behavior, or coordinate with other layout logic.

## Behavioral Characteristics

### Read-Only Inspection

The implementation does not change styles, scroll offsets, DOM structure, or event listeners. Calling either function has no direct visual side effect.

### Horizontal or Vertical Scrolling

An ancestor qualifies if either overflow axis matches a recognized scroll-capable value. A container can therefore be returned when it scrolls horizontally, vertically, or in both directions.

### No Match

`scrollableAncestorsOf` returns `[]` when no qualifying ancestor is found. `nearestScrollableAncestor` converts that case into `null`, giving callers a direct absence check.

### Browser Requirement

Because the implementation uses `HTMLElement`, `parentElement`, `document.body`, and `getComputedStyle`, it is intended for a browser or DOM-compatible runtime. It should not be evaluated during server-side execution without an appropriate DOM environment and caller-side lifecycle guard.

### Dynamic Layouts

The result is calculated at call time. If an ancestor's CSS overflow configuration changes, callers should invoke the function again rather than retain an old result indefinitely.

## Complexity and Performance

For an element with `d` ancestors before the body boundary, `scrollableAncestorsOf` performs at most `d` style lookups and parent traversals. Its time complexity is `O(d)` and its result storage is `O(s)`, where `s` is the number of matching ancestors.

`nearestScrollableAncestor` has the same asymptotic cost because it first computes the complete ordered list and then selects its first item. This design favors shared, straightforward behavior over a separate early-exit traversal.

## Integration With OpenFrame Frontend

Scroll Parent belongs to the shared frontend utility layer. OpenFrame OSS Frontend applications consume it through the `@flamingo-stack/openframe-frontend-core` package, which is pinned for this repository to the package preview version recorded in the repository ecosystem metadata.

At the application level, the module is best understood as a primitive used by layout-aware features such as scroll positioning, viewport coordination, and container-specific navigation. Those features decide when to call the utility and what to do with the returned element; Scroll Parent only establishes the scroll-container relationship.

The implementation source is maintained in the shared library:

- [Scroll Parent source in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/scroll-parent.ts)

## Maintenance Guidance

When changing this module, preserve the following invariants unless the API contract is intentionally revised:

- The input element itself is excluded from the result.
- Traversal proceeds from the closest parent outward.
- `document.body` is a stopping boundary and is not returned.
- Either horizontal or vertical scrollability is sufficient.
- The nearest helper remains consistent with the first item from the collection helper.
- No scrolling or DOM mutation occurs inside the discovery functions.

Changes to the overflow matching rule should be evaluated against layouts using `auto`, `scroll`, `overlay`, `hidden`, and `clip`, as well as layouts where the application work area is a nested element rather than the document.

## Summary

Scroll Parent is a small, stateless DOM utility with a focused responsibility: discover scrollable ancestors around an element. `scrollableAncestorsOf` provides the complete nearest-first chain, while `nearestScrollableAncestor` provides the closest match or `null`. Its behavior is deterministic, read-only, and suitable as a low-level dependency for higher-level OpenFrame layout and navigation features.
