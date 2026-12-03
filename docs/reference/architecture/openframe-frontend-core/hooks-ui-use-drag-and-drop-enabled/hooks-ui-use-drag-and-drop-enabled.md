# Hooks Ui Use Drag And Drop Enabled

The Hooks Ui Use Drag And Drop Enabled module provides the single capability decision used before initializing desktop drag-and-drop interactions. It combines the active pointer type, hover capability, and the existing medium viewport breakpoint. The hook is supplied by the OpenFrame Frontend Core library and is consumed by applications built from that library, including this repository's web application.

The module intentionally defaults to drag-and-drop being disabled while the media query is unresolved. This prevents an unusable drag handle from appearing during server rendering or the first client render, while still allowing the result to update when the viewport or connected pointing device changes.

## Module Identity

| Property | Value |
| --- | --- |
| Display name | Hooks Ui Use Drag And Drop Enabled |
| Primary export | `useDragAndDropEnabled` |
| Media-query export | `DRAG_AND_DROP_MEDIA_QUERY` |
| Source library | `@flamingo-stack/openframe-frontend-core` |
| Source module | `src/hooks/ui/use-drag-and-drop-enabled.ts` |
| Runtime context | Client-side React hook |
| Local implementation | None; the implementation is assembled from the upstream library artifact |

The implementation is available in the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-drag-and-drop-enabled.ts). The frontend consumes the library through the pinned package snapshot recorded for `@flamingo-stack/openframe-frontend-core`.

## Purpose And Scope

Hooks Ui Use Drag And Drop Enabled answers one question:

> Should the current interface initialize HTML5-style drag-and-drop behavior?

The answer is `true` only when all of the following are true:

- The primary pointer is fine-grained, such as a mouse or trackpad.
- The environment reports hover support.
- The viewport meets the library's existing medium breakpoint, which is 800 pixels.

The hook does not reorder items, render a drag handle, persist a new order, or perform a server mutation. It only gates initialization. Reordering surfaces are responsible for choosing their interaction controls after reading the boolean result.

## Architecture Overview

The module is a small adapter around the shared `useMediaQuery` hook. The shared breakpoint definition supplies the viewport constraint, and the consuming sortable surface uses the resulting boolean to select between drag-and-drop and explicit movement controls.

```mermaid
flowchart LR
    App["Application UI"] --> Hook["useDragAndDropEnabled"]
    Hook --> Query["DRAG_AND_DROP_MEDIA_QUERY"]
    Hook --> Media["useMediaQuery"]
    Media --> Browser["matchMedia"]
    Query --> Pointer["Fine Pointer"]
    Query --> Hover["Hover Support"]
    Query --> Breakpoint["Medium Breakpoint, 800px"]
    Hook --> Sortable["Sortable Surface"]
    Sortable --> Drag["Drag Handle Path"]
    Sortable --> Buttons["Explicit Move Buttons Path"]
```

### Ownership Boundaries

| Responsibility | Owner | Behavior |
| --- | --- | --- |
| Define the drag-and-drop eligibility rule | Hooks Ui Use Drag And Drop Enabled | Combines pointer, hover, and viewport predicates |
| Evaluate media queries reactively | `useMediaQuery` | Reads `matchMedia`, subscribes to changes, and cleans up the listener |
| Define the medium viewport step | Shared layout breakpoint configuration | Provides the 800-pixel `md` minimum-width expression |
| Render the interaction affordance | Consuming sortable or board UI | Uses the hook result to render a drag handle or move controls |
| Apply and persist a reorder | Consuming feature | Owns item state and any API or store update |

## Eligibility Rule

The exported media query is logically equivalent to:

```text
(pointer: fine) AND (hover: hover) AND (min-width: 800px)
```

The pointer and hover predicates are deliberately evaluated together with the breakpoint. A viewport width by itself is insufficient because a tablet can be wide while still relying on touch input. Pointer type by itself is also insufficient because a touchscreen laptop can have a fine pointer while its narrow layout has no suitable drag-handle surface.

