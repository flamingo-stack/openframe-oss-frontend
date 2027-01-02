# Ui Drag And Drop Hooks

The Ui Drag And Drop Hooks module provides the responsive policy used to decide whether list reordering should use HTML5 drag-and-drop or explicit move buttons. It is implemented by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The module contains two hooks:

- `useDragAndDropEnabled` answers whether drag-and-drop may be initialized.
- `useReorderControls` answers which controls a reorderable row should render during server rendering, hydration, and normal client-side navigation.

The central design decision is that drag-and-drop requires both a suitable pointer and a sufficiently wide viewport. The hooks intentionally avoid user-agent detection and `ontouchstart` checks.

## Module Source And Ownership

The implementation comes from the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is:

[use-drag-and-drop-enabled.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-drag-and-drop-enabled.ts)

The module is therefore a shared UI policy rather than an application-specific drag implementation. It does not perform reordering, persist item positions, or render a drag handle itself. Those responsibilities remain with the consuming row or list component.

## Responsibilities

### `useDragAndDropEnabled`

`useDragAndDropEnabled(): boolean` exposes the operational drag-and-drop gate.

It returns `true` only when `useMediaQuery` matches `DRAG_AND_DROP_MEDIA_QUERY`. While the media query is unresolved, the hook returns `false` by applying a nullish fallback. This makes the result safe for code that decides whether a drag system may be registered.

The hook is intentionally not the preferred source for choosing the initial visible control. During server rendering and the first client render, the media query may still be `undefined`. A control selected directly from this boolean could visibly change after hydration.

### `useReorderControls`

`useReorderControls(): ReorderControls` returns one of the following values:

| Value | Meaning |
| --- | --- |
| `drag` | Render the drag handle because the current environment supports drag-and-drop. |
| `buttons` | Render explicit up and down controls because drag-and-drop is unavailable. |
| `both` | Render both control variants during server rendering and the initial hydration render, allowing CSS to reveal the correct variant without changing the initial HTML shape. |

The hook combines `useMediaQuery` with `useIsHydrated`:

1. If the media query is unresolved and hydration has not completed, it returns `both`.
2. Otherwise, a matching query returns `drag`.
3. A non-matching query returns `buttons`.

This distinction protects the first paint while still allowing client-side navigation to select the final control immediately when there is no server-rendered HTML to match.

## Architecture Overview

```mermaid
flowchart TD
    App["OpenFrame Web Application"] --> Rows["Reorderable Rows"]
    Rows --> Controls["Ui Drag And Drop Hooks"]
    Controls --> DragHook["useDragAndDropEnabled"]
    Controls --> ReorderHook["useReorderControls"]
    DragHook --> Media["useMediaQuery"]
    ReorderHook --> Media
    ReorderHook --> Hydration["useIsHydrated"]
    Media --> Query["DRAG_AND_DROP_MEDIA_QUERY"]
    Query --> Layout["Existing Tablet Layout Step"]
    Rows --> Runtime["Drag Runtime or Move Actions"]
```

The hooks sit between responsive environment signals and the reorderable UI. They do not own row state or the reorder operation. A consuming row uses the returned policy to choose whether to expose a drag handle, move buttons, or both with CSS-based visibility.

## Decision Policy

`DRAG_AND_DROP_MEDIA_QUERY` is assigned from `DRAG_AND_DROP_MEDIA`, the existing tablet layout step exported by the shared layout styles. The policy requires both pointer type and viewport width.

This prevents two common mismatches:

- A tablet in landscape can be wide enough to satisfy a width-only query while still using a coarse touch pointer. HTML5 drag-and-drop is not reliable for that interaction.
- A touchscreen laptop can report a fine pointer, but a narrow window can still use a mobile layout where a drag handle is inappropriate.

The media query is live. It can respond when the viewport is resized or when the available pointer environment changes, without relying on a one-time user-agent or touch-property inspection.

```mermaid
flowchart TD
    Start["Environment Changes"] --> MediaQuery["Evaluate Drag Media Query"]
    MediaQuery --> PointerWidth{{"Fine Pointer and Tablet Width?"}}
    PointerWidth -->|"Yes"| DragAvailable["Drag-and-Drop Available"]
    PointerWidth -->|"No"| DragUnavailable["Drag-and-Drop Unavailable"]
    DragAvailable --> DragPolicy["useDragAndDropEnabled returns true"]
    DragUnavailable --> ButtonPolicy["useDragAndDropEnabled returns false"]
    DragPolicy --> ReorderPolicy["useReorderControls returns drag after hydration"]
    ButtonPolicy --> ReorderPolicyButtons["useReorderControls returns buttons after hydration"]
```

## Rendering And Hydration Flow

The initial-render behavior is the main reason the module exposes `useReorderControls` separately from `useDragAndDropEnabled`.

```mermaid
sequenceDiagram
    participant Server as Server Render
    participant Row as Reorderable Row
    participant Hook as useReorderControls
    participant Media as Media Query
    participant Hydration as Hydration State
    Server->>Hook: Read unresolved media query and not hydrated state
    Hook-->>Row: Return both
    Row-->>Server: Emit drag handle and move buttons
    Server->>Row: Browser paints server HTML
    Row->>Hook: Hydrate on the client
    Hook->>Media: Read live media query
    Hook->>Hydration: Read hydrated state
    Media-->>Hook: Return match or no match
    Hydration-->>Hook: Return hydrated
    Hook-->>Row: Return drag or buttons
    Row-->>Row: CSS or render logic shows the matching control
```

