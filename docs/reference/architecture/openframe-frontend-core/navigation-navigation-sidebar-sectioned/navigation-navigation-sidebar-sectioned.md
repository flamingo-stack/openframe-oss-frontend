# Navigation Navigation Sidebar Sectioned

The Navigation Navigation Sidebar Sectioned module renders the sectioned variant of OpenFrame's primary navigation sidebar. It transforms navigation items into bordered sections, renders expandable category rows and child links, preserves the user's folded-section choices in local storage, and provides a layout-compatible loading skeleton.

The implementation is supplied by the OpenFrame OSS Library and consumed by this repository's web application through `@flamingo-stack/openframe-frontend-core`. The source file is [navigation-sidebar-sectioned.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-sectioned.tsx).

## Purpose And Scope

This module is responsible for the presentation and interaction behavior of a sectioned navigation block:

- Groups consecutive leaf items into a secondary or leaf-only section.
- Treats every item with children as an independent collapsible section.
- Displays a 32-pixel category row above 40-pixel entry rows.
- Highlights the active page with the accent tint treatment.
- Shows pending, unread, disabled, and clipped-label states.
- Supports expanded and narrow rail layouts through container-query classes.
- Restores folded sections after hydration without causing a server/client hydration mismatch.
- Keeps loading placeholders aligned with the eventual navigation geometry.

The component does not own the surrounding navigation landmark. Its caller supplies the `nav` container and the item interaction callbacks.

## Architecture Overview

The module is a focused view layer. Navigation data and active-state decisions are supplied by the host, while section folding is managed locally and optionally persisted.

```mermaid
flowchart TD
    Host["Navigation Sidebar Host"] --> Entries["NavigationSidebarSectionedEntries"]
    Host --> FoldHook["useFoldedNavigationSections"]
    Host --> Skeleton["NavigationSidebarSectionedSkeleton"]
    Entries --> Blocks["Section And Leaf Block Builder"]
    Blocks --> Section["Collapsible Section"]
    Blocks --> Row["Sectioned Entry Row"]
    Section --> Row
    Row --> Link["Link Or Button"]
    FoldHook --> Section
    FoldHook --> Storage["Local Storage Adapter"]
    Entries --> Shared["Grouped Navigation Helpers"]
    Row --> Shared
```

## Component Inventory

| Component or export | Responsibility |
| --- | --- |
| `NavigationSidebarSectionedEntries` | Converts a flat item list into section blocks and renders categories, child rows, or leaf-only rows. |
| `NavigationSidebarSectionedEntriesProps` | Defines the inputs for items, active and pending identifiers, fold state, display state, and callbacks. |
| `useFoldedNavigationSections` | Loads, tracks, toggles, and persists the identifiers of folded sections. |
| `NavigationSidebarSectionedSkeleton` | Renders geometry-matched placeholders for configured sections or leaf rows. |
| `NavigationSidebarSectionedSkeletonProps` | Describes loading sections, leaf counts, and the currently folded identifiers. |
| `SECTIONED_PRIMARY_NAV_CLASSES` | Provides the primary navigation stack spacing and first-section border adjustments. |
| `TINT_PILL` | Provides the active-row accent background and text treatment. |

## Data Model And Inputs

The module receives `NavigationSidebarItem` values from the shared navigation types. The implementation visibly consumes the following item properties:

- `id` identifies a section or entry and is used for React keys and active/folded matching.
- `label` supplies the visible name, accessible name input, tooltip content, and section group label.
- `icon` supplies the 20-pixel navigation icon.
- `children` determines whether an item becomes a category section.
- `path` determines whether a normal entry renders as a link.
- `onClick` forces button-style handling when an item has an action instead of, or in addition to, a path.
- `unreadCount` controls an unread dot or count pill when greater than zero.

The entries component also receives these host-controlled values:

| Input | Meaning |
| --- | --- |
| `activeId` | Identifier of the current navigation item. The matching row receives `aria-current="page"` and active styling. |
| `pendingId` | Identifier of an item whose navigation is pending. The row receives the pending hover-layer state. |
| `foldedIds` | Read-only set of section identifiers currently folded. |
| `showLabel` | Controls whether expanded labels are shown and whether rail tooltips are enabled. |
| `disabled` | Disables section and item controls and applies the disabled visual state. |
| `onItemClick` | Host callback for item activation, including the original mouse event. |
| `onSectionClick` | Host callback for section activation in addition to the local fold interaction. |

A loading section supplies an `id` and a `rows` count. When no section list is available, `leaves` describes the number of leaf placeholders to draw.

## Section Construction

`NavigationSidebarSectionedEntries` performs a single pass over `items` and builds rendering blocks:

1. An item with one or more children becomes its own section.
2. A childless item is appended to the immediately preceding leaf-only block when one exists.
3. Otherwise, a new leaf-only block is created.
4. A section item renders its category row and child rows.
5. A leaf-only block renders rows without a category row.

This means consecutive childless entries share one bordered section, while an item with children always establishes a distinct section boundary.