```mermaid
flowchart TD
    Start["Evaluate Media Query"] --> Pointer["Is Pointer Fine?"]
    Pointer -->|"No"| Disabled["Return Disabled"]
    Pointer -->|"Yes"| Hover["Does Environment Support Hover?"]
    Hover -->|"No"| Disabled
    Hover -->|"Yes"| Width["Is Viewport At Least 800px?"]
    Width -->|"No"| Disabled
    Width -->|"Yes"| Enabled["Return Enabled"]
```

### Why Each Predicate Matters

#### Fine Pointer

The underlying HTML5 drag-and-drop behavior used by the sortable interaction is not dependable for touch-only input. Requiring `pointer: fine` prevents initialization on coarse-pointer devices instead of allowing a drag handle that cannot be operated reliably.

#### Hover Support

A hover-capable environment is a stronger signal that the pointer can support desktop-style drag interaction. Requiring hover avoids treating a coarse or touch-oriented environment as desktop merely because another media condition happens to match.

#### Medium Viewport

The medium breakpoint prevents drag handles from appearing in narrow layouts where sortable lists collapse to mobile controls. It reuses the existing `breakpoints.md` value rather than introducing a module-specific breakpoint.

## Runtime Flow

`useDragAndDropEnabled` delegates to `useMediaQuery` and converts an unresolved result to `false`:

```mermaid
sequenceDiagram
    participant Component as "Consuming Component"
    participant Hook as "useDragAndDropEnabled"
    participant Media as "useMediaQuery"
    participant Browser as "matchMedia"
    Component->>Hook: "Read boolean during render"
    Hook->>Media: "Evaluate combined query"
    Media-->>Hook: "undefined before client measurement"
    Hook-->>Component: "false fallback"
    Media->>Browser: "Create MediaQueryList"
    Browser-->>Media: "Current match state"
    Media-->>Hook: "true or false"
    Hook-->>Component: "Updated capability result"
    Browser-->>Media: "Change event after resize or pointer change"
    Media-->>Hook: "Re-evaluate result"
    Hook-->>Component: "Render the appropriate controls"
```

### Initial Render And Hydration

The shared `useMediaQuery` hook initializes its state as `undefined`. Its isomorphic layout effect then checks whether `window.matchMedia` is available, reads the current match state, and subscribes to the media query's `change` event.

Hooks Ui Use Drag And Drop Enabled applies the following normalization:

```typescript
export function useDragAndDropEnabled(): boolean {
  return useMediaQuery(DRAG_AND_DROP_MEDIA_QUERY) ?? false;
}
```

This behavior has three useful consequences:

1. Server rendering does not attempt to access browser globals.
2. The first unresolved render does not expose a dead drag handle.
3. A desktop layout settles on the real result before the browser paints when the layout effect can run.

If `matchMedia` is unavailable, as in a test environment that does not provide a mock, the shared hook remains unresolved and this hook continues to return `false`.

## Interaction Modes

The hook is a capability gate, not a complete interaction strategy. A typical consuming surface follows this model:

```mermaid
flowchart TD
    Surface["Sortable Surface"] --> Capability["useDragAndDropEnabled()"]
    Capability --> Decision{{"Drag And Drop Enabled?"}}
    Decision -->|"Yes"| Desktop["Initialize Drag Handle Interaction"]
    Decision -->|"No"| Mobile["Render Explicit Move Controls"]
    Desktop --> Reorder["Apply Reorder Through Feature State"]
    Mobile --> Reorder
```

| Result | Expected surface behavior | Typical environment |
| --- | --- | --- |
| `true` | Initialize drag-and-drop and expose a drag handle | Desktop viewport with a mouse or trackpad |
| `false` | Avoid DnD initialization and use explicit move controls | Touch device, narrow viewport, or unresolved media state |

The implementation deliberately avoids UA sniffing and the `ontouchstart` test. Those approaches are either not reactive or misclassify hybrid devices. Media queries can react when a window is resized or when a mouse is attached.

## API Reference

### `useDragAndDropEnabled`

Returns whether the current device and viewport support the desktop drag-and-drop interaction mode.

```typescript
function useDragAndDropEnabled(): boolean
```

#### Return Value

- `true` when the combined media query matches.
- `false` for coarse-pointer or non-hover environments.
- `false` below the medium breakpoint.
- `false` while the media query is unresolved, including SSR and environments without `matchMedia`.

