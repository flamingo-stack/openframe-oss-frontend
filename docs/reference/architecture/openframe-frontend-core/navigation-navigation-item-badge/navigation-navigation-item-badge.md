# Navigation Navigation Item Badge

The Navigation Navigation Item Badge module provides the small status stamp displayed after a navigation entry's label. It is implemented by the shared `@flamingo-stack/openframe-frontend-core` artifact and is used when a navigation surface needs to communicate a short label such as `Beta` without making the badge itself interactive.

The module contains one React component and its public props interface:

- `NavigationItemBadge` renders the badge.
- `NavigationItemBadgeProps` defines the label, compact rendering mode, styling extension point, and accessibility forwarding contract.

## Module Location and Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined directly in this repository's application code. The frontend consumes it from the `@flamingo-stack/openframe-frontend-core` artifact.

[View the Navigation Navigation Item Badge source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-item-badge.tsx)

## Purpose and Scope

Navigation Navigation Item Badge standardizes how a non-interactive warning-style tag is attached to navigation labels. Its responsibilities are deliberately narrow:

- Accept a required badge label.
- Select the shared warning tag treatment.
- Switch between the normal sidebar size and the smaller mobile-card size.
- Prevent pointer interaction with the badge so the containing navigation row remains the interaction target.
- Forward the optional `aria-hidden` attribute and other supported tag properties through the component.

The component does not decide when a badge is shown, resolve navigation routes, calculate active state, or render a minimized-rail badge. Those concerns remain with the navigation surface that composes it.

## Architecture Overview

Navigation Navigation Item Badge is a presentation leaf. A parent navigation component supplies the label and compactness decision, while the badge delegates visual rendering to the shared `Tag` primitive and class composition to `cn`.

```mermaid
flowchart LR
    Parent["Navigation surface"] --> Badge["NavigationItemBadge"]
    Badge --> Classes["cn class composition"]
    Badge --> Tag["Shared Tag primitive"]
    Tag --> Output["Warning badge span"]
```

The implementation is intentionally stateless. It has no hooks, effects, network calls, route handling, or local state. Each render is determined by the props supplied by its parent.

## Component API

### NavigationItemBadgeProps

| Property | Type | Required | Default | Description |
|---|---|---:|---|---|
| `label` | `string` | Yes | — | Text displayed inside the badge. |
| `compact` | `boolean` | No | `false` | Selects the smaller chip sizing intended for the mobile burger card. |
| `className` | `string` | No | — | Additional classes merged with the component's base classes. |
| `aria-hidden` | `boolean` | No | — | Accessibility attribute forwarded to the rendered tag. |

The implementation also forwards the remaining props collected from the component's props object to the shared tag primitive. In normal usage, callers should treat the documented properties above as the supported module contract and allow the shared primitive to manage its own rendering details.

### NavigationItemBadge

`NavigationItemBadge` renders the supplied `label` using the shared `Tag` component with the following fixed behavior:

- The tag is rendered as a `span`, not as a link or button.
- The tag uses the `warning` variant.
- `pointer-events-none` is always applied so pointer events reach the containing navigation row.
- `shrink-0` prevents the badge from shrinking when the navigation label and badge share limited horizontal space.
- Compact mode adds `h-5` and the system extra-extra-small horizontal padding.
- Compact mode also applies the `text-badge` label style.
- Caller-provided classes are merged last, allowing a consumer to extend or override styling according to its own layout needs.

## Rendering and Layout Behavior

The component supports two surface-specific sizes:

| Surface | `compact` value | Intended result |
|---|---:|---|
| Expanded navigation sidebar row | `false` | Uses the shared default tag dimensions and label styling. |
| Mobile burger card | `true` | Uses a 20px-high chip, compact horizontal padding, and the badge text scale. |
| Minimized navigation rail | Not rendered by this module | The rail relies on its row tooltip and accessible name instead of drawing the badge. |

Compact mode exists because the mobile burger card uses a shorter row than the expanded sidebar. Reusing the normal chip size in that card would make the badge extend beyond neighboring content. The sidebar uses the default chip size, matching other navigation-adjacent status stamps such as the `Beta` treatment described by the source component.

```mermaid
flowchart TD
    Entry["Navigation entry"] --> Surface{"Which surface?"}
    Surface -->|"Expanded sidebar"| Default["Render default warning tag"]
    Surface -->|"Mobile burger card"| Compact["Render compact warning tag"]
    Surface -->|"Minimized rail"| Tooltip["Use row tooltip and accessible name"]
```

