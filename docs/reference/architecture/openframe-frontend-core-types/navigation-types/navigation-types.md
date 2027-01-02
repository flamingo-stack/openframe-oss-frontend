# Navigation Types

The Navigation Types module defines the shared contracts for site-wide navigation and application sidebars. It is supplied by the OpenFrame Frontend Core library and consumed by this repository's web applications at runtime through the pinned `@flamingo-stack/openframe-frontend-core` dependency.

The module has two complementary models:

- **Serializable site navigation** describes headers, mega menus, mobile menus, footer columns, legal links, calls to action, and brand metadata.
- **Interactive sidebar navigation** describes application sidebar rows, active-page matching, responsive behavior, loading placeholders, slots, collapse state, overlays, resizing, and grouped or sectioned layouts.

The source of truth is [`navigation.ts` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/types/navigation.ts).

## Module Role

Navigation Types is a contract-only module. It does not render links, persist state, resolve routes, or perform navigation itself. Instead, it gives host applications and shared components a common vocabulary for describing navigation and for passing the state required by those components.

```mermaid
flowchart TD
    Config["Server or host configuration"] --> SiteModel["SiteNav model"]
    SiteModel --> Header["Site header renderer"]
    SiteModel --> Mobile["Mobile navigation renderer"]
    SiteModel --> Footer["Site footer renderer"]
    HostState["Host route and UI state"] --> SidebarConfig["NavigationSidebarConfig"]
    SidebarConfig --> Sidebar["Sidebar renderer"]
    SidebarConfig --> Burger["Mobile burger renderer"]
    Sidebar --> AppContent["Application content"]
```

## Design Principles

### One Serializable Site Model

`SiteNav` is deliberately plain data. Its navigation links do not contain callbacks or React elements, which allows a server-side resolver or configuration service to build the model once and pass it to render-only components. A `NavLink` can then be reused in the header, mobile sheet, mega menu, footer, legal area, and closing call-to-action without duplicating route metadata.

### Declarative Sidebar Behavior

The sidebar contracts separate navigation data from component behavior. Items provide labels, icons, paths, badges, and optional matching rules. `NavigationSidebarConfig` supplies the responsive and interactive policy: collapse mode, overlay behavior, slots, loading state, grouping, resizing, and event callbacks.

### Host-Owned Decisions With Component-Owned Context

The host can provide explicit state such as `isActive`, `collapsed`, or `currentPath`, but the sidebar owns layout-derived state such as whether it is minimized or rendered in the mobile drawer. Render-function slots receive that state through `NavigationSidebarSlotState` so host content can adapt without reimplementing breakpoint and persistence logic.

## Type Families

```mermaid
flowchart LR
    SiteNav["SiteNav"] --> NavMenu["NavMenu"]
    NavMenu --> NavGroup["NavGroup"]
    NavGroup --> NavLink["NavLink"]
    NavMenu --> NavFeature["NavFeature"]
    SiteNav --> SiteCta["SiteNavPrimaryCta"]
    SidebarConfig["NavigationSidebarConfig"] --> SidebarItem["NavigationSidebarItem"]
    SidebarConfig --> Resize["NavigationSidebarResizeConfig"]
    SidebarConfig --> Slot["NavigationSidebarSlot"]
    SidebarItem --> Match["NavigationSidebarMatch"]
    Match --> Rule["NavigationSidebarMatchRule"]
    Slot --> SlotState["NavigationSidebarSlotState"]
    Sliding["SlidingSidebarConfig"] --> NavigationItem["NavigationItem"]
    NavigationItem --> NavigationItem
```

## Site Navigation Contracts

### `NavLink`

`NavLink` is the reusable link record for the site's public navigation surfaces.

| Property | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable identity for reuse and rendering. |
| `label` | `string` | Text shown in menus and the footer. |
| `href` | `string` | Internal path, path with an anchor, or absolute URL. |
| `description` | `string` | Optional supporting line in mega menus and mobile navigation. |
| `iconName` | `string` | Named `EntityIcon` glyph. |
| `icon` | Object | Optional server-configured icon with `name`, `url`, and arbitrary `props`. |
| `builtOn` | `string` | Product or ecosystem text rendered as “Built on ...”. |
| `count` | `number` | Resolver-provided count for labels such as customer-story totals. |
| `badgeKey` | `string` | Key for a live counter supplied by the host. |
| `external` | `boolean` | Resolver-owned indication that the link leaves the site. |

The `external` field is not intended to be inferred by individual renderers. The module documentation explicitly assigns it to the resolver, keeping link classification consistent across surfaces.

### `NavGroup`

A `NavGroup` provides an optional `title` and an ordered `links` array. Groups form the columns inside a mega menu and the columns in the footer.

### `NavFeature`

A `NavFeature` places a featured customer story beside menu columns. It contains an `href` and `study` data shaped as `CaseStudyCardData`, allowing the shared case-study card presentation to render the feature consistently with the rest of the application.

### `NavMenu`

A `NavMenu` represents one top-level navigation entry. A menu with only `href` behaves as a plain link. When it has `columns`, it can render a list or a mega menu. Its other fields support:

- `match`: path prefixes used to mark the current section.
- `features`: featured cards displayed beside menu columns.
- `sideLinks` and `sideTitle`: an auxiliary list beside the main columns.
- `showSocial`: social links below the menu content.
- `iconName`: an optional named icon.

### `SiteNavPrimaryCta`

`SiteNavPrimaryCta` describes the site's primary call to action as one of three built-in choices, `'trial'`, `'waitlist'`, or `'none'`, or as a custom `{ label, href }` object. This lets a host select a standard behavior while still supporting a custom destination.

### `SiteNav`

`SiteNav` is the aggregate model for the public site shell.

| Property | Type | Purpose |
| --- | --- | --- |
| `menus` | `NavMenu[]` | Header and primary navigation menus. |
| `mobileMenus` | `NavMenu[]` | Optional mobile-specific menu arrangement. |
| `footerColumns` | `NavGroup[]` | Footer link columns. |
| `signIn` | `NavLink` | Optional sign-in destination. |
| `primaryCta` | `SiteNavPrimaryCta` | Primary conversion action. |
| `closingBand` | Object | Optional closing heading, subheading, secondary link, and signed-out visibility rule. |
| `legal` | Object | Company name, legal notes, and legal links. |
| `brand` | Object | Name, tagline, social links, optional feeds, and optional status URL. |

`mobileMenus` is an override rather than a second mandatory model. When omitted, mobile navigation can use `menus`; when supplied, it supports cases where desktop columns need to become separate mobile groups.

```mermaid
flowchart TD
    Site["SiteNav"] --> Menus["Header menus"]
    Site --> MobileMenus["Optional mobile menus"]
    Site --> Footer["Footer columns"]
    Site --> Legal["Legal metadata"]
    Site --> Brand["Brand metadata"]
    Menus --> Columns["NavGroup columns"]
    Columns --> Links["NavLink records"]
    Menus --> Features["NavFeature cards"]
    Brand --> Social["Social and feed links"]
```

## Generic Navigation Contracts

### `NavigationItem`

`NavigationItem` is the flexible, component-oriented navigation row model. It supports a React icon, a badge, nested children, an `onClick` callback, and a completely custom `element`. It is used by `SlidingSidebarConfig`, whose behavior is also component-oriented rather than serializable.

The `isActive` flag is direct state. In contrast to the more declarative sidebar model, `NavigationItem` does not define a matching rule or location parser.

### `SlidingSidebarConfig`

`SlidingSidebarConfig` configures a sliding sidebar around `NavigationItem[]`:

- `items` supplies the rows.
- `isOpen` controls visibility.
- `onClose` closes the sidebar.
- `footer` adds React content below the rows.
- `position` chooses `'left'` or `'right'`.
- `className` allows host styling.

This contract is appropriate for a simple open-or-closed sidebar. The richer `NavigationSidebarConfig` is intended for the responsive application sidebar with collapse, overlays, active matching, loading, and slots.

## Application Sidebar Contracts

### `NavigationSidebarItem`

`NavigationSidebarItem` is the row model for the application sidebar. It requires an `id`, `label`, and React `icon`, and optionally supports:

