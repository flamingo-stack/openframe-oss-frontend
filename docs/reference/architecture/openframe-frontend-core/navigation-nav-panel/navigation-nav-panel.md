# Navigation Nav Panel

The Navigation Nav Panel module renders the disclosure panel opened by a site or application header navigation item. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by this frontend through the library source file [nav-panel.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/nav-panel.tsx).

The panel supports two presentation modes: a compact dropdown for a simple menu and a full-width mega menu for menus with multiple groups, featured content, or side links. It keeps navigation links in the document even while closed, delays loading featured case-study cards until the browser is idle or a menu is opened, and exposes link rendering and navigation callbacks to its owner.

## Module Scope

The module contains three core exports:

| Export | Kind | Responsibility |
| --- | --- | --- |
| `NavPanel` | React component | Renders the closed or open navigation panel and its contents. |
| `NavPanelProps` | TypeScript interface | Defines menu data, panel state, rendering hooks, badges, motion, and handoff behavior. |
| `isMegaMenu` | Function | Classifies a menu as a mega menu when it has more than one column, features, or side links. |

The component is implemented in the shared OpenFrame frontend library rather than in an application page. The frontend consumes that library at the pinned preview package version recorded for this repository.

## Architectural Position

`NavPanel` is a presentation boundary between navigation configuration and the header that owns open-menu state. The owner decides which menu is open and can close it through `onNavigate`; `NavPanel` decides how the menu data is laid out.

```mermaid
flowchart LR
    Config["Navigation Configuration"] --> Menu["NavMenu"]
    Menu --> Classifier["isMegaMenu"]
    Menu --> Panel["NavPanel"]
    Header["Header Menu Owner"] -->|"open, motion, handoff"| Panel
    Panel --> Rows["NavItemRow"]
    Rows --> Renderer["SiteNavLinkRenderer"]
    Panel --> Cards["Lazy Feature Cards"]
    Panel --> Social["Optional Social Content"]
    Renderer --> Routes["Internal Routes or External URLs"]
```

### Runtime Dependencies

The panel assembles behavior from several library modules:

- `NavMenu`, `NavGroup`, and `NavLink` provide the menu model.
- `NavItemRow` turns each `NavLink` into a consistent row, including labels, icons, descriptions, “Built on” text, and live counters.
- `defaultRenderSiteNavLink` supplies ordinary internal links and external links that open in a new tab with `noopener noreferrer`.
- `afterPageLoad` schedules the deferred feature-card import after the page load event or during an idle period.
- `CaseStudyCard` is dynamically imported only when the feature-card surface is needed.
- `cn` combines the fixed layout classes with caller-provided classes.

The source component is therefore primarily a layout and lifecycle coordinator. It does not fetch menu configuration, calculate active routes, or own application-level open state.

## Menu Classification

The `isMegaMenu` function applies a deliberately small rule:

```typescript
export function isMegaMenu(menu: Pick<NavMenu, 'columns' | 'features' | 'sideLinks'>): boolean {
  return (menu.columns?.length ?? 0) > 1 || !!menu.features?.length || !!menu.sideLinks?.length;
}
```

A menu is a mega menu when any of the following is true:

1. It has more than one link column.
2. It has one or more featured cards.
3. It has one or more side links.

Otherwise, the panel uses the compact dropdown shape. A menu with one column remains a dropdown even when the column contains many links.

```mermaid
flowchart TD
    MenuData["NavMenu Data"] --> Columns["More Than One Column?"]
    Columns -->|"Yes"| Mega["Full-Width Mega Menu"]
    Columns -->|"No"| Features["Has Features or Side Links?"]
    Features -->|"Yes"| Mega
    Features -->|"No"| Dropdown["Compact Dropdown"]
```

## Component Structure

### Compact Dropdown

The compact form is positioned immediately below its trigger. It renders each configured column in sequence, with optional group headings and rows of links. A group is not expanded into two columns in this mode, regardless of its link count.

The dropdown uses a minimum width of `260px`, rounded borders, a card background, padding, and a shadow. Social content, when enabled by both the menu and the `social` prop, appears below a dividing border.

### Full-Width Mega Menu

The mega-menu form spans the header bar from left to right. Its content surface has a fixed nominal height of `400px`, constrained by the viewport height, and scrolls vertically when necessary. The fixed height prevents switching between menus or loading a feature-card cover from resizing the panel under the pointer.

Its content area can contain:

- Wide link columns.
- A responsive row of featured case-study cards.
- A fixed-width side-link rail with an optional title.
- An optional social-content row at the bottom.

Wide groups with more than four links use two internal columns. The group receives a larger flex share when it is split, while shorter groups use a single flexible column.