```mermaid
flowchart TD
    Start["Read Next Navigation Item"] --> HasChildren{{"Has Children?"}}
    HasChildren -->|"Yes"| OwnSection["Create Independent Section"]
    HasChildren -->|"No"| PriorLeaves{{"Previous Block Has Leaves?"}}
    PriorLeaves -->|"Yes"| Append["Append To Leaf Block"]
    PriorLeaves -->|"No"| NewLeaves["Create Leaf-Only Block"]
    OwnSection --> More{{"More Items?"}}
    Append --> More
    NewLeaves --> More
    More -->|"Yes"| Start
    More -->|"No"| Render["Render Blocks"]
```

## Rendering And Layout

The sectioned design has three layout levels:

- **Primary navigation stack:** `SECTIONED_PRIMARY_NAV_CLASSES` removes the top border from the first section and gives the first category row the larger top inset needed to align with adjacent column headers.
- **Section container:** `SECTION_CLASSES` applies the top border, inset padding, and small vertical gaps. Folded sections remove the otherwise-empty gap below their category row.
- **Rows:** `ROW_CLASSES` creates the 40-pixel interactive surface. Category rows use `CATEGORY_CLASSES` and are 32 pixels high.

The expanded-versus-rail transition is driven by the `@[140px]/of-nav-sidebar:` container query. The implementation intentionally does not use a `minimized` prop for this decision. `showLabel` instead controls label presentation and title tooltips when the rail is narrow.

```mermaid
flowchart LR
    Sidebar["Sidebar Container"] --> Width{{"Container At Least 140px?"}}
    Width -->|"Yes"| Expanded["Expanded Rows And Labels"]
    Width -->|"No"| Rail["Rail Icons And Title Tooltips"]
    Expanded --> Labels["Visible Truncated Labels"]
    Rail --> Tooltips["Accessible Name And Tooltip"]
```

## Folding State

`useFoldedNavigationSections(activeSectionId, storageKey)` returns a read-only set of folded section identifiers and a `toggleSection` callback.

Its state model has several important properties:

- Sections are open by default when no stored value exists.
- A local-storage adapter is created only when `storageKey` is provided.
- Stored values are accepted only when they are arrays of strings.
- Storage is read only after hydration because the server cannot access browser storage.
- The selected in-memory set takes precedence over the stored set after a user action.
- When the active section changes, a matching folded section is removed from the folded set so the current page remains visible.
- Every toggle immediately saves the updated identifiers when storage is configured.

The hook uses `useIsHydrated` and derives its adapter with `useMemo`, which prevents browser-only state from affecting the server-rendered tree.

```mermaid
sequenceDiagram
    participant Host as Sidebar Host
    participant Hook as Fold State Hook
    participant Storage as Local Storage
    participant User as User
    Host->>Hook: Provide active section and storage key
    Hook->>Hook: Wait for hydration
    Hook->>Storage: Load validated folded identifiers
    Hook-->>Host: Return folded set and toggle callback
    User->>Host: Select section category
    Host->>Hook: Toggle section identifier
    Hook->>Hook: Add or remove identifier
    Hook->>Storage: Save updated identifiers
    Hook-->>Host: Return updated folded set
    Host->>Host: Render folded or expanded rows
```

## Category And Entry Interaction

A category is rendered as a button with:

- `aria-expanded` reflecting whether its rows are visible.
- `aria-controls` pointing to a generated rows container identifier.
- An accessible label derived from the category item.
- A downward chevron that rotates when folded.
- A 300-millisecond transition, disabled for users who prefer reduced motion.

The rows container uses `role="group"` and becomes `inert` while folded. Visibility and height are animated with grid-row transitions, allowing the section to collapse without leaving an interactive hidden subtree.

An entry is rendered as follows:

- As a `Link` when it has a path, is not disabled, and has no item click override.
- As a `button` when disabled, pathless, or configured with `onClick`.
- With `aria-current="page"` when its identifier matches `activeId`.
- With `aria-label` and a title in the rail when labels are not shown.
- With a `CountPill` for positive unread counts.
- With an `UnreadDot` in the narrow rail when the item has unread content.

```mermaid
flowchart TD
    Category["Category Button"] --> Fold["Toggle Fold State"]
    Fold --> Rows["Rows Group"]
    Rows --> Child["Child Entry Row"]
    Child --> Destination{{"Disabled, Pathless, Or Has Click Handler?"}}
    Destination -->|"Yes"| Button["Button"]
    Destination -->|"No"| NavLink["Link"]
    Button --> Callback["Host Item Callback"]
    NavLink --> Callback
```

## Active, Pending, Unread, And Disabled States

### Active State

An active row uses `TINT_PILL`, which applies the accent tint background and accent text. Its icon also switches to the accent color. The active state is independent of whether the row is a link or a button, although disabled rows do not receive the active tint.

### Pending State

A non-active, non-disabled row with an identifier matching `pendingId` receives the hover-layer opacity state. The host remains responsible for determining when navigation is pending.

### Unread State

Positive `unreadCount` values produce a count pill beside the label. In the rail, the icon additionally receives an unread dot while the count pill is hidden by the narrow-layout class.

### Disabled State

