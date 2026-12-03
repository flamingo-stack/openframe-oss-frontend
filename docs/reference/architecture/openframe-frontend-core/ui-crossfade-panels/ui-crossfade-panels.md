# Ui Crossfade Panels

The Ui Crossfade Panels module provides a keep-mounted panel stack for tab-like interfaces. It renders all supplied panels in the same CSS grid cell and changes the visible panel with an opacity crossfade. The design preserves the stack height, prevents inactive content from participating in interaction or accessibility navigation, and honors users' reduced-motion preferences.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is implemented in [`crossfade-panels.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/crossfade-panels.tsx).

## Purpose And Scope

Ui Crossfade Panels is intended for content surfaces where switching should feel seamless and where panel content is inexpensive enough to remain mounted. Typical uses include media rails, dashboard views, strips, and other tab-controlled surfaces whose height should not jump during a switch.

It is deliberately different from a mount-one-panel-at-a-time pattern. Keeping inactive panels mounted preserves their local component state and allows the browser to crossfade between already-rendered surfaces. The trade-off is that inactive panel content remains in the DOM; content with its own continuous animation must pause itself when hidden.

## Architecture Overview

The module has one public rendering component and two related public types:

- `CrossfadePanels` is the container that maps panel descriptors to wrapper elements.
- `CrossfadePanel` describes one panel with a string `id` and a React `content` node.
- `CrossfadePanelsProps` defines the container inputs, including the active panel, panel collection, transition duration, and class-name extension points.

```mermaid
flowchart LR
    Consumer["Tab Orchestrator"] --> Props["CrossfadePanelsProps"]
    Props --> Container["CrossfadePanels"]
    Container --> PanelA["Panel Wrapper A"]
    Container --> PanelB["Panel Wrapper B"]
    Container --> PanelN["Panel Wrapper N"]
    PanelA --> Content["React Panel Content"]
    PanelB --> Content
    PanelN --> Content
    Container --> Utility["cn Class Merger"]
```

`CrossfadePanels` does not own tab selection. The consumer supplies `activeId`; the component derives each wrapper's active state by comparing that value with the panel's `id`.

## Public API

### `CrossfadePanel`

`CrossfadePanel` is the descriptor for one panel:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Identifier compared with `activeId`. It should be unique within the `panels` array. |
| `content` | `React.ReactNode` | Content rendered inside the panel wrapper. |

The implementation uses `id` as the React key. Duplicate identifiers therefore undermine both active-state selection and React reconciliation and should be avoided by callers.

### `CrossfadePanelsProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `activeId` | `string \| undefined` | None | Identifier of the panel that should be active. |
| `panels` | `ReadonlyArray<CrossfadePanel>` | None | Ordered panel descriptors to render. |
| `durationMs` | `number` | `300` | CSS transition duration applied to every panel wrapper. |
| `className` | `string` | None | Additional classes for the outer grid container. |
| `panelClassName` | `string` | None | Additional classes applied to every panel wrapper. |

An empty `panels` array returns `null`, so the component produces no container in that case. If `activeId` is `undefined` or does not match any panel identifier, every wrapper is inactive. The grid still reserves the height required by the stacked panels, but no panel is visible.

## Rendering Model

The outer element is a full-width CSS grid. Each panel wrapper is placed at `col-start-1 row-start-1`, causing all wrappers to occupy the same grid cell. CSS grid sizing uses the largest content contribution in that cell, which gives the stack a stable height while the active panel changes.

```mermaid
flowchart TD
    Start["Receive activeId and panels"] --> Empty{{"Panels empty?"}}
    Empty -->|"yes"| Null["Return null"]
    Empty -->|"no"| Grid["Render full-width grid"]
    Grid --> Map["Map each panel descriptor"]
    Map --> Compare["Compare panel id with activeId"]
    Compare --> Active["Active wrapper: visible, opaque, above"]
    Compare --> Inactive["Inactive wrapper: hidden, transparent, inert"]
    Active --> Stack["Shared grid-cell stack"]
    Inactive --> Stack
```

The component does not conditionally mount panel content. Every descriptor is rendered on every render while the collection is non-empty. Only wrapper state changes when `activeId` changes.

## State And Layering Behavior

Each wrapper receives a common set of layout and transition classes:

- `col-start-1 row-start-1` stacks all wrappers in one grid cell.
- `min-w-0` prevents wide child content from forcing the stack beyond its available width.
- `transition-[opacity,visibility]` transitions opacity and visibility together.
- `ease-out` gives the transition an ease-out timing curve.
- `motion-reduce:transition-none` removes the transition for reduced-motion users.
- The inline `transitionDuration` style uses `durationMs` in milliseconds.

The active wrapper additionally receives `visible z-[1] opacity-100`. The elevated stacking order makes the incoming panel composite above the outgoing panel during the crossfade regardless of descriptor order.

Inactive wrappers receive `pointer-events-none invisible opacity-0`. Visibility transitions alongside opacity, so an outgoing wrapper remains paintable during the fade and becomes hidden after the transition settles. Once hidden, it no longer contributes painted content.

```mermaid
stateDiagram-v2
    [*] --> Inactive
    Inactive --> FadingIn: id matches activeId
    FadingIn --> Active: opacity reaches 100 percent
    Active --> FadingOut: activeId changes
    FadingOut --> Inactive: visibility becomes hidden
```

## Accessibility And Interaction Isolation

The active state is applied consistently across visual, pointer, and accessibility behavior:

