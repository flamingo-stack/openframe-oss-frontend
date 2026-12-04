# Utils Scroll Parent

The Utils Scroll Parent module provides small, DOM-focused utilities for discovering the scroll containers that contain an element. It is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications in the OpenFrame OSS Frontend repository.

The module answers two related questions:

- Which ancestors of an element can scroll?
- Which one is the nearest scrollable ancestor?

The utilities are intentionally read-only. They inspect the DOM hierarchy and computed CSS overflow values, but do not change scroll positions, styles, or application state.

## Module Role

Utils Scroll Parent sits at the boundary between layout behavior and interaction logic. Components that need to scroll a list, align an item, observe a working area, or coordinate with a nested layout can use the module to identify the relevant scroll container rather than assuming that the document itself scrolls.

The module is published by the `@flamingo-stack/openframe-frontend-core` package. The frontend application consumes that package through the pinned preview dependency recorded for this repository.

## Architecture Overview

```mermaid
flowchart LR
    App["OpenFrame Frontend Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Module["Utils Scroll Parent"]
    Module --> DOM["Browser DOM"]
    DOM --> Styles["Computed Overflow Styles"]
```

The application calls the exported functions from the shared library. The functions inspect parent elements and use browser-computed styles to determine whether each ancestor is scrollable.

## Public API

### `scrollableAncestorsOf`

`scrollableAncestorsOf(element: HTMLElement): HTMLElement[]`

Returns every scrollable ancestor of `element`, ordered from the innermost ancestor outward. The element itself is not included. The traversal stops before `document.body`.

An ancestor is included when either its computed `overflowY` or computed `overflowX` value matches one of the scroll-related values recognized by the module:

- `auto`
- `scroll`
- `overlay`

The result is an empty array when no matching ancestor exists.

### `nearestScrollableAncestor`

`nearestScrollableAncestor(element: HTMLElement): HTMLElement | null`

Returns the first item from `scrollableAncestorsOf(element)`, which is the nearest scrollable ancestor. It returns `null` when the element has no matching scrollable ancestor.

This function provides a semantic shortcut for layouts where the nearest scrollable region represents the user's current working area, such as an application layout in which a `main` region scrolls instead of the document.

## Component Relationships

```mermaid
flowchart TD
    Element["Target HTMLElement"] --> Ancestors["scrollableAncestorsOf"]
    Ancestors --> Parent["Parent Element"]
    Parent --> Computed["getComputedStyle"]
    Computed --> Overflow["overflowX and overflowY"]
    Overflow --> Match{"Scroll Value Matches?"}
    Match -->|"Yes"| Collect["Add Ancestor"]
    Match -->|"No"| Continue["Continue Traversal"]
    Collect --> Continue
    Continue --> Stop{"Reached Body or Root?"}
    Stop -->|"No"| Parent
    Stop -->|"Yes"| Results["Ordered Ancestor List"]
    Results --> Nearest["nearestScrollableAncestor"]
    Nearest --> First["First Ancestor or null"]
```

The two exports share one source of truth: `nearestScrollableAncestor` delegates to `scrollableAncestorsOf` and selects the first result. This keeps the definition of scrollability and ancestor ordering consistent.

## Ancestor Discovery Flow

```mermaid
sequenceDiagram
    participant Caller
    participant Utility
    participant Browser
    Caller->>Utility: Pass an HTMLElement
    Utility->>Utility: Start at the parent element
    Utility->>Browser: Read computed styles
    Browser-->>Utility: Return overflowX and overflowY
    alt Overflow value is scrollable
        Utility->>Utility: Add the ancestor to the result
    else Overflow value is not scrollable
        Utility->>Utility: Skip the ancestor
    end
    Utility->>Utility: Move to the next parent
    Utility-->>Caller: Return ancestors or nearest match
```

## Processing Model

The implementation follows a simple upward traversal:

1. Start with `element.parentElement`.
2. Continue while a parent exists and the current node is not `document.body`.
3. Read the current node's computed CSS using `getComputedStyle`.
4. Test both horizontal and vertical overflow values.
5. Append the node when either value is `auto`, `scroll`, or `overlay`.
6. Move to `parentElement` and repeat.
7. Return the collected list in discovery order.

Because traversal begins with the immediate parent, the first result is the innermost scrollable ancestor. This ordering makes the first result suitable for nearest-container operations without sorting or measuring element geometry.

## Data Flow