```mermaid
flowchart TD
    MegaSurface["Mega Menu Surface"] --> LinkColumns["Wide Link Columns"]
    MegaSurface --> FeatureRegion["Featured Card Region"]
    MegaSurface --> SideRail["Side Link Rail"]
    MegaSurface --> SocialRow["Social Row"]
    LinkColumns --> GroupTitle["Optional Group Heading"]
    LinkColumns --> LinkRows["NavItemRow Links"]
    FeatureRegion --> CardLoader["Deferred CaseStudyCard Loader"]
```

## Rendering Flow

The following sequence describes what happens when the owner renders a panel:

```mermaid
sequenceDiagram
    participant Owner as Header Menu Owner
    participant Panel as NavPanel
    participant Classifier as isMegaMenu
    participant Row as NavItemRow
    participant Renderer as SiteNavLinkRenderer
    participant Loader as Feature Card Loader
    Owner->>Panel: Render menu and open state
    Panel->>Classifier: Classify columns, features, and side links
    Classifier-->>Panel: Dropdown or mega-menu shape
    Panel->>Row: Render each configured link
    Row->>Renderer: Render internal or external anchor
    Panel->>Loader: Subscribe when feature cards are present
    Loader-->>Panel: Provide CaseStudyCard after idle load or first open
    Owner->>Panel: Activate a link
    Panel-->>Owner: Invoke onNavigate
```

## Feature Card Loading

Featured cards are intentionally code-split. The panel is present on every page but is commonly closed on the initial render; eagerly importing the card and its video-preview code would add unnecessary work to the first-load script.

The loading lifecycle is:

1. `FeatureCards` subscribes to the module-level feature-card store.
2. The subscription schedules `loadFeatureCard` with `afterPageLoad`.
3. After the page is loaded, the loader uses `requestIdleCallback` when available, with a two-second timeout. It falls back to a zero-delay timer when idle callbacks are unavailable.
4. If the menu opens before the deferred task runs, the `open` effect requests the import immediately.
5. Once the dynamic import resolves, the shared `featureCard` reference is populated and listeners re-render.
6. A failed import is forgotten, allowing the next open to retry.

`useSyncExternalStore` supplies the loaded component to React. The server snapshot returns `null`, so the server and first client draw omit cards until the component is available. This avoids rendering an unavailable client-only card during hydration.

```mermaid
stateDiagram-v2
    [*] --> Unloaded
    Unloaded --> Scheduled: Subscribe after page load
    Unloaded --> Loading: Menu opens
    Scheduled --> Loading: Browser idle or timeout
    Loading --> Loaded: Dynamic import succeeds
    Loading --> Unloaded: Dynamic import fails
    Loaded --> Loaded: Reuse cached component
    Loaded --> [*]: Render feature cards
```

## Props And Extension Points

### `menu`

The required `NavMenu` supplies the menu identity, label, columns, features, side links, side title, and social-display preference. The panel reads `columns`, `features`, `sideLinks`, `sideTitle`, and `showSocial`; other menu interpretation remains the responsibility of surrounding navigation code.

### `open`

Controls visibility and interactivity. An open panel uses `visible` and full opacity. A closed panel uses `invisible`, zero opacity, and disabled pointer events. The panel also sets `inert` while closed, removing it from the tab order and accessibility tree rather than relying only on `aria-hidden`.

### `renderLink`

Overrides the default link renderer. The renderer receives the link identity and external flag, row classes, row children, an optional click handler, and supported accessibility attributes. This allows an application to integrate a router, analytics layer, or host-specific anchor component without changing panel layout.

### `badges`

Maps `NavLink.badgeKey` values to numeric counters. A row receives the matching count when its link declares a badge key. Missing keys produce no counter.

### `social`

Provides already-rendered social content. It is shown only when `menu.showSocial` is truthy and `social` is supplied.

### `onNavigate`

Runs when a rendered link is activated. The usual consumer behavior is to close the owning menu. The callback is passed into every `NavItemRow`, including side links and feature cards.

### `motion`

Describes how an open mega menu entered the surface:

| Value | Meaning |
| --- | --- |
| `open` | The panel fades in from a closed state. |
| `from-start` | Content slides in from the preceding mega menu. |
| `from-end` | Content slides in from the following mega menu. |

The default is `open`. Motion metadata is placed on the mega-menu content as `data-motion` while open.

### `handoff`

Indicates that another mega menu is taking over the same surface. During this handoff, the closed panel disables its opacity transition so the page does not show through while menus switch.

### Standard HTML Props And Ref

`NavPanelProps` extends `HTMLAttributes<HTMLDivElement>` except for `children`, so callers can provide standard panel attributes. `NavPanel` is a forwarded ref to the outer `HTMLDivElement`. The component sets `NavPanel.displayName` to `NavPanel` for debugging and developer tooling.

## Link And Accessibility Behavior

