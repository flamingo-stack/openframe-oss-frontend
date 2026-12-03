# Navigation Navigation Sidebar Slot

The Navigation Navigation Sidebar Slot module provides the small rendering boundary used by the navigation sidebar for host-provided content. It answers two related questions: whether a slot contains renderable content, and how to turn a static or state-aware slot into the `ReactNode` displayed by the sidebar.

The module is supplied by the OpenFrame OSS Library and consumed through the `@flamingo-stack/openframe-frontend-core` artifact. Its source is [navigation-sidebar-slot.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-slot.ts).

## Module Scope

The module contains two public helpers:

| Helper | Purpose |
| --- | --- |
| `hasNavigationSidebarSlot` | Determines whether a sidebar slot should be mounted. |
| `renderNavigationSidebarSlot` | Evaluates a state-aware slot or returns a static slot unchanged. |

The helpers do not own layout, navigation state, routing, persistence, or event handling. Those responsibilities remain with the surrounding navigation sidebar. The module only normalizes optional slot content at the point where the sidebar renders it.

## Architecture Overview

A sidebar host supplies content through a slot. The sidebar first uses `hasNavigationSidebarSlot` as a presence guard, then passes the slot and the current `NavigationSidebarSlotState` to `renderNavigationSidebarSlot`.

```mermaid
flowchart LR
    Host["Sidebar Host"] --> Config["Navigation Sidebar Configuration"]
    Config --> Sidebar["Navigation Sidebar"]
    Sidebar --> Presence["hasNavigationSidebarSlot"]
    Presence -->|"present"| Renderer["renderNavigationSidebarSlot"]
    State["NavigationSidebarSlotState"] --> Renderer
    Renderer --> Output["ReactNode in Sidebar"]
    Presence -->|"absent"| Omit["Omit Slot Region"]
```

This arrangement keeps the sidebar component responsible for placement and the slot module responsible for content selection. A slot can therefore be static when it has no responsive behavior, or dynamic when it needs to adapt to the sidebar state.

## Core Components

### `hasNavigationSidebarSlot`

`hasNavigationSidebarSlot(slot)` is a type guard that returns `true` when the supplied value represents content that should be drawn. It treats the following values as absent:

- `undefined`
- `null` at runtime
- `false`

Every other value is treated as present, including renderable empty fragments and other valid React nodes.

The explicit `false` check is important because JSX commonly uses conditional expressions that produce `false` when a condition is not met. Treating `false` as absent prevents the sidebar from creating an empty slot wrapper for a condition that intentionally produced no content.

Conceptually, the predicate is equivalent to:

```typescript
slot !== undefined && slot !== null && slot !== false
```

The function is also a TypeScript type guard. After a successful check, callers can pass the narrowed slot value to `renderNavigationSidebarSlot` without another undefined check.

### `renderNavigationSidebarSlot`

`renderNavigationSidebarSlot(slot, state)` supports two slot forms:

1. A static `ReactNode`, returned directly.
2. A function, invoked with the current `NavigationSidebarSlotState`, whose return value becomes the rendered content.

The helper does not clone nodes, transform returned content, or catch errors thrown by a slot function. It is deliberately a thin dispatch function:

```typescript
typeof slot === 'function' ? slot(state) : slot
```

This lets a host choose between a single stable node and state-dependent content without making the sidebar know the implementation details of that content.

## State Contract

`renderNavigationSidebarSlot` receives `NavigationSidebarSlotState` from the navigation type definitions. The supplied state contains:

| Field | Meaning |
| --- | --- |
| `minimized` | Whether the sidebar is currently collapsed to its compact rail presentation. |
| `inDrawer` | Whether the slot is being rendered in the mobile burger-menu drawer. |
| `toggle` | An optional callback for a host-owned collapse control. It is absent in the burger menu. |

The sidebar can use the same slot in multiple presentations. A state-aware slot can change labels, hide secondary details, or render a control appropriate to the drawer without duplicating the host's navigation configuration.

```mermaid
flowchart TD
    SidebarState["Sidebar computes current state"] --> SlotState["NavigationSidebarSlotState"]
    SlotState --> Minimized["minimized"]
    SlotState --> Drawer["inDrawer"]
    SlotState --> Toggle["toggle callback"]
    SlotState --> SlotFunction["State-aware slot function"]
    SlotFunction --> Adaptive["Adaptive ReactNode"]
```

The helper itself does not infer state. It forwards exactly the state supplied by the caller, so the caller remains the source of truth for responsive and interaction behavior.

## Rendering Lifecycle

The normal rendering path is a short sequence:

1. The sidebar receives an optional slot from its configuration.
2. The sidebar calls `hasNavigationSidebarSlot`.
3. If the result is `false`, the sidebar omits the slot container.
4. If the result is `true`, the sidebar creates its layout region.
5. The sidebar constructs the current `NavigationSidebarSlotState`.
6. The sidebar calls `renderNavigationSidebarSlot`.
7. The resulting `ReactNode` is mounted in the slot region.