```mermaid
flowchart TD
    Input["HTMLElement Input"] --> Parent["Read parentElement"]
    Parent --> Present{"Parent Exists?"}
    Present -->|"No"| Empty["Return collected results"]
    Present -->|"Yes"| Body{"Is document.body?"}
    Body -->|"Yes"| Empty
    Body -->|"No"| Style["Read computed style"]
    Style --> Test["Test overflowX and overflowY"]
    Test --> Scrollable{"Matches auto, scroll, or overlay?"}
    Scrollable -->|"Yes"| Add["Append current ancestor"]
    Scrollable -->|"No"| Advance["Advance to parentElement"]
    Add --> Advance
    Advance --> Parent
    Empty --> Output["HTMLElement array"]
```

No application data, network response, or persistent storage is involved. The only inputs are the supplied element and the browser's current DOM and computed-style state.

## Boundary Conditions

### Document Body

The traversal explicitly excludes `document.body`. A body element may participate in page scrolling, but the utility is designed to identify ancestor working areas within the application layout. Callers that need document-level scrolling should handle that case separately.

### Element Without a Parent

An element that is detached from the DOM, or whose parent chain ends immediately, produces an empty ancestor list and a `null` nearest ancestor.

### Overflow on Either Axis

An ancestor is considered a match when either horizontal or vertical overflow is scrollable. The utility does not require both axes to be scrollable, and it does not inspect whether content currently exceeds the element's dimensions.

### CSS Computation

The result reflects the browser's computed style at call time. Changes to classes, inline styles, layout state, or containing elements are observed only when a utility is called again.

### `overlay` Support

The matching expression includes `overlay` in addition to `auto` and `scroll`. This supports browser or platform environments that expose overlay scrolling through computed overflow styles.

## Usage Pattern

A caller can use the nearest ancestor when it needs the local working region:

```typescript
import { nearestScrollableAncestor } from '@flamingo-stack/openframe-frontend-core'

const workingArea = nearestScrollableAncestor(itemElement)

if (workingArea) {
  // Coordinate behavior with the local scroll container.
}
```

When a caller needs to coordinate multiple nested containers, it can use the complete ordered list:

```typescript
import { scrollableAncestorsOf } from '@flamingo-stack/openframe-frontend-core'

const ancestors = scrollableAncestorsOf(itemElement)

for (const ancestor of ancestors) {
  // Process the innermost scrollable ancestor first.
}
```

The examples show the public behavior without assuming a particular component framework or application route.

## Complexity And Performance

For an ancestor chain of height `h`:

- Time complexity is `O(h)`.
- Result storage is `O(s)`, where `s` is the number of matching scrollable ancestors.

The implementation performs one computed-style lookup per traversed ancestor. Callers should avoid repeatedly invoking the utilities inside high-frequency handlers such as `scroll` or `pointermove` without suitable throttling or memoization.

The functions do not cache results because scrollability can change as responsive layouts, CSS classes, and overlay states change.

## Integration With Related Utilities

Utils Scroll Parent is a low-level building block for higher-level scrolling behavior. The OpenFrame Frontend Core library also contains a separate scroll-into-view utility that can use scroll-container information when implementing element positioning. Those utilities should remain conceptually separate:

- Utils Scroll Parent identifies scrollable ancestors.
- Scroll-into-view behavior decides how to position an element within a scrolling context.
- UI components decide when scrolling should occur in response to user or application actions.

This separation keeps DOM discovery reusable and prevents the ancestor utility from imposing scrolling policy.

## Testing Considerations

Tests for this module should construct a parent hierarchy with representative computed overflow values and verify:

- The immediate scrollable parent appears first.
- Multiple matching ancestors are returned from inner to outer.
- Matching either `overflowX` or `overflowY` is sufficient.
- Non-scrollable ancestors are skipped.
- `document.body` is excluded from the result.
- A detached element produces an empty list.
- `nearestScrollableAncestor` returns the first list item.
- `nearestScrollableAncestor` returns `null` when no ancestor matches.

Because the implementation depends on `getComputedStyle`, a browser-like test environment or an explicit computed-style test double is required. Tests should also restore any global DOM or style mocks after each case.

## Maintenance Notes

When changing this module, preserve the following behavioral contracts unless the API is intentionally revised:

- Keep ancestor ordering innermost first.
- Keep the nearest helper derived from the complete ancestor helper.
- Treat horizontal and vertical overflow symmetrically.
- Avoid including `document.body` in the returned list.
- Keep the functions side-effect free.

The source implementation is maintained in the [OpenFrame Frontend Core scroll parent utility](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/scroll-parent.ts).

## Summary

Utils Scroll Parent provides deterministic DOM traversal for nested scrolling layouts. `scrollableAncestorsOf` exposes the complete inner-to-outer chain, while `nearestScrollableAncestor` exposes the closest matching working area. Together they give application components a small, reusable abstraction for discovering scroll containers without coupling the caller to a specific page layout.
