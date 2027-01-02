# Crossfade Panels Ui

The Crossfade Panels Ui module provides a client-side React component for switching between a set of already-mounted content panels without changing the surrounding layout height. It is designed for lightweight content surfaces such as strips, media rails, and dashboard views where a seamless visual transition is more important than unmounting inactive content.

The module is implemented by the OpenFrame Frontend Core library and consumed by applications in `apps/web`. Its source is [`crossfade-panels.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/crossfade-panels.tsx).

## Purpose And Scope

Crossfade Panels Ui solves four related presentation problems:

- Keeps every panel mounted so switching does not destroy and recreate panel content.
- Places all panels in one grid cell so the stack reserves the height of its tallest panel.
- Crossfades the active and inactive layers through opacity and visibility transitions.
- Makes inactive content non-interactive and inaccessible to keyboard and assistive-technology users.

The component is intentionally a presentation primitive. It does not own tab state, navigation state, data fetching, panel selection, or animation state inside panel content. A parent supplies the selected identifier through `activeId`.

## Module Architecture

Crossfade Panels Ui has a small, self-contained architecture with one public component, one panel data contract, and one props contract. The component delegates class-name composition to the shared `cn` utility from OpenFrame Frontend Core.

```mermaid
flowchart LR
    Consumer["Tab Or Navigation Consumer"] --> Props["CrossfadePanelsProps"]
    Props --> Component["CrossfadePanels"]
    Component --> PanelContract["CrossfadePanel Records"]
    Component --> ClassNames["cn Utility"]
    Component --> Stack["Grid Panel Stack"]
    Stack --> Active["Active Panel"]
    Stack --> Inactive["Inactive Panels"]
```

The public concepts are:

| Concept | Responsibility |
|---|---|
| `CrossfadePanel` | Associates a stable string `id` with a React node in `content`. |
| `CrossfadePanelsProps` | Defines the selected panel, panel collection, transition duration, and styling extensions. |
| `CrossfadePanels` | Renders the grid stack and applies active or inactive behavior to each panel wrapper. |

## Public API

### CrossfadePanel

`CrossfadePanel` is the item shape accepted by the `panels` property:

- `id: string` — Stable identifier used for comparison with `activeId` and as the rendered React key.
- `content: React.ReactNode` — Content rendered inside the panel wrapper.

The identifier is a comparison key, not a generated fallback. Consumers should keep identifiers unique within one `CrossfadePanels` instance. Duplicate identifiers would cause multiple panels to be treated as active and would also create duplicate React keys.

### CrossfadePanelsProps

| Property | Type | Default | Description |
|---|---|---:|---|
| `activeId` | `string \| undefined` | None | Identifier of the panel that should be visible. An unknown or absent identifier hides every panel while preserving the stack's reserved height. |
| `panels` | `ReadonlyArray<CrossfadePanel>` | Required | Ordered panel records to render. |
| `durationMs` | `number` | `300` | CSS transition duration applied to each panel wrapper. |
| `className` | `string` | None | Additional classes applied to the outer grid container. |
| `panelClassName` | `string` | None | Additional classes applied to every panel wrapper. The wrapper already includes `min-w-0`. |

An empty `panels` array is a deliberate no-render case: the component returns `null` rather than an empty grid container.

## Rendering Model

The component renders one outer `div` with `grid w-full`. Each panel is rendered as a child with `col-start-1 row-start-1`, placing all panel wrappers in the same grid cell. Because grid sizing accounts for the content of the stacked items, the row is sized to the tallest panel.

```mermaid
flowchart TD
    Input["Panel Inputs"] --> EmptyCheck{{"Panels Empty?"}}
    EmptyCheck -->|"Yes"| NullResult["Render Nothing"]
    EmptyCheck -->|"No"| Grid["Create Full Width Grid"]
    Grid --> MapPanels["Map Every Panel"]
    MapPanels --> Compare["Compare Panel Id With Active Id"]
    Compare -->|"Match"| ActiveWrapper["Visible Active Wrapper"]
    Compare -->|"No Match"| HiddenWrapper["Hidden Inactive Wrapper"]
    ActiveWrapper --> SameCell["Place In Grid Cell"]
    HiddenWrapper --> SameCell
    SameCell --> HeightLock["Reserve Tallest Panel Height"]
```

The `key` for each wrapper is the panel `id`, which allows React to preserve each panel's mounted subtree as the active selection changes. The component does not conditionally remove inactive panel content from the render tree.

## Active And Inactive States

Each panel is classified by the expression `p.id === activeId`.

### Active Panel

The active wrapper receives classes that make it visible and place it above the other layers during the transition:

- `visible`
- `z-[1]`
- `opacity-100`

The active wrapper has `aria-hidden` and `inert` omitted. Its content can therefore participate in normal interaction and accessibility navigation.

### Inactive Panel

Every non-matching wrapper receives classes that make it unavailable to users:

- `pointer-events-none`
- `invisible`
- `opacity-0`

It also receives `aria-hidden` and `inert`. This combination prevents pointer interaction, removes the hidden subtree from the accessibility tree, and prevents hidden descendants from becoming focus targets.

If `activeId` is `undefined` or does not match any panel identifier, all wrappers follow the inactive path. The grid remains mounted, so its layout reservation can remain based on the panel contents, but no panel is visible.

## Transition And Crossfade Behavior

The wrapper uses `transition-[opacity,visibility]` with `ease-out`. The supplied `durationMs` value is converted to an inline CSS duration in milliseconds for each panel. The default duration is `300ms`.

Visibility transitions alongside opacity. As the active identifier changes, the outgoing panel can remain paintable while its opacity fades out, then settle into `visibility: hidden`. At the same time, the incoming panel fades to full opacity. The active wrapper's `z-[1]` ensures it composites above the other wrapper during the overlap, independent of the order of the panel records.

```mermaid
sequenceDiagram
    participant Parent as Parent Selection State
    participant Stack as CrossfadePanels
    participant Old as Outgoing Panel
    participant New as Incoming Panel
    Parent->>Stack: Change activeId
    Stack->>Old: Apply opacity 0 and hidden state
    Stack->>New: Apply opacity 100 and visible state
    Note over Old,New: Both remain mounted in one grid cell during the transition
    Old-->>Stack: Fade completes and remains non-paintable
    New-->>Stack: Becomes the active composited layer
```

The transition is presentation-only. Panel content that starts its own timers, request loops, marquee animations, or other ongoing work remains mounted and can continue running while hidden. A consumer embedding expensive or continuously animated content must pause that work using its own visibility signal when appropriate.

## Accessibility And Interaction Safety

Crossfade Panels Ui encodes the inactive-panel safety rules in one place:

1. `aria-hidden` hides inactive content from assistive technologies.
2. `inert` prevents focus and interaction within inactive content.
3. `pointer-events-none` prevents mouse or pointer events from leaking through an invisible layer.
4. `invisible` ensures the settled inactive wrapper is not painted.
5. The active wrapper omits these inactive attributes and classes.

This is particularly important because all panels stay mounted. Opacity alone would make a panel look absent while leaving its descendants potentially interactive or discoverable. The component therefore treats visibility, accessibility, and pointer behavior as one state transition.

## Motion Preferences

The wrapper includes `motion-reduce:transition-none`. When the user prefers reduced motion, the opacity and visibility transition is collapsed to an immediate state change. The panel stack and height-locking behavior remain unchanged; only the animated interpolation is removed.

## Data And Control Flow

The parent owns selection and supplies a read-only panel collection. Crossfade Panels Ui derives all rendering state locally from the supplied values.

```mermaid
flowchart TD
    ParentState["Parent Owns Selected Id"] --> ActiveProp["activeId"]
    PanelSource["Panel Definitions"] --> PanelsProp["panels"]
    DurationConfig["Optional Duration"] --> DurationProp["durationMs"]
    ActiveProp --> RenderDecision["Per Panel Id Comparison"]
    PanelsProp --> RenderDecision
    DurationProp --> TransitionStyle["Inline Transition Duration"]
    RenderDecision --> Accessibility["aria-hidden And inert"]
    RenderDecision --> VisualState["Opacity And Visibility Classes"]
    Accessibility --> Wrapper["Rendered Panel Wrapper"]
    VisualState --> Wrapper
    TransitionStyle --> Wrapper
```

There is no internal selection state and no callback prop. To change panels, the surrounding tab control or navigation layer updates `activeId` and re-renders the component.

## Styling Extension Points

Styling is composed through the shared `cn` utility in three places:

- The outer container combines the fixed `grid w-full` classes with `className`.
- Every panel wrapper combines its layout and state classes with `panelClassName`.
- State classes are selected after the shared transition and layout classes, allowing the component to preserve its invariants while consumers add presentation-specific classes.

The built-in `min-w-0` on each panel wrapper prevents long content from forcing an unexpectedly wide grid item. Consumers can add additional classes for panel-specific layout needs, but should avoid overriding the stack's positioning, opacity, visibility, or interaction rules unless they are deliberately replacing the component's invariants.

## Usage Pattern

The following example shows the intended relationship between a parent selection control and the panel stack. The selection state remains outside Crossfade Panels Ui.

```tsx
<CrossfadePanels
  activeId={activePanelId}
  panels={[
    { id: 'overview', content: <OverviewPanel /> },
    { id: 'activity', content: <ActivityPanel /> },
    { id: 'media', content: <MediaPanel /> },
  ]}
  durationMs={300}
  className="rounded-lg"
  panelClassName="min-w-0"
/>
```

This pattern is appropriate when the panel subtrees are inexpensive enough to stay mounted and when preserving their local state across switches is useful. A tab control can use the same identifiers for its selected value and the panel records' `id` values.

## When To Use Crossfade Panels Ui

Use Crossfade Panels Ui when:

- Panel content is lightweight or intentionally stateful across switches.
- A stable surrounding height is important.
- The transition should feel continuous rather than replace the content abruptly.
- The parent already has a selected panel identifier.
- Hidden content can safely remain mounted, or the content can self-pause expensive work.

Do not use it as a default replacement for mount-on-demand content. The component source explicitly distinguishes it from a `TabContent` pattern that mounts one panel at a time. Heavy administrative surfaces, resource-intensive views, and content that must stop all work while hidden are better served by unmounting or by a component with an explicit pause mechanism.

## Invariants And Edge Cases

### Height Lock

All wrappers share one grid cell, so the stack behaves as one layout block sized by the largest panel. Switching active panels does not normally produce a content-height jump or cumulative layout shift.

### Empty Panel Collection

When `panels.length` is zero, the component returns `null`. No outer grid or panel wrapper is created.

### Unknown Active Identifier

When no panel identifier matches `activeId`, every panel is inactive. The stack's layout reservation remains, but there is no visible active layer. This behavior is intentional and avoids choosing an arbitrary fallback panel.

### Duplicate Panel Identifiers

Identifiers should be unique. Duplicate identifiers make more than one panel active and violate the one-active-panel assumption. They also produce duplicate React keys, which can prevent predictable subtree preservation.

### Reduced Motion

Reduced-motion users receive an immediate swap rather than an animated fade, while accessibility and height-lock behavior continue to apply.

### Hidden Animated Content

Mounted content is not automatically paused. Any panel with ongoing animation or polling must implement its own visibility-aware pause behavior if continued work is undesirable.

## Dependency And Ownership Boundaries

Crossfade Panels Ui is part of the OpenFrame Frontend Core artifact consumed by this frontend application. Its direct implementation dependency is the shared `cn` utility used to merge class names. It does not directly depend on NATS, application data services, routing, or domain-specific state.

```mermaid
flowchart LR
    FrontendApp["Frontend Application"] --> CoreArtifact["OpenFrame Frontend Core"]
    CoreArtifact --> Crossfade["Crossfade Panels Ui"]
    Crossfade --> Cn["Shared cn Utility"]
    Crossfade --> React["React Rendering Runtime"]
    Crossfade --> Browser["CSS Grid And Accessibility APIs"]
```

The implementation source is maintained in the [`OpenFrame OSS Library`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/crossfade-panels.tsx), while this repository's application layer supplies the panel data and active selection.

## Maintenance Guidance

When changing Crossfade Panels Ui, preserve the following contracts:

- Keep all supplied panels mounted while the component is rendered.
- Keep every wrapper in the same grid cell to retain height locking.
- Preserve the inactive combination of `aria-hidden`, `inert`, `pointer-events-none`, and invisible styling.
- Preserve the active layer's stacking order during overlap.
- Keep reduced-motion behavior immediate.
- Treat an unknown `activeId` as no active panel rather than silently selecting the first panel.
- Ensure any new styling extension does not make inactive content focusable or clickable.

These rules are the core behavior of the module, not incidental styling details.

## Source Reference

- [Crossfade Panels Ui implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/crossfade-panels.tsx)
