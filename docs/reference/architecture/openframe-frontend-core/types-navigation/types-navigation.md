# Types Navigation

The Types Navigation module defines the shared data contracts for OpenFrame navigation. It separates serializable site navigation data from interactive application-sidebar behavior, allowing headers, mega menus, mobile navigation, footers, and responsive sidebars to render from consistent models.

The module is provided by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application through that package. The source of truth is [`openframe-frontend-core/src/types/navigation.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/navigation.ts).

## Module Scope

The module contains three related contract families:

1. **General navigation items** — `NavigationItem` and `SlidingSidebarConfig` support reusable interactive menus and sliding sidebars.
2. **Site navigation** — `NavLink`, `NavGroup`, `NavFeature`, `NavMenu`, and `SiteNav` describe a complete public-facing navigation system as plain data.
3. **Application sidebars** — `NavigationSidebarItem`, `NavigationSidebarConfig`, matching rules, loading state, slots, responsive presentation, and user data describe the authenticated console sidebar.

```mermaid
flowchart TD
    Source["Navigation Type Definitions"] --> General["General Navigation Items"]
    Source --> Site["Serializable Site Navigation"]
    Source --> Sidebar["Application Sidebar Contracts"]
    General --> Sliding["Sliding Sidebar"]
    Site --> Header["Site Header"]
    Site --> Mega["Mega Menus"]
    Site --> Mobile["Mobile Navigation"]
    Site --> Footer["Site Footer"]
    Sidebar --> Desktop["Desktop Sidebar"]
    Sidebar --> Drawer["Tablet or Mobile Drawer"]
    Sidebar --> Slots["Host-Owned Slots"]
```

## Architectural Role

Types Navigation is a contract module rather than a rendering module. It does not fetch navigation data, calculate permissions, persist preferences, or render React elements itself. Instead, it gives the rendering components a stable vocabulary for describing:

- Labels, paths, icons, badges, and nested entries.
- Active-route behavior and query-sensitive matching.
- Public navigation surfaces that must stay synchronized.
- Responsive sidebar modes, including collapsed rails, overlays, drawers, and resizable layouts.
- Loading placeholders that preserve the final navigation geometry.
- Host-owned content inserted into well-defined sidebar locations.

The site model is deliberately serializable. The application sidebar model is deliberately interactive and may contain React nodes, callbacks, and render functions. This distinction prevents server-generated public navigation from carrying client-only behavior while still allowing the authenticated application sidebar to be controlled by its host.

## Main Type Families

### General Navigation Items

`NavigationItem` is the smallest reusable navigation contract. It represents an item with an identifier and label, with optional navigation, presentation, state, nesting, and event behavior.

| Property | Purpose |
| --- | --- |
| `id` | Stable identity for the item. |
| `label` | Visible item name. |
| `href` | Optional destination. |
| `icon` | Optional React content used as the icon. |
| `badge` | Optional React content, number, or string. |
| `isActive` | Optional caller-provided active state. |
| `children` | Optional nested items. |
| `onClick` | Optional item action. |
| `element` | Optional fully custom navigation content. |

`SlidingSidebarConfig` packages these items with the behavior needed by a temporary sidebar. It includes the open state, close callback, optional footer, side placement, and CSS class customization. The configuration is suitable for a generic left or right sliding surface and is intentionally less opinionated than the application sidebar contract.

### Serializable Site Navigation

`SiteNav` is the complete public navigation model. It contains the primary menus, optional mobile-specific menus, footer columns, authentication links, a primary call to action, an optional closing band, legal information, and brand metadata.

#### Links And Groups

`NavLink` is the canonical declaration for a link. It is declared once and can be referenced by menu and footer structures so that a destination or label change propagates consistently across the site's navigation surfaces.

A link may contain:

- An internal path, an internal path with an anchor, or an absolute URL.
- A short description for mega menus and mobile sheets.
- An icon name or a server-configured icon object.
- A `builtOn` line for product or platform context.
- A resolver-supplied count.
- A `badgeKey` for a live counter supplied by the host at render time.
- An `external` marker set by the resolver rather than by configuration.

`NavGroup` gives a set of links an identifier and optional title. `NavMenu` groups one or more columns and may add featured customer stories, side links, social links, a menu icon, and path prefixes used for active-section detection.

A menu with only `href` is a plain link. A menu with one column is a list-style menu. Multiple columns produce a mega menu.

#### Featured Content

`NavFeature` associates a destination with `CaseStudyCardData`. This lets a menu place a featured customer story beside its link columns while leaving card presentation to the shared case-study components.

#### Site-Wide Controls

`SiteNavPrimaryCta` supports the built-in `trial`, `waitlist`, and `none` options, or a custom label and destination. `SiteNav` also models:

- `signIn` for the authentication entry point.
- `closingBand` for a final call to action near the end of a page.
- `legal` for company text, notes, and legal links.
- `brand` for name, tagline, social links, optional RSS feeds, and an optional status URL.

```mermaid
flowchart LR
    SiteNav["SiteNav"] --> Menus["NavMenu[]"]
    SiteNav --> MobileMenus["Optional Mobile Menus"]
    SiteNav --> FooterColumns["Footer NavGroup[]"]
    SiteNav --> Auth["Sign In and Primary CTA"]
    SiteNav --> Legal["Legal Information"]
    SiteNav --> Brand["Brand and Social Links"]
    Menus --> Columns["NavGroup[]"]
    Menus --> Features["NavFeature[]"]
    Columns --> Links["NavLink[]"]
    Features --> Study["Case Study Card Data"]
```

### Application Sidebar Items

`NavigationSidebarItem` is the entry contract for the authenticated application's navigation sidebar. Compared with `NavigationItem`, it is designed around sidebar-specific behavior:

- `icon` is required because every sidebar row has an icon.
- `path` provides a default route-matching rule.
- `unreadCount` supports notification-style counters.
- `badge` supports short labels such as `Beta`.
- `match` allows explicit route and query matching.
- `children` supports one-level groups in the grouped variant.
- `section` divides entries into `primary` and `secondary` areas.
- `onClick` supports host actions that are not simple links.

The flat sidebar ignores `children`. The grouped sidebar uses child entries as one-level expandable groups. The sectioned sidebar treats entries with children as independently foldable sections.

## Sidebar Configuration

`NavigationSidebarConfig` is the central contract for desktop sidebars, tablet overlays, mobile burger menus, and host integrations. Its options fall into several groups.

### Navigation And Active State

- `items` supplies the sidebar tree.
- `currentPath` supplies the pathname and query string used for declarative active-state resolution.
- `onNavigate` receives a selected path.
- `onToggleMinimized` supports host coordination with minimized state.
- `minimized` can provide the sidebar's minimized state when the host controls that concern.
- `variant` selects `flat`, `grouped`, or `sectioned` rendering.
- `groupMode` selects one open group or multiple independently open groups.
- `groupsStorageKey` persists the open-group set for multi-group mode.

The active state precedence is explicit: an item's `isActive` value wins when supplied. Otherwise, the sidebar uses `match`, or the item's `path`, against `currentPath`.

### Loading And Stable Layout

`loading` replaces real entries with placeholder rows. `loadingRows` controls the number of primary and secondary rows, or supplies per-section counts for the sectioned variant.

The placeholder design preserves the geometry of the loaded navigation, including minimized and expanded states. This avoids layout shifts while permissions, feature flags, tenant settings, or server-provided navigation entries resolve. A section placeholder also uses the loaded section identifier, allowing persisted folded state to apply consistently during the handoff.

### Host-Owned Slots

`topSlot`, `sectionSlot`, and `footerSlot` allow the host to add content without misrepresenting it as a navigation entry.

`NavigationSidebarSlot` accepts either a React node or a render function receiving `NavigationSidebarSlotState`:

- `minimized` reports the sidebar's resolved presentation state.
- `inDrawer` identifies the mobile burger-menu copy.
- `toggle` is available when the host owns the collapse control through `toggle: 'none'`.

The sidebar owns these values because they may depend on persisted preferences, breakpoints, and transient overlays. A host should consume the slot state rather than infer it from viewport values.

`sectionDivider` controls the visual separation before `sectionSlot`. `sectionFill` lets the slot take the body's spare height. `footerInset` controls whether the footer slot receives the default inset.

### Responsive Modes

The configuration supports several presentation modes:

- `collapsed` and `onCollapsedChange` control the desktop preference in controlled mode.
- `revealSignal` opens or expands the sidebar when its numeric value changes.
- `dismissSignal` closes an overlay when its numeric value changes.
- `overlay` enables a tablet-style overlay or a drawer-style overlay.
- `drawerWidth` sets the width of a drawer overlay.
- `desktopFromMd` uses the desktop form from the medium breakpoint rather than switching to the tablet form.
- `expandedWidth` sets the expanded width for grouped and sectioned sidebars.
- `side` places the sidebar on the left or right.
- `surface` selects the card or panel visual ground.
- `header` controls the logo row.
- `toggle` selects a row toggle, icon toggle, or no built-in toggle.

The fixed minimized rail is 56 pixels wide. The grouped and sectioned variants use an expanded width, defaulting to 224 pixels when no width is supplied. Width values at or below 140 pixels are raised to 141 pixels so the expanded row layout remains usable.

```mermaid
flowchart TD
    Config["NavigationSidebarConfig"] --> Breakpoint{"Responsive Context"}
    Breakpoint -->|"Desktop"| Desktop["In-Flow Sidebar"]
    Breakpoint -->|"Tablet"| Overlay["Overlay with Scrim"]
    Breakpoint -->|"Mobile"| Burger["Mobile Burger Menu"]
    Config --> Preference["Collapsed or Expanded Preference"]
    Config --> Width["Fixed or Resizable Width"]
    Config --> Slots["Top, Section, and Footer Slots"]
    Desktop --> Rail["56px Minimized Rail"]
    Desktop --> Expanded["Expanded Navigation"]
    Overlay --> Escape["Escape, Outside Click, or Selection Closes"]
    Burger --> Full["Full-Width Drawer Content"]
```

### Resizing And Persistence

`NavigationSidebarResizeConfig` enables desktop resizing of the expanded sidebar. It defines:

- `minWidth` and `maxWidth` bounds.
- An optional `minContentWidth` that protects the content beside the sidebar.
- An optional `storageKey` for the user's chosen width.

The chosen size is persisted under a derived `:chosen` storage entry only after a drag or keyboard interaction. Defaults and clamped values are not written automatically. A double click removes the stored choice and returns to the default width.

The right-side configuration keeps its width in a separate custom property so left and right sidebars do not share a pre-paint width seed.

## Route Matching

`NavigationSidebarMatchRule` provides segment-aware, declarative matching:

- `path` matches the path itself and descendant segments.
- `exact` restricts a match to the path itself.
- `query` requires named query values, supports absent values with `null`, and supports alternatives with a read-only array.

`NavigationSidebarMatch` accepts one rule, a URL-like string, multiple rules, or a function. A URL-like string such as `/monitoring?tab=policies` represents a path-prefix rule plus a query constraint.

When several declarative entries match, the more specific rule wins: more path segments take precedence, followed by more query constraints. A host function outranks declarative rules and decides the result directly.

`NavigationSidebarLocation` is the input provided to a function matcher. Its pathname has no trailing slash except for the root path, and its query values are exposed through `URLSearchParams`.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Sidebar as Sidebar
    participant Match as Match Resolver
    participant User as User
    Host->>Sidebar: Provide items and currentPath
    User->>Sidebar: Navigate or change query
    Sidebar->>Match: Parse pathname and search parameters
    Match->>Match: Evaluate isActive, match, or path
    Match->>Match: Rank matching rules by specificity
    Match-->>Sidebar: Active entry and active group
    Sidebar-->>User: Render active state and expanded section
```

## Sidebar Variants

### Flat Variant

The flat variant is the default. Each entry is a 56-pixel row, and child entries are ignored. It is appropriate when the navigation is a simple list and the host does not need expandable groups.

### Grouped Variant

The grouped variant uses one-level `children` groups. A group has a parent row and, while open, a bordered card containing the parent and its children. Rows are 44 pixels high, and the active state is represented by a label-only active pill.

With `groupMode: 'single'`, only one group is open at a time, normally the group containing the active entry. With `groupMode: 'multi'`, groups open independently and the set can be persisted with `groupsStorageKey`.

### Sectioned Variant

The sectioned variant treats each parent with children as a section. A section includes a 32-pixel category row with a fold chevron and 40-pixel child rows. Sections are open by default, can be folded independently, and automatically unfold when they contain the active entry.

`loadingRows.sections` mirrors this structure so loading geometry follows the eventual section layout.

## Rendering And Data Flow

The public site navigation follows a single-model flow. A resolver constructs `SiteNav` as plain data, and rendering components consume the same link declarations for each surface. This avoids separate header, mobile, and footer configurations drifting apart.

The application sidebar follows a host-controlled flow. The host supplies entries, route state, loading state, and optional slots. The sidebar resolves presentation state, active entries, group state, and responsive behavior, then renders the appropriate desktop or mobile surface.

```mermaid
flowchart LR
    Resolver["Server or Host Resolver"] --> Model["SiteNav Plain Data"]
    Model --> SiteHeader["Site Header"]
    Model --> MobileSheet["Mobile Navigation Sheet"]
    Model --> SiteFooter["Site Footer"]
    Host["Application Host"] --> SidebarConfig["Navigation Sidebar Config"]
    SidebarConfig --> State["Active, Loading, Group, and Width State"]
    State --> DesktopSurface["Desktop Sidebar"]
    State --> MobileSurface["Mobile Burger Menu"]
```

## Integration Guidance

### Choosing A Contract

Use `SiteNav` when navigation must be serializable, shared across public surfaces, or produced by a server-side resolver. Use `NavigationSidebarConfig` when navigation is part of the authenticated application shell and needs callbacks, React content, responsive behavior, loading placeholders, or persisted user preferences. Use `NavigationItem` for smaller generic menus or a standalone sliding sidebar.

### Active State

Prefer declarative matching through `path` or `match` when the sidebar can determine active state from `currentPath`. Use `isActive` when the host already owns the answer or when active state depends on information outside the URL. Avoid supplying conflicting `isActive` and `match` values unless the override is intentional.

For query-sensitive pages, use a match rule with `query` rather than encoding route assumptions in a component. Use `exact` when a parent route must not own its descendants.

### Loading State

Set `loading` when navigation entries depend on asynchronous permissions, feature flags, tenant configuration, or server data. Supply realistic row counts through `loadingRows` so the placeholder and loaded navigation have matching heights. For sectioned navigation, provide section identifiers and row counts when persisted folding matters.

### Slots And Ownership

Keep actions that do not navigate out of `items`. Put them in `topSlot` or `footerSlot` instead. Use render-function slots when content must adapt to minimized, drawer, or toggle state. Use `sectionSlot` for content that belongs below the navigation tree and should participate in the sidebar body's scrolling and height model.

### Width And Collapse

Use uncontrolled collapse when the sidebar should manage its own persisted preference. Use `collapsed` with `onCollapsedChange` when a shell-level command, such as a global reveal control, must own the desktop state. When seeding the width before first paint, use the same width and storage conventions as the sidebar configuration.

## Dependency And Ownership Boundaries

Types Navigation depends conceptually on the shared case-study data contract for `NavFeature`, React types for interactive sidebar contracts, and the shared navigation renderers that consume these definitions. The type file itself does not own:

- Route parsing implementation.
- Icon loading or icon rendering.
- Persistence implementation for width or group choices.
- Permission and feature-flag resolution.
- Header, footer, menu, or sidebar markup.
- Case-study card presentation.

Those responsibilities remain with the host application and the shared rendering components. Types Navigation provides the shape that lets those components interoperate without duplicating navigation semantics.

## Operational Invariants

The following invariants are important when changing or extending the contracts:

1. **Public navigation remains plain data.** `SiteNav` must not gain callbacks or React nodes because resolvers and clients depend on its serializable boundary.
2. **A link has one canonical declaration.** Reuse the same `NavLink` identity across public surfaces instead of creating divergent copies.
3. **Active matching is deterministic.** Explicit active state overrides matching, and more specific declarative rules outrank broader rules.
4. **Sidebar placeholders preserve geometry.** Loading rows should use the same structural shape and section identifiers as the loaded sidebar.
5. **Slots are not navigation entries.** Host actions belong in slots so accessibility semantics and navigation landmarks remain accurate.
6. **Responsive state belongs to the sidebar.** Hosts should use `NavigationSidebarSlotState` instead of deriving minimized or drawer state independently.
7. **Width preferences remain bounded.** Resizing must respect minimum width, maximum width, and available content room.
8. **Nested sidebar groups are one level deep.** The grouped and sectioned contracts describe one parent-to-children relationship, not an arbitrary recursive tree.

## Core Components Reference

The module exports the following definitions from `types/navigation.ts`:

- `NavigationItem`
- `NavLink`
- `NavGroup`
- `NavFeature`
- `NavMenu`
- `SiteNav`
- `SlidingSidebarConfig`
- `NavigationSidebarResizeConfig`
- `NavigationSidebarConfig`
- `NavigationSidebarSlotState`
- `NavigationSidebarSlot`
- `NavigationSidebarLocation`
- `NavigationSidebarMatchRule`
- `NavigationSidebarMatch`
- `NavigationSidebarLoadingSection`
- `NavigationSidebarItem`
- `UnifiedSidebarUser`

The definitions are exported as TypeScript interfaces and type aliases. Consumers should import them from the shared `@flamingo-stack/openframe-frontend-core` package rather than copying the contracts into application modules.