During the server and initial hydration phases, the consuming row can use the `can-drag:hidden` and `no-drag:hidden` variants described by the implementation. The row keeps both variants in the initial HTML, while CSS selects the appropriate one from the first paint. After hydration, the hook can reduce the rendered output to the single applicable control.

## Recommended Consumption Pattern

A reorderable row should use `useReorderControls` when deciding what to render. The following pattern reflects the module's documented contract:

```tsx
const controls = useReorderControls();

{controls !== 'buttons' && (
  <SortableDragHandle className="no-drag:hidden" />
)}

{controls !== 'drag' && (
  <SortableMoveButtons className="can-drag:hidden" />
)}
```

The example assumes that `SortableDragHandle` and `SortableMoveButtons` are supplied by the consuming feature. They are not exports of this module.

A consumer should use `useDragAndDropEnabled` when it needs an operational boolean, such as deciding whether a drag-and-drop runtime may be registered:

```tsx
const dragEnabled = useDragAndDropEnabled();

if (dragEnabled) {
  // Register or enable the drag-and-drop behavior.
}
```

The boolean should not be used as the only source for the initial visible control in server-rendered UI. Use `useReorderControls` for that purpose.

## State Model

| Phase | Media Query | Hydrated | `useDragAndDropEnabled` | `useReorderControls` |
| --- | --- | --- | --- | --- |
| Server render | Unresolved | No | `false` | `both` |
| Initial hydration render | Unresolved | No | `false` | `both` |
| Hydrated wide fine-pointer view | Matches | Yes | `true` | `drag` |
| Hydrated narrow or coarse-pointer view | Does not match | Yes | `false` | `buttons` |
| Client navigation with resolved query | Matches | Usually already true | `true` | `drag` |
| Client navigation with resolved query | Does not match | Usually already true | `false` | `buttons` |

The first two rows intentionally differ: the operational boolean is conservative and false, while the rendering policy preserves both control variants to avoid a hydration and first-paint mismatch.

## Dependency Relationships

```mermaid
flowchart LR
    MediaStyle["Shared Layout Styles"] --> DragConstant["DRAG_AND_DROP_MEDIA"]
    DragConstant --> QueryConstant["DRAG_AND_DROP_MEDIA_QUERY"]
    QueryConstant --> MediaHook["useMediaQuery"]
    MediaHook --> Enabled["useDragAndDropEnabled"]
    MediaHook --> Reorder["useReorderControls"]
    HydratedHook["useIsHydrated"] --> Reorder
    Enabled --> Consumer["Drag Registration"]
    Reorder --> ConsumerRow["Reorderable Row Controls"]
```

The direct dependencies are small and deliberate:

- `DRAG_AND_DROP_MEDIA` supplies the existing responsive breakpoint and pointer rule.
- `useMediaQuery` evaluates that rule reactively.
- `useIsHydrated` lets the rendering policy distinguish server or initial hydration from a normal client render.

No network service, persistence layer, NATS subject, or API endpoint is involved in this module.

## Behavior By Environment

### Server Rendering

The media query cannot be treated as resolved, and hydration has not occurred. `useReorderControls` returns `both`, allowing the row to emit stable HTML for both control types. `useDragAndDropEnabled` returns `false` because an unresolved query is not permission to initialize drag behavior.

### Initial Client Hydration

The same `both` result is retained while the server HTML is being adopted. CSS variants can choose the visible control without requiring the client to replace the server's initial structure immediately.

### Hydrated Desktop Layout

When the live media query matches, `useDragAndDropEnabled` returns `true` and `useReorderControls` returns `drag`. The consumer can register drag behavior and show the drag handle.

### Touch Or Narrow Layout

When the query does not match, `useDragAndDropEnabled` returns `false` and `useReorderControls` returns `buttons`. The consumer should avoid initializing drag-and-drop and expose explicit movement actions instead.

### Resize Or Pointer Change

Because the decision is based on a live media query, a viewport resize or pointer-environment change can update the result. Consumers should treat the hook output as reactive state rather than as a value that is fixed for the lifetime of the page.

## Design Constraints

- Do not replace the combined pointer-and-breakpoint rule with a width-only rule.
- Do not replace the media query with `ontouchstart` detection.
- Do not use user-agent sniffing to determine drag support.
- Do not initialize drag behavior merely because a component is rendered on a wide screen.
- Do not use `useDragAndDropEnabled` alone to select the first visible control in server-rendered markup.
- Keep explicit move buttons available for touch and narrow layouts.
- Preserve the `both` initial state when the row's HTML must match between server and client.

## Testing And Verification Guidance

Tests for consumers of this module should verify the policy rather than a specific browser implementation:

1. An unresolved media query yields `false` from `useDragAndDropEnabled`.
2. An unresolved query before hydration yields `both` from `useReorderControls`.
3. A matching query after hydration yields `drag`.
4. A non-matching query after hydration yields `buttons`.
5. The row does not register drag behavior when the result is unavailable or false.
6. The initial server-rendered row contains a stable representation of both control variants when the consumer uses the CSS visibility pattern.
7. A live query change causes the consumer to update its control policy.

The module itself contains policy hooks only. Reordering success, item persistence, keyboard movement semantics, and drag-library event handling must be tested by the feature that owns those behaviors.

## Summary

Ui Drag And Drop Hooks centralizes responsive drag eligibility and hydration-safe reorder-control selection. `useDragAndDropEnabled` is the conservative runtime gate. `useReorderControls` is the rendering contract that prevents server/client control flicker by returning `both` until the environment is known. Together they ensure that drag handles appear only where the pointer and layout support them, while touch and narrow layouts retain explicit move controls.