- `path`: the default route used for navigation and active-state matching.
- `unreadCount`: a numeric unread indicator.
- `badge`: a short label such as `Beta`.
- `isActive`: an explicit host decision that overrides matching.
- `match`: a declarative or functional active-page rule.
- `onClick`: a host callback.
- `children`: one-level nested entries for the grouped variant.
- `section`: placement in the `primary` or `secondary` region.

The flat variant ignores `children`. The grouped variant uses children to create one-level expandable groups, while the sectioned variant treats entries with children as sections.

### Active-Page Matching

`NavigationSidebarMatch` accepts a URL-like string, a `NavigationSidebarMatchRule`, an array of either, or a function. The rule form makes route matching explicit:

- `path` is a segment-aware prefix. `/scripts` matches `/scripts` and `/scripts/details`, but not `/scriptsx`.
- `exact` restricts the match to the pathname itself.
- `query` requires specified query values. A string must equal the current value, `null` requires absence, and an array accepts any listed value.

A function receives `NavigationSidebarLocation`, which contains a normalized pathname and `URLSearchParams`. When several declarative rules or entries match, the most specific rule wins by path depth and then query constraints. An explicit `isActive` value takes precedence over matching.

```mermaid
flowchart TD
    Path["NavigationSidebarConfig.currentPath"] --> Location["NavigationSidebarLocation"]
    Location --> Explicit["NavigationSidebarItem.isActive"]
    Location --> OwnPath["NavigationSidebarItem.path"]
    Location --> MatchRule["NavigationSidebarMatchRule"]
    Location --> MatchFn["NavigationSidebarMatch function"]
    Explicit --> Active["Resolved active entry"]
    OwnPath --> Specificity["Specificity resolution"]
    MatchRule --> Specificity
    MatchFn --> Active
    Specificity --> Active
```

### `NavigationSidebarConfig`

`NavigationSidebarConfig` is the main contract for the responsive application sidebar. Its options fall into several operational groups.

#### Navigation And Active State

- `items` supplies `NavigationSidebarItem[]`.
- `currentPath` supplies pathname and query text for active matching.
- `onNavigate` receives a selected path.
- `onToggleMinimized` supports a host-controlled minimize action.
- `minimized` provides the initial or host-controlled minimized state.
- `variant` selects `'flat'`, `'grouped'`, or `'sectioned'`.
- `groupMode` and `groupsStorageKey` control single or multi-open grouped sections.

#### Loading And Host Slots

- `loading` replaces actual rows with geometry-preserving placeholders.
- `loadingRows` controls primary, secondary, and section placeholder counts.
- `topSlot` renders host content above primary navigation and receives `{ minimized }`.
- `sectionSlot` renders content below the navigation tree, such as chat history.
- `sectionDivider` controls the separator above the section slot.
- `sectionFill` lets the section occupy spare sidebar height.
- `footerSlot` renders host content above the collapse control.
- `footerInset` controls the footer slot's default padding.

Slots are intentionally kept outside `items`. A host action such as an update notification is not misrepresented as a navigation row, and the same slot can be rendered in the desktop sidebar and mobile burger menu.

#### Responsive And Overlay Behavior

- `collapsed` and `onCollapsedChange` provide controlled desktop collapse.
- `revealSignal` opens or expands the sidebar when its numeric value changes.
- `dismissSignal` closes an overlay when its numeric value changes.
- `overlay` enables tablet-style overlay behavior or the `'drawer'` form.
- `drawerWidth` sets the open drawer width.
- `desktopFromMd` uses the desktop form from the medium breakpoint upward.
- `onOverlayOpenChange` reports overlay transitions.
- `side` chooses the left or right edge.

The sidebar distinguishes persistent desktop collapse from transient tablet or overlay visibility. A reveal or dismiss signal changes the transient overlay without changing the desktop preference.

#### Width And Surface

- `expandedWidth` sets the expanded width for grouped and sectioned sidebars.
- `resizable` enables drag and keyboard resizing through `NavigationSidebarResizeConfig`.
- `surface` chooses the `'card'` or `'panel'` visual ground.
- `header` controls the logo row.
- `toggle` selects a row toggle, icon toggle, or no built-in toggle.

A resizable sidebar uses `minWidth`, `maxWidth`, and optional `minContentWidth`. An optional `storageKey` persists the chosen width under the component's documented local-storage convention. The contract also specifies that a width below the expanded-layout threshold is raised so the expanded rows remain readable.

#### Loading Geometry

`NavigationSidebarLoadingSection` identifies a section by the loaded section's `id` and supplies its placeholder row count. This lets stored section folds apply consistently during loading. Without section descriptors, the placeholder can fall back to primary rows in one section.

## Sidebar Slots And Layout State

### `NavigationSidebarSlotState`

A slot render function receives:

- `minimized`: whether the sidebar is currently in its minimized rail state.
- `inDrawer`: whether the content is being rendered in the mobile burger menu.
- `toggle`: an optional callback for a host-owned collapse control.

`inDrawer` is important because the mobile menu remains mounted while hidden at larger widths. A host can use it to avoid duplicating singleton UI such as a shared popover state.

### `NavigationSidebarSlot`

A slot can be a React node or a function of `NavigationSidebarSlotState`. This accommodates static content and responsive content without requiring the host to duplicate the sidebar's breakpoint, persistence, and overlay calculations.

## User And Supporting Types

### `UnifiedSidebarUser`

`UnifiedSidebarUser` is the optional identity record for a unified sidebar account area. It contains `name`, `email`, `role`, and an `avatarUrl` that may be absent or explicitly `null`. The type carries display data only; authentication and account actions remain host responsibilities.

### `NavigationSidebarLocation`

`NavigationSidebarLocation` is the normalized input to functional active matching. Its `pathname` omits a trailing slash except for the root path, and its `searchParams` preserves query access through the standard `URLSearchParams` interface.

## Typical Runtime Flow

```mermaid
sequenceDiagram
    participant Host as Host application
    participant Resolver as Navigation resolver
    participant Model as Navigation types
    participant Renderer as Shared navigation renderer
    participant User as User
    Host->>Resolver: Load routes, flags, permissions, and brand data
    Resolver->>Model: Build SiteNav and sidebar configuration
    Model-->>Renderer: Provide typed navigation data
    Renderer->>Renderer: Resolve active item and responsive layout
    User->>Renderer: Select link, toggle, resize, or open drawer
    Renderer-->>Host: Call onNavigate or state callback
    Host->>Resolver: Apply route or host-state change
    Resolver-->>Renderer: Supply updated typed configuration
```

## Integration Guidance

1. Use `SiteNav` when the same link definitions must drive the header, mobile menu, footer, and legal surfaces.
2. Keep `SiteNav` serializable. Do not add callbacks or React nodes to its records; use host callbacks at the rendering boundary instead.
3. Use `NavigationSidebarItem.isActive` only when the host has an authoritative answer. Otherwise provide `currentPath` and let `path` or `match` resolve the active row.
4. Prefer segment-aware `NavigationSidebarMatchRule` values over ad hoc prefix checks for routes that have similarly named prefixes.
5. Keep non-navigation host actions in `topSlot`, `sectionSlot`, or `footerSlot` rather than adding fake rows to `items`.
6. Pass loading row counts that match the eventual navigation shape to avoid layout shifts during permission, feature-flag, or tenant configuration loading.
7. Treat `collapsed` and overlay state as separate concerns. A host-controlled desktop preference should not be used as a substitute for transient drawer visibility.
8. Use `resizable` only when the host can preserve enough content width through `minContentWidth`.

## Dependency And Ownership Boundary

Navigation Types comes from the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, pinned by this repository to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`. The source file and its exported contracts are owned by that library; this repository supplies host configuration and consumes the resulting types through its web applications.

The module imports `CaseStudyCardData` from the same library's case-study types and React's type declarations for component-oriented navigation contracts. It has no runtime service boundary, network endpoint, or persistence implementation of its own.

## Summary

Navigation Types provides a shared vocabulary for two navigation layers: a serializable public-site model and a responsive, state-aware application sidebar model. Its contracts centralize link identity, menu composition, route matching, sidebar layout modes, loading geometry, responsive overlays, host slots, and user display information while leaving rendering and navigation effects to the consuming application components.
