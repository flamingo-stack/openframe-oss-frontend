# Urgency Badge

The Urgency Badge module provides the shared visual representation of security-story urgency across the OpenFrame frontend. It converts a typed urgency value into a consistent status badge containing a text label, a semantic color scheme, and an icon. The component is implemented in the reusable OpenFrame frontend library and is consumed by applications such as `apps/web`.

The Urgency Badge is intentionally small, but it is a presentation contract used wherever urgency appears: security-story cards and pages, the desk queue, and chat cards. Centralizing this behavior keeps urgency labels, colors, icons, and loading behavior consistent throughout the product.

## Source And Ownership

The component is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this repository.

- Component: [`UrgencyBadge`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/urgency/urgency-badge.tsx)
- Consumed artifact version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- Primary application context: `apps/web`

## Purpose And Responsibilities

The Urgency Badge has four responsibilities:

1. Accept a valid `SecurityStoryUrgency` value.
2. Select the corresponding product label from `SECURITY_STORY_URGENCY_LABELS`.
3. Select the corresponding semantic color from `SECURITY_STORY_URGENCY_BADGE`.
4. Select an icon and pass all presentation values to the shared `StatusBadge` component.

The component does not fetch data, calculate urgency, navigate, or mutate application state. Urgency is expected to have already been determined by the security-story domain model or its surrounding view.

## Architecture Overview

The component is an adapter between the security-story domain vocabulary and the generic status-badge presentation component.

```mermaid
flowchart LR
    DomainValue["Security-story urgency"] --> UrgencyBadge["UrgencyBadge"]
    CopyMap["Urgency labels"] --> UrgencyBadge
    ColorMap["Urgency color schemes"] --> UrgencyBadge
    IconMap["Urgency icon map"] --> UrgencyBadge
    UrgencyBadge --> StatusBadge["StatusBadge"]
    StatusBadge --> RenderedBadge["Rendered urgency badge"]
```

The domain value, copy map, color map, and icon map are combined at render time. `UrgencyBadge` then delegates the actual badge rendering to `StatusBadge` with a fixed `card` variant.

## Supported Urgency Values

`UrgencyBadge` supports the three values represented by `SecurityStoryUrgency`:

| Urgency value | Display label | Icon | Color scheme | Meaning |
| --- | --- | --- | --- | --- |
| `act_today` | Act today | `AlertTriangle` | `error` | The item needs action today. |
| `this_week` | This week | `Clock` | `orangeSoft` | The item should be addressed during the current week. |
| `watch` | Keep an eye on | `Eye` | `default` | The item should be monitored without an immediate action deadline. |

The labels and color schemes are provided by the shared security-story copy utility. The icon mapping is local to the component:

```typescript
const URGENCY_ICON: Record<SecurityStoryUrgency, ReactNode> = {
  act_today: <AlertTriangle />,
  this_week: <Clock />,
  watch: <Eye />,
};
```

The icon is deliberately paired with text. The badge therefore does not rely on color alone to communicate urgency, which improves recognition for users who cannot distinguish the color treatments.

## Component API

`UrgencyBadge` accepts the following props:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `urgency` | `SecurityStoryUrgency` | Yes | The urgency classification to display. |
| `loading` | `boolean` | No | Passes loading state to `StatusBadge`. |
| `staticText` | `boolean` | No | Marks the label as static copy rather than data that is still being read. |

The component returns the shared `StatusBadge` element with these fixed and derived values:

| `StatusBadge` value | Source |
| --- | --- |
| `staticText` | The optional `staticText` prop |
| `variant` | Fixed to `card` |
| `colorScheme` | `SECURITY_STORY_URGENCY_BADGE[urgency]` |
| `text` | `SECURITY_STORY_URGENCY_LABELS[urgency]` |
| `icon` | `URGENCY_ICON[urgency]` |
| `loading` | The optional `loading` prop |

## Rendering Flow

The rendering path is synchronous and deterministic. Given the same urgency and presentation props, the component produces the same `StatusBadge` configuration.

```mermaid
flowchart TD
    Start["Receive urgency props"] --> Validate["Use typed SecurityStoryUrgency"]
    Validate --> SelectLabel["Select urgency label"]
    Validate --> SelectColor["Select semantic color"]
    Validate --> SelectIcon["Select urgency icon"]
    SelectLabel --> Assemble["Assemble StatusBadge props"]
    SelectColor --> Assemble
    SelectIcon --> Assemble
    Assemble --> ApplyState["Apply loading and static-text options"]
    ApplyState --> Render["Render card badge"]
```

There is no fallback branch in the component. The `Record<SecurityStoryUrgency, ...>` declarations make the supported urgency set explicit at compile time. Callers should provide values that conform to the shared type rather than inventing new strings locally.