- `aria-hidden` is set to `true` on inactive wrappers and omitted on the active wrapper.
- `inert` is set on inactive wrappers and omitted on the active wrapper, removing inactive descendants from sequential interaction and interaction dispatch.
- `pointer-events-none` prevents pointer events from leaking through an invisible inactive layer.
- `invisible` prevents the settled inactive layer from being painted while allowing the CSS visibility transition to coordinate with opacity.

This combination prevents hidden content from creating tab stops, screen-reader duplication, hover effects, or accidental clicks. Consumers should still provide the tab control itself with an appropriate selection state and relationship to the panel content; Ui Crossfade Panels only manages the panel stack.

## Transition And Reduced Motion

The default transition duration is 300 milliseconds. Passing `durationMs` changes the duration for both opacity and visibility on every wrapper. The value is interpolated into the inline style as a millisecond string.

The `motion-reduce:transition-none` class disables the CSS transition when the user's operating-system preference requests reduced motion. The component still applies the same active and inactive visibility attributes, so reduced motion changes presentation timing rather than panel semantics.

```tsx
<CrossfadePanels
  activeId={selectedView}
  durationMs={200}
  panels={[
    { id: 'summary', content: <SummaryView /> },
    { id: 'activity', content: <ActivityView /> },
  ]}
/>
```

The example uses the public API only: a controlling value selects the active identifier, and each panel supplies a stable identifier and React node.

## Data And Interaction Flow

A typical update proceeds as follows:

```mermaid
sequenceDiagram
    participant Control as Tab Control
    participant Consumer as Consumer State
    participant Panels as CrossfadePanels
    participant Browser as Browser Layout
    Control->>Consumer: Select panel identifier
    Consumer->>Panels: Render with new activeId
    Panels->>Panels: Compare activeId with every panel id
    Panels->>Browser: Update opacity, visibility, inert, and aria-hidden
    Browser->>Browser: Keep wrappers in one grid cell
    Browser-->>Control: Display the selected panel after transition
```

The panel content itself is not fetched, mounted, or unmounted by this module. Any data loading, state synchronization, or error handling belongs to the supplied panel content or to the surrounding consumer.

## Dependency Boundaries

The implementation has a small dependency surface:

- React types and `React.ReactNode` define the content contract.
- The local `cn` utility merges base, state, and caller-provided class names.
- Browser CSS grid, opacity, visibility, pointer-events, and reduced-motion behavior provide the visual and interaction mechanics.
- The consuming tab control owns selection state and passes the resulting `activeId`.

```mermaid
flowchart TD
    React["React Node Contract"] --> Crossfade["CrossfadePanels"]
    Classes["cn Class Merger"] --> Crossfade
    CSS["Browser CSS Features"] --> Crossfade
    Selector["Consumer Selection State"] --> Crossfade
    Crossfade --> Surface["Stable Crossfading Surface"]
```

No network, storage, router, or application-data dependency is present in the component implementation.

## Usage Guidance

### Choose Ui Crossfade Panels When

- Panel content is cheap enough to remain mounted.
- Switching should preserve panel-local state.
- The surrounding layout should retain the height of the largest panel.
- A soft visual transition is preferable to an abrupt replacement.
- The panel content can tolerate remaining mounted while inactive.

### Prefer A Mount-One-Panel Pattern When

- Hidden content is expensive to render or retain.
- Unmounting is required to release resources.
- Hidden content must stop all effects automatically.
- A panel's height should be removed from layout when it is not selected.

The source implementation explicitly positions this component as complementary to a mount-one-panel content pattern, rather than as a replacement for it.

### Pause Ongoing Activity When Needed

Keeping content mounted means child animations, timers, subscriptions, or request loops may continue while their wrapper is hidden. Lightweight content is generally suitable, but heavier content should receive a visibility signal from its consumer and pause itself when inactive. The crossfade wrapper does not automatically stop child activity.

## Edge Cases And Operational Notes

- **No panels:** returns `null`; no empty grid wrapper is emitted.
- **Undefined active identifier:** all panels become inactive while the stack retains its reserved height.
- **Unknown active identifier:** behavior is the same as an undefined identifier; no wrapper is visible.
- **Duplicate panel identifiers:** multiple wrappers may be treated as active, so identifiers should be unique.
- **Zero or unusual durations:** the value is passed through to CSS as provided; callers should supply a valid non-negative duration.
- **Changing panel order:** React keys are based on `id`, so stable identifiers help preserve child identity when order changes.
- **Wide content:** the built-in `min-w-0` prevents the wrapper from forcing grid overflow, while `panelClassName` can add consumer-specific constraints.

## Testing Considerations

Tests for consumers or the shared component should verify the observable contract rather than implementation details:

1. An empty panel list renders no output.
2. The matching identifier receives the active visual state and is not marked inert or hidden from assistive technology.
3. Non-matching identifiers receive transparent, non-interactive, accessibility-hidden wrappers.
4. An undefined or unknown identifier leaves the stack present but with no active panel.
5. The default duration is 300 milliseconds and a supplied duration is applied to every wrapper.
6. All panel content remains mounted when the active identifier changes.
7. Caller classes are preserved on the outer container and on each panel wrapper.
8. Reduced-motion behavior is represented by the motion-reduction class.

## Source Reference

The authoritative implementation for this module is [`openframe-frontend-core/src/components/ui/crossfade-panels.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/crossfade-panels.tsx) in the `openframe-oss-lib` repository. This frontend consumes the component through the `@flamingo-stack/openframe-frontend-core` artifact.