## Interaction and Accessibility

The badge is informational, not independently actionable. Applying `pointer-events-none` ensures that hovering or clicking over the chip does not create a competing interaction target inside the navigation row. The parent row remains responsible for navigation, focus behavior, and route activation.

The optional `aria-hidden` prop is forwarded to the underlying tag. This lets a parent decide whether the visible badge text is supplementary to an accessible name already exposed by the navigation item. In the minimized rail, the badge is not drawn; the row's tooltip and accessible name carry the equivalent label instead.

Consumers should avoid making the badge the sole source of meaning when the navigation item's accessible name does not otherwise communicate the status. If the label is visually important to the entry's meaning, the parent navigation item should include it in its accessible naming strategy.

## Data and Control Flow

No data is fetched or transformed by this module. The control flow is limited to choosing classes based on `compact` and passing the result to `Tag`.

```mermaid
sequenceDiagram
    participant Parent as Navigation parent
    participant Badge as NavigationItemBadge
    participant Tag as Shared Tag
    Parent->>Badge: Provide label and compact mode
    Badge->>Badge: Merge base and compact classes
    Badge->>Tag: Pass span, label, warning variant, and classes
    Tag-->>Parent: Render badge within the navigation entry
```

At runtime, the parent owns the lifecycle. When the parent changes the label or compactness, React re-renders the badge with the corresponding content and dimensions. There is no asynchronous state or subscription to coordinate.

## Styling Composition

The styling pipeline has three layers:

1. `NavigationItemBadge` supplies invariant layout classes: `pointer-events-none` and `shrink-0`.
2. Compact mode conditionally supplies the mobile sizing classes.
3. `cn` merges those classes with the optional caller-provided `className`.
4. `Tag` applies the shared warning variant and renders the label.

This arrangement keeps the visual language centralized in the shared `Tag` primitive while allowing the navigation component to express its layout-specific size. The badge should not duplicate warning colors, typography tokens, or tag geometry locally.

## Integration Guidance

Use the module when a navigation entry needs a short, non-interactive status stamp:

```tsx
<NavigationItemBadge label="Beta" />
```

Use compact mode for a short navigation row such as a mobile burger card:

```tsx
<NavigationItemBadge label="Beta" compact />
```

When composing the badge into a clickable navigation row:

- Keep the row, link, or button as the interaction target.
- Pass a concise label that fits the available navigation width.
- Choose `compact` based on the rendered surface rather than the content alone.
- Ensure the parent accessible name remains meaningful when `aria-hidden` is used.
- Prefer the shared warning variant supplied by the component instead of recreating badge styles in the parent.

## Relationship to Navigation Surfaces

The badge is a leaf used by broader navigation components. The surrounding navigation system is responsible for grouping entries, rendering rows, handling active-route matching, and choosing whether a surface displays labels. Navigation Navigation Item Badge only supplies the visual status stamp after a label.

This separation is important for responsive behavior: expanded and mobile surfaces can render the same component with different sizing, while the minimized rail can omit it and preserve the status information through the row's tooltip and accessible name.

## Testing and Maintenance Considerations

Changes to this module should preserve the following observable behavior:

- `label` appears in the rendered tag.
- The rendered element is a `span` through the `Tag` primitive.
- The warning variant remains selected.
- Base pointer and flex-sizing classes remain present.
- Compact mode changes both chip sizing and label typography.
- Custom classes continue to be accepted.
- Accessibility attributes can be forwarded to the rendered tag.
- The badge remains non-interactive and does not capture pointer events.

Because the component has no state or external effects, focused tests can remain at the rendering and class-contract level. Integration coverage belongs in the navigation surfaces that decide when to show the badge and how its accessible name is assembled.

## Dependency Summary

| Dependency | Role |
|---|---|
| `cn` from the shared utility layer | Merges invariant, conditional, and caller-provided classes. |
| `Tag` from the shared UI layer | Renders the semantic `span`, label, warning variant, and tag presentation. |
| Navigation parent | Supplies the label, chooses compact mode, and owns navigation interaction and accessibility context. |

Navigation Navigation Item Badge is therefore a small, reusable adapter between navigation layout decisions and the shared tag design system. Its implementation belongs to the OpenFrame OSS Library, while the consuming application determines where the badge appears and what the label means.