## Component Interaction

The following sequence describes a normal render from a parent view.

```mermaid
sequenceDiagram
    participant Parent as Parent security-story view
    participant Badge as UrgencyBadge
    participant Maps as Shared urgency maps
    participant Status as StatusBadge
    Parent->>Badge: Provide urgency and optional display state
    Badge->>Maps: Read label and color for urgency
    Badge->>Badge: Read icon for urgency
    Badge->>Status: Pass card badge configuration
    Status-->>Parent: Render text, icon, color, and state
```

The parent remains responsible for obtaining the urgency value and deciding whether the view is loading. The Urgency Badge remains responsible for translating that value into the standard visual treatment.

## Loading Behavior

The optional `loading` prop is forwarded directly to `StatusBadge`. This allows the shared badge implementation to control its loading presentation without the Urgency Badge duplicating skeleton or placeholder logic.

`staticText` has a different purpose. The component documentation describes urgency as written copy, such as a legend, rather than data that must be read from a loading source. When `staticText` is enabled, the flag is passed through so the badge can preserve that distinction while the surrounding UI is in a loading scope.

This separation gives callers two independent controls:

- `loading` describes the visual loading state.
- `staticText` describes whether the displayed copy is stable interface text.

## Accessibility And Visual Semantics

The component combines three communication channels:

- **Text:** The label communicates the urgency explicitly, including `Act today`, `This week`, or `Keep an eye on`.
- **Icon:** `AlertTriangle`, `Clock`, and `Eye` reinforce the meaning without depending on color perception.
- **Color:** The shared semantic color scheme provides quick visual scanning and follows product-specific palette decisions.

The implementation comment explicitly requires the word and sign to be shown together. Consumers should therefore avoid replacing the component with a color-only indicator or displaying the icon without its label.

## Dependency Boundaries

The module has a narrow dependency boundary:

```mermaid
flowchart TD
    UrgencyType["SecurityStoryUrgency type"] --> UrgencyBadge["UrgencyBadge"]
    CopyConstants["Security-story copy constants"] --> UrgencyBadge
    LucideIcons["lucide-react icons"] --> UrgencyBadge
    StatusComponent["UI StatusBadge"] --> UrgencyBadge
    UrgencyBadge --> ConsumerViews["Cards, pages, queue, and chat views"]
```

### Security-Story Type

`SecurityStoryUrgency` defines the accepted urgency vocabulary. It is the type-level boundary that prevents callers from passing arbitrary values to the component.

### Security-Story Copy

`SECURITY_STORY_URGENCY_LABELS` owns user-facing text, while `SECURITY_STORY_URGENCY_BADGE` owns the semantic color selection. Keeping these values outside the component avoids duplicating product copy and palette decisions in each consumer.

### Lucide Icons

The component imports `AlertTriangle`, `Clock`, and `Eye` from `lucide-react`. Each icon is stored as a `ReactNode` in the local `URGENCY_ICON` record and selected by the same urgency key used by the label and color maps.

### Status Badge

`StatusBadge` is the shared low-level renderer. `UrgencyBadge` supplies its semantic inputs and fixes the variant to `card`, while `StatusBadge` remains responsible for the common badge layout and state presentation.

## Design Invariants

The following invariants should be preserved when modifying the module:

1. Every supported urgency has a label, color scheme, and icon.
2. The same urgency key selects all three presentation values.
3. The `card` variant remains the standard urgency presentation.
4. Text and icon remain present together so meaning is not conveyed by color alone.
5. Loading behavior remains delegated to `StatusBadge`.
6. Static copy behavior remains separate from loading behavior.
7. The component remains presentation-only and does not introduce data fetching or business rules.

## Extension Guidance

To add a new urgency level, update the shared `SecurityStoryUrgency` type and the corresponding shared label and color maps first. Then add the new icon entry to `URGENCY_ICON`. TypeScript's `Record` declarations are intended to expose incomplete mappings during development.

After changing the urgency vocabulary, verify all views that display security stories, including cards, detail pages, the desk queue, and chat cards. These consumers rely on the shared component to remain visually consistent.

Avoid adding urgency-specific branching to individual consumers. If a new presentation rule is broadly applicable, it belongs in the Urgency Badge or in the shared status-badge system rather than in each parent view.

## Operational Summary

At runtime, the Urgency Badge performs a small pure transformation:

1. Receive a typed urgency value.
2. Look up its product copy, semantic color, and icon.
3. Combine those values with optional loading and static-copy flags.
4. Render the shared card-style status badge.

Because it has no network, storage, or event dependencies, the module is low risk to render in server-side, client-side, loading, and embedded application contexts as long as the surrounding application provides the shared React and UI-library dependencies.