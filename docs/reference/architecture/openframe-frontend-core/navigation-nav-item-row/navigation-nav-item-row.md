# Navigation Nav Item Row

The Navigation Nav Item Row module provides a reusable navigation row for the OpenFrame frontend. It is implemented by the shared `@flamingo-stack/openframe-frontend-core` package and rendered by applications that consume the package.

The component adapts one `NavLink` into four presentation modes: a desktop panel row, a mobile navigation sheet row, a compact mega-menu side row, or a label-only footer link. It also centralizes icon rendering, optional unread counters, focus styling, navigation callbacks, and label resolution.

## Module Scope

| Item | Details |
| --- | --- |
| Repository | `flamingo-stack/openframe-oss-frontend` |
| Runtime source | `openframe-oss-lib` |
| Package | `@flamingo-stack/openframe-frontend-core` |
| Source file | [`nav-item-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/nav-item-row.tsx) |
| Public component | `NavItemRow` |
| Public props type | `NavItemRowProps` |
| Published frontend dependency | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |

The module does not fetch navigation data or decide which links are visible. Those responsibilities belong to the navigation configuration and navigation container layers. The row receives an already-resolved `NavLink` and focuses on presentation and activation behavior.

## Responsibilities

The Navigation Nav Item Row module:

- Resolves display text through `navLinkLabel`.
- Selects layout and typography classes from the requested variant.
- Renders a configured entity icon as a circular avatar when `link.icon` is present.
- Renders a named icon inside a bordered tile when only `link.iconName` is present.
- Omits the glyph when neither icon representation is configured.
- Adds an `UnreadCountBadge` when a truthy badge value is supplied.
- Passes the row to an injectable site-navigation link renderer.
- Calls `onNavigate` when the rendered link is activated.
- Applies the shared `NAV_FOCUS_CLASS` to every variant.

It deliberately leaves routing and the concrete anchor or link implementation to `renderLink`, whose default is `defaultRenderSiteNavLink`.

## Architecture Overview

```mermaid
flowchart LR
    Config["Navigation Configuration"] --> Link["NavLink"]
    Link --> Row["NavItemRow"]
    Row --> Label["navLinkLabel"]
    Row --> Glyph["Row Glyph"]
    Row --> Badge["Unread Count Badge"]
    Row --> Renderer["Site Navigation Link Renderer"]
    Renderer --> Destination["Application Route or Link"]
```

The component is a presentation boundary between navigation data and the application’s link system. `NavItemRow` builds the row content, while the renderer determines how that content becomes an interactive navigation element.

## Public API

### `NavItemRowProps`

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `link` | `NavLink` | Required | Supplies the destination, label data, icon data, description, and optional “Built on” text. |
| `variant` | `NavItemRowVariant` | `panel` | Selects the row layout: `panel`, `sheet`, `side`, or `label`. |
| `renderLink` | `SiteNavLinkRenderer` | `defaultRenderSiteNavLink` | Receives the link, generated class name, children, and optional click handler. |
| `badge` | `number` | `undefined` | Renders an `UnreadCountBadge` when the value is truthy. A value of `0` renders no badge. |
| `onNavigate` | `() => void` | `undefined` | Runs after activation through the renderer-provided `onClick` callback. |
| `className` | `string` | `undefined` | Adds consumer-supplied classes to the generated row class list. |

### `NavItemRowVariant`

The variant union is:

```typescript
type NavItemRowVariant = 'panel' | 'sheet' | 'side' | 'label';
```

| Variant | Intended Surface | Content |
| --- | --- | --- |
| `panel` | Desktop navigation panel | Icon tile or avatar, label, description, “Built on” line, and optional counter. |
| `sheet` | Mobile navigation sheet | Smaller icon tile or avatar, label, supporting text, and optional counter. |
| `side` | Mega-menu side list | Named icon, label, and optional counter; configured avatar icons are not used in this branch. |
| `label` | Footer columns or compact text navigation | Label and optional counter only. |

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive NavItemRow Props"] --> Resolve["Resolve Navigation Label"]
    Resolve --> Variant{"Which Variant?"}
    Variant -->|"label"| LabelRow["Render Label and Counter"]
    Variant -->|"side"| SideRow["Render Named Icon, Label, and Counter"]
    Variant -->|"panel or sheet"| FullRow["Render Glyph, Label, Supporting Text, and Counter"]
    FullRow --> GlyphChoice{"Icon Data Available?"}
    GlyphChoice -->|"Configured Entity Icon"| Avatar["Render Circular Entity Icon"]
    GlyphChoice -->|"Named Icon"| Tile["Render Bordered Icon Tile"]
    GlyphChoice -->|"Neither"| NoGlyph["Render No Glyph"]
    LabelRow --> LinkRenderer["Invoke Link Renderer"]
    SideRow --> LinkRenderer
    Avatar --> LinkRenderer
    Tile --> LinkRenderer
    NoGlyph --> LinkRenderer
    LinkRenderer --> Activated{"Activated?"}
    Activated -->|"Yes"| Callback["Call onNavigate When Supplied"]
    Activated -->|"No"| Done["Remain Inactive"]
    Callback --> Done
```

## Component Behavior

### Label Resolution

`NavItemRow` does not read a raw label field directly. It calls `navLinkLabel(link)`, allowing the shared navigation model to determine the correct display label. This keeps label fallback or normalization rules outside the row component.

The resolved label is placed in a constrained flex child for the full row variants and in a flexible child for the `side` variant. This allows long labels to coexist with counters without forcing the row beyond its available width.

### Icon Selection

The internal `RowGlyph` helper applies the following precedence:

1. If `link.icon` exists, render it through `EntityIcon` inside a circular, clipped container.
2. Otherwise, if `link.iconName` exists, render a named `EntityIcon` inside a bordered background tile.
3. Otherwise, render no glyph.

The `panel` variant uses a `36px` tile and a `20px` glyph. The `sheet` variant uses a `32px` tile and an `18px` glyph. Both icon forms are marked `aria-hidden="true"`, so the accessible name is expected to come from the rendered navigation link and its label rather than from decorative icon content.

The `side` variant has its own compact icon branch. It renders `link.iconName` at size `18` but does not call `RowGlyph`; therefore, the `link.icon` entity icon path is not used for this variant. The `label` variant renders no icon.

### Supporting Text

For `panel` and `sheet` variants:

- `link.description` renders below the label using muted text styling.
- `link.builtOn` renders below the label as `Built on {link.builtOn}` using the same muted styling.
- Both lines are optional and can appear together.

A panel row with neither supporting field is treated as a single-line row and receives `items-center`, vertically centering its content. When either supporting field exists, the panel remains top-aligned so the label begins level with the icon.

### Unread Counters

The counter is created once and reused by each variant that supports badges. It is rendered only when `badge` is truthy:

```typescript
const counter = badge ? (
  <UnreadCountBadge count={badge} className="static shrink-0" />
) : null;
```

Consequently, `undefined` and `0` suppress the counter. The row does not calculate unread values; callers provide the live number.

### Link Rendering And Activation

The component delegates the final interactive element to `renderLink`. The renderer receives:

- the original `link` object;
- the generated row classes;
- the variant-specific children; and
- an `onClick` callback when `onNavigate` was supplied.

This design lets the same row work with application-specific routing, external links, or other navigation adapters without duplicating layout logic. `NavItemRow` itself does not call a router, prevent default browser behavior, or close a menu directly. The callback is intended for the owning panel or sheet to perform cleanup such as closing an overlay.

## Styling Model

The module defines a `ROW_CLASSES` map and combines its selected entry with conditional classes using `cn`.

| Variant | Structural Styling |
| --- | --- |
| `panel` | Flexible, top-aligned row with a rounded surface, padding, primary text, hover background, and transition. |
| `sheet` | At least `52px` tall, vertically centered row with primary text and compact vertical padding. |
| `side` | Compact rounded row with secondary text, hover background, hover text promotion, and `text-h6`. |
| `label` | Inline-flex label row with secondary text, hover text promotion, and `text-h6`. |

Every variant also receives `NAV_FOCUS_CLASS`. Consumer classes are appended last through `cn`, allowing the caller to add or override styling according to the class-merging rules used by the shared utility.

```mermaid
flowchart TD
    VariantClass["ROW_CLASSES[variant]"] --> Conditional["Single-Line Panel Alignment"]
    Conditional --> Focus["NAV_FOCUS_CLASS"]
    Focus --> Consumer["Consumer className"]
    Consumer --> Rendered["Rendered Navigation Row"]
```

The implementation uses ODS spacing, color, border, and text tokens rather than hard-coded theme colors. This keeps the row consistent with the shared frontend-core design system.

## Interaction And Accessibility

The row’s icons are decorative and hidden from assistive technology. The link renderer is responsible for creating the interactive semantics and accessible name. Integrators should therefore ensure that `navLinkLabel(link)` produces meaningful text and that custom renderers preserve keyboard-accessible link behavior.

The shared focus class is applied regardless of variant, so keyboard focus styling is not dependent on the default renderer. A custom renderer should forward the provided `className` and `onClick` values to the interactive element to preserve the component’s focus and close-on-navigation behavior.

## Integration Guidance

Use the default `panel` variant when a navigation panel needs the complete information hierarchy. Select `sheet` for touch-oriented mobile navigation, where the minimum row height and smaller tile improve scanning and tap targets. Use `side` when the row is part of a compact mega-menu list. Use `label` when an icon and supporting copy would add unnecessary visual weight, such as footer navigation.

A typical consumer supplies a `NavLink` from the shared navigation types and may provide a live counter or menu-closing callback. The component should not be used as a data-fetching boundary; calculate or subscribe to badge values in the parent navigation surface.

## Related Navigation Responsibilities

The Navigation Nav Item Row module is one small part of the navigation system:

- Navigation configuration supplies the `NavLink` data.
- Site navigation link rendering supplies route and anchor behavior.
- Navigation panels, mobile sheets, side lists, and footer columns choose the row variant.
- The unread badge component presents the supplied live count.
- The entity icon component presents configured icon data.

These responsibilities remain intentionally separate. Changes to routing, active-route matching, menu state, or navigation configuration should be made in their owning modules rather than embedded in `NavItemRow`.

## Maintenance Considerations

When modifying this module:

1. Preserve the variant-specific size and alignment contract, especially the mobile sheet minimum height.
2. Keep icons decorative unless the accessibility contract is deliberately changed.
3. Forward renderer inputs so custom navigation adapters retain focus and activation behavior.
4. Keep badge visibility semantics explicit; changing the truthiness check would change the handling of zero counts.
5. Update the shared `NavLink` contract and label resolution together if navigation data changes.
6. Validate all four variants because the `side` and `label` branches intentionally render different content from the full row branch.

## Summary

`NavItemRow` is the shared visual and interaction primitive for navigation entries. It converts a `NavLink` into a surface-appropriate row, chooses the correct icon representation, adds optional supporting text and unread counts, applies design-system styling, and delegates navigation semantics to a renderer. Its narrow responsibility makes it reusable across desktop, mobile, mega-menu, and footer navigation surfaces while keeping routing and menu state outside the component.