The panel deliberately renders plain `div` containers and links rather than an ARIA `menu` widget. Navigation disclosures are ordinary page links, so keyboard Tab navigation follows the links in document order.

Important behavior includes:

- The panel remains in the DOM while closed, making its links available to crawlers and avoiding mount and unmount churn.
- `inert` makes a closed panel non-interactive and removes it from keyboard navigation and the accessibility tree.
- External links use a new tab and `noopener noreferrer` through the default renderer.
- `NavItemRow` supplies the visible label, optional description, optional “Built on” line, icon treatment, and counter presentation.
- The panel itself does not calculate active-link state; active matching belongs to the surrounding navigation system.

## Data And Event Flow

```mermaid
flowchart LR
    NavConfig["NavMenu Configuration"] --> Groups["NavGroup and NavLink Data"]
    Groups --> Layout["Dropdown or Mega Layout"]
    Layout --> RowRender["NavItemRow Rendering"]
    BadgeData["Live Badge Record"] --> RowRender
    CustomRenderer["Optional Link Renderer"] --> RowRender
    RowRender --> Navigation["Route or External Navigation"]
    Navigation --> Close["onNavigate Callback"]
    Close --> OwnerState["Header Open State"]
```

The only live data supplied directly to rows by this component is the optional `badges` map. Feature-card data is already part of `menu.features`; the deferred import supplies the component implementation, not the feature records themselves.

## Layout And Motion Details

The outer panel is absolutely positioned at the top edge of the header surface and uses a high stacking order. The compact and mega variants differ as follows:

| Concern | Compact Dropdown | Full-Width Mega Menu |
| --- | --- | --- |
| Horizontal placement | Starts at the trigger-side left edge | Spans the available header width |
| Surface | Rounded card with border and padding | Bottom border, card background, shadow |
| Height | Content-driven | Fixed `400px` nominal height with viewport cap |
| Overflow | Normal content flow | Vertical scrolling within the content area |
| Link columns | One vertical group sequence | Flexible groups, with optional two-column groups |
| Featured content | Not rendered as a separate region | Responsive card grid |
| Side links | Not rendered as a separate rail | Fixed `260px` rail with a left divider |

The panel transitions opacity for ordinary open and close operations. Mega-menu handoffs use no transition when content changes in place, preserving a stable surface during adjacent-menu switching.

## Integration Guidance

When integrating `NavPanel` into a header:

1. Build a `NavMenu` with stable IDs for menus, groups, and links.
2. Pass the header’s current open state to `open`.
3. Pass `onNavigate` if activation should close the menu.
4. Provide `badges` only when live counters are available.
5. Provide `social` together with `showSocial` when the menu should expose social links.
6. Use `motion` and `handoff` consistently with the header’s adjacent-menu switching logic.
7. Supply `renderLink` only when the host needs behavior beyond the default internal and external link handling.
8. Keep feature records lightweight because the card implementation is deferred, but the menu data is still present in the rendered panel.

A minimal integration shape is:

```tsx
<NavPanel
  menu={menu}
  open={open}
  badges={badges}
  onNavigate={closeMenu}
  motion={motion}
  handoff={handoff}
/>
```

## Operational Considerations

### Performance

The dynamic feature-card import is the primary performance optimization. The panel avoids placing card and video-preview code in every page’s first-load path while preserving a fast first interaction for users who open the menu.

### Hydration And Server Rendering

The feature-card store has a null server snapshot. Consequently, server-rendered markup and the initial client snapshot agree before the deferred component arrives. Consumers should avoid assuming that feature cards exist synchronously on the first render.

### Failure Recovery

A failed feature-card import does not permanently poison the module-level loader. The rejected load is cleared, and a later subscription or open operation can retry. The navigation links themselves remain usable even if the featured-card implementation cannot load.

### Viewport Constraints

Mega menus cap their height based on the top-navigation height and the small viewport unit. Their content scrolls independently so a large menu does not exceed the available viewport.

## Testing Focus

Tests and manual verification should cover:

- A one-column menu rendering as a compact dropdown.
- Multi-column, feature-bearing, and side-link menus each rendering as mega menus.
- A group with five or more links switching to a two-column internal grid only in mega mode.
- Closed panels being inert, invisible, and non-interactive.
- `onNavigate` reaching ordinary links, side links, and featured cards.
- Badge values appearing only when a matching `badgeKey` is present.
- Social content requiring both `showSocial` and a supplied `social` node.
- Internal links using normal navigation and external links using a new tab with safe opener behavior.
- Feature cards appearing after deferred loading and retrying after a rejected import.
- Mega-menu handoffs avoiding an opacity transition while the content changes.
- The forwarded ref and caller-provided HTML attributes being attached to the outer panel.

## Source Reference

The implementation documented here is maintained in the OpenFrame frontend core library:

- [Navigation Nav Panel source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/nav-panel.tsx)