```mermaid
sequenceDiagram
    participant Host as Sidebar Host
    participant Sidebar as Navigation Sidebar
    participant Guard as Slot Presence Guard
    participant Render as Slot Renderer
    participant React as React Tree
    Host->>Sidebar: Provide optional slot
    Sidebar->>Guard: Check slot value
    alt Slot is absent
        Guard-->>Sidebar: false
        Sidebar->>React: Omit slot region
    else Slot is present
        Guard-->>Sidebar: true
        Sidebar->>Render: Pass slot and current state
        Render-->>Sidebar: Return or evaluate slot
        Sidebar->>React: Mount returned ReactNode
    end
```

## Static and Dynamic Slots

A static slot is useful when the same node is valid in every sidebar presentation. The renderer returns it unchanged.

A dynamic slot is useful when content must follow the sidebar state. The renderer calls the function each time the surrounding sidebar renders with the current state.

```typescript
const staticSlot = accountControl;

const adaptiveSlot = ({ minimized, inDrawer, toggle }: NavigationSidebarSlotState) =>
  minimized && !inDrawer ? compactAccountControl : fullAccountControl;
```

The example demonstrates the intended division of responsibilities: the slot decides what it wants to display, while the sidebar decides when and where to invoke it. A host-owned toggle can use `toggle` when it is supplied, but should handle its absence in drawer contexts.

## Integration With the Navigation Sidebar

The helpers are most relevant to the sidebar's host extension points:

- A top slot can add content before primary navigation entries.
- A section slot can add a stateful secondary region between primary and secondary navigation.
- A footer slot can add account or utility content below the navigation entries.

For each extension point, the sidebar controls the surrounding layout, overflow, borders, visibility, and accessibility region. The Navigation Navigation Sidebar Slot module only determines whether content exists and whether a function should be evaluated.

```mermaid
flowchart TD
    Sidebar["Navigation Sidebar"] --> Top["Top Slot"]
    Sidebar --> Primary["Primary Navigation"]
    Sidebar --> Section["Section Slot"]
    Sidebar --> Secondary["Secondary Navigation"]
    Sidebar --> Footer["Footer Slot"]
    Section --> Guard["hasNavigationSidebarSlot"]
    Footer --> Guard
    Guard --> Renderer["renderNavigationSidebarSlot"]
    Renderer --> Region["Rendered Slot Content"]
```

This separation also means a static slot is clipped or laid out according to the sidebar's rules, while a function slot can select a compact representation when `minimized` is true.

## Behavioral Details

### Absence Is Different From an Empty Wrapper

Callers should use the presence guard before rendering a slot container. This avoids adding borders, padding, spacing, or accessibility regions when the host supplied no content. The helper does not inspect the visual size of a node; it only applies the JSX-style absence rules described above.

### Functions Are Treated as Render Strategies

A function-valued slot is not returned as a node. It is called with the state object. This makes the slot a render strategy rather than a static child and allows the same host configuration to work across collapse and drawer transitions.

### State Is Forwarded Without Modification

The renderer does not default, merge, or derive `minimized`, `inDrawer`, or `toggle`. If a host needs a different state, it must construct that state before calling the helper. This keeps state ownership in the navigation sidebar and makes the helper predictable.

### Errors Remain Visible to the Caller

There is no error boundary in either helper. Exceptions raised while evaluating a function slot propagate through the normal React rendering path. Hosts that perform fallible work in slot functions should handle that work at the appropriate application boundary.

## Dependencies and System Placement

The module has a deliberately small dependency surface:

- `ReactNode` from React, for the value returned by the renderer.
- `NavigationSidebarSlot` from the library's navigation types, for the accepted slot shape.
- `NavigationSidebarSlotState` from the library's navigation types, for the state passed to dynamic slots.

It does not call APIs, access browser storage, subscribe to NATS, inspect the router, or depend on a particular navigation variant. The module is therefore reusable by the sidebar's flat, grouped, and sectioned presentations.

The surrounding navigation implementation supplies the broader behavior, including active-item matching, grouped or sectioned entry rendering, collapse state, drawer behavior, and layout. The slot helper is the narrow adapter between that implementation and host-provided React content.

## Maintenance Guidance

When changing this module, preserve these invariants:

1. `undefined`, `null`, and `false` must continue to count as absent unless the sidebar's slot contract intentionally changes.
2. Static nodes must be returned without transformation.
3. Function slots must receive the current `NavigationSidebarSlotState`.
4. The helper must remain free of layout and navigation policy.
5. Any change to the slot or state type should be reviewed together with the navigation sidebar configuration that supplies it.

Tests and callers should cover at least these cases:

| Case | Expected behavior |
| --- | --- |
| `undefined` slot | Presence check returns `false`. |
| `null` slot | Presence check returns `false` at runtime. |
| `false` slot | Presence check returns `false`. |
| Static node | Renderer returns the same node. |
| Function slot | Renderer calls the function with the supplied state. |
| Function result of `null` | Renderer returns `null`, allowing React to render nothing. |

## Summary

The Navigation Navigation Sidebar Slot module is a focused slot-normalization layer. `hasNavigationSidebarSlot` prevents empty host regions from being mounted, while `renderNavigationSidebarSlot` supports both static content and state-aware render functions. Together they let the navigation sidebar expose flexible top, section, and footer extension points without coupling the sidebar's layout and navigation mechanics to the content supplied by an application host.