Disabled categories and entries cannot be activated. They receive reduced opacity and a not-allowed cursor. Disabled entries still expose their accessible name and retain the appropriate button semantics.

## Accessibility And Responsive Behavior

The module combines native controls and explicit ARIA relationships rather than relying only on visual styling:

- Category controls are buttons, not clickable generic containers.
- Expanded state is exposed with `aria-expanded`.
- Category-to-row relationships use `aria-controls`.
- Child rows are grouped with `role="group"` and a label.
- Current navigation is exposed with `aria-current="page"`.
- Labels clipped by the available width can be shown through `FloatingTooltip` when the clipped-label hook reports overflow.
- Rail items retain accessible names through `aria-label` and, when appropriate, a `title`.
- Motion transitions opt out under reduced-motion preferences.
- Folded row groups are inert, preventing keyboard interaction with collapsed content.

The `showLabel` flag changes presentation, not the semantic name of a navigation item. This is important when the sidebar is reduced to its icon rail.

## Loading Skeleton

`NavigationSidebarSectionedSkeleton` mirrors the loaded structure closely enough to avoid a layout jump during data loading:

- When `sections` is supplied, each section gets a category placeholder and the requested number of row placeholders.
- Folded section identifiers suppress their row placeholders and remove the section's internal gap.
- When `sections` is absent, `leaves` creates a single leaf-only block.
- A non-positive leaf count renders nothing.
- Skeleton content is marked `aria-hidden` because it is visual loading chrome rather than navigation content.
- Labels are hidden in the narrow rail using the same shared expanded-only behavior as loaded rows.

```mermaid
flowchart TD
    Loading["Loading Inputs"] --> HasSections{{"Sections Provided?"}}
    HasSections -->|"Yes"| SectionSkeleton["Category Skeleton"]
    SectionSkeleton --> Folded{{"Section Folded?"}}
    Folded -->|"No"| RowSkeletons["Requested Entry Skeletons"]
    Folded -->|"Yes"| NoRows["Category Only"]
    HasSections -->|"No"| LeafCount{{"Leaves Greater Than Zero?"}}
    LeafCount -->|"Yes"| LeafSkeletons["Leaf Skeleton Rows"]
    LeafCount -->|"No"| Empty["No Skeleton"]
```

## Dependency Relationships

The implementation is part of the published `@flamingo-stack/openframe-frontend-core` artifact, pinned by this application to the package preview version recorded in the repository ecosystem metadata. The file imports or uses these library capabilities:

| Dependency | Role In This Module |
| --- | --- |
| Shared navigation types | Supplies navigation items and loading-section shapes. |
| `useClippedLabelTooltip` | Detects clipped labels so full labels can be exposed in a floating tooltip. |
| `useIsHydrated` | Defers browser-storage reads until hydration. |
| `createLocalStorageAdapter` | Validates, loads, and saves folded section identifiers. |
| Grouped-sidebar helpers | Supplies shared icon sizing, accessible-name generation, motion easing, focus-ring, hover-layer, and expanded-only behavior. |
| `FloatingTooltip` | Displays full labels when the visible label is clipped or when the rail hides labels. |
| `UnifiedSkeleton` | Provides loading placeholders for category and entry geometry. |
| `CountPill` and `UnreadDot` | Present unread counts in expanded mode and unread presence in the rail. |
| `Link` embed shim | Provides application-compatible navigation links. |

The module does not directly fetch navigation data, calculate active routes, or decide permissions. Those responsibilities belong to the host and the surrounding navigation system. The item shape and sidebar configuration concepts are defined by the library's navigation types, while active matching is represented separately by the navigation matching utilities.

## Runtime Flow

A typical render follows this sequence:

1. The host obtains or builds the navigation item list.
2. The host determines `activeId`, `pendingId`, and whether the sidebar is disabled.
3. The fold hook loads persisted state after hydration, if a storage key is configured.
4. The entries component groups the flat list into independent child sections and leaf-only blocks.
5. Each section renders its category and either visible or inert child rows.
6. Each row chooses link or button semantics and invokes the host callback on activation.
7. A route or host state change updates `activeId`; if the new item belongs to a folded section, the fold hook unfolds that section.

## Extension And Maintenance Guidance

When changing this module:

- Preserve the distinction between category rows and entry rows because their dimensions are part of the surrounding shell alignment.
- Keep active-route decisions outside the component; pass the resolved identifier through `activeId`.
- Keep browser storage behind the hydration guard to avoid server/client markup differences.
- Validate any new persisted value before using it as a section identifier set.
- Preserve button semantics for pathless or action-driven entries.
- Update both the loaded component and the skeleton when changing spacing or row geometry.
- Keep the rail breakpoint tied to the navigation container rather than viewport width.
- Ensure new labels remain available to assistive technology even when visual labels are hidden.
- Maintain reduced-motion behavior for new transitions.

## Source And Ownership

The implementation documented here belongs to the OpenFrame OSS Library rather than this application repository. For the exact implementation and source history, consult [navigation-sidebar-sectioned.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-sectioned.tsx). The application consumes the published frontend-core artifact and supplies the runtime navigation data, route state, and host callbacks.