The return value is intentionally a plain boolean rather than a tri-state result. Consumers do not need to handle an initialization phase separately and can safely use it as a render and setup guard.

### `DRAG_AND_DROP_MEDIA_QUERY`

The exported query string is the shared eligibility contract:

```typescript
const DRAG_AND_DROP_MEDIA_QUERY =
  '(pointer: fine) and (hover: hover) and (min-width: 800px)'
```

Consumers should normally call `useDragAndDropEnabled` rather than duplicating or modifying this query. Keeping the rule in one place ensures all sortable surfaces use the same device policy.

## Dependencies And Integration

Hooks Ui Use Drag And Drop Enabled has one direct code dependency and one configuration dependency:

```mermaid
flowchart TD
    Hook["Hooks Ui Use Drag And Drop Enabled"] --> Media["useMediaQuery"]
    Media --> MatchMedia["Browser matchMedia API"]
    Hook --> Breakpoints["Shared breakpoints.md"]
    Breakpoints --> Layout["Shared Layout Steps"]
```

### `useMediaQuery`

The shared hook owns browser integration. It creates a `MediaQueryList`, sets the initial match state, listens for `change`, and removes the listener during cleanup. Hooks Ui Use Drag And Drop Enabled remains focused on the policy and fallback rather than duplicating that lifecycle code.

### Shared Breakpoints

The `breakpoints.md` entry is the existing tablet step. Reusing it keeps the drag-and-drop policy aligned with the rest of the responsive layout system and avoids a second, potentially conflicting medium breakpoint.

### Application Consumers

The module is part of the upstream OpenFrame Frontend Core artifact. Applications consume the hook indirectly through sortable surfaces, board interactions, or other reorderable UI. Those consumers own the data model, optimistic updates, error handling, and persistence of the resulting order.

## State And Data Flow

The hook has no domain state and performs no network requests. Its only changing input is the browser's media-query evaluation.

```mermaid
flowchart LR
    Environment["Pointer, Hover, Viewport"] --> Evaluation["Browser Media Query Evaluation"]
    Evaluation --> Shared["useMediaQuery State"]
    Shared --> Normalized["Boolean Normalization"]
    Normalized --> Consumer["Sortable Consumer"]
    Consumer --> LocalState["Feature-Owned Reorder State"]
    LocalState --> Persistence["Feature-Owned Store or API"]
```

This separation means that changing the drag capability does not change item order by itself. It changes only which input mechanism is available to the user.

## Server Rendering And Test Considerations

- Treat `false` as the safe default when rendering on the server.
- Do not access `window`, `navigator`, or user-agent data in a consumer merely to decide whether DnD is available.
- In tests, provide a `window.matchMedia` mock when asserting enabled or disabled media states.
- Test the unresolved state as disabled; this matches the hook's public contract.
- Test listener cleanup if testing the shared `useMediaQuery` implementation directly.
- Test the consuming sortable surface separately for drag-handle and explicit-button rendering.

A consumer should not infer that `false` means the device is definitely touch-only. It can also mean that the viewport is narrow, the environment is unresolved, or `matchMedia` is unavailable.

## Maintenance Guidance

When changing this module, preserve the following invariants:

1. Keep pointer type and viewport width as a combined rule; neither condition is sufficient alone.
2. Keep hover support in the rule so hybrid and touch-oriented devices do not receive an inappropriate interaction.
3. Preserve the `false` fallback for SSR and unresolved media-query state.
4. Reuse the shared medium breakpoint instead of adding a local pixel value.
5. Keep browser listener lifecycle in `useMediaQuery` rather than duplicating it here.
6. Update consuming surfaces if the return contract changes from a simple boolean.

Changes to the query can affect both the visual affordance and whether drag-and-drop is initialized. Validate desktop, narrow-window, touch, hybrid, resize, and SSR behavior before releasing a policy change.

## Summary

Hooks Ui Use Drag And Drop Enabled is the centralized responsive capability gate for desktop drag-and-drop interactions. It combines a fine pointer, hover support, and the shared 800-pixel medium breakpoint, then exposes a safe boolean through `useDragAndDropEnabled`. By returning `false` until browser capability is known, it supports SSR, hydration, hybrid devices, and mobile-friendly fallback controls without embedding feature-specific reorder logic in the hook.
