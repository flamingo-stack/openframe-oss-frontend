# Navigation Navigation Sidebar Grouped

The Navigation Navigation Sidebar Grouped module provides the grouped navigation surface used by the OpenFrame frontend. It renders leaf destinations, expandable navigation groups, action rows, loading placeholders, active-state styling, unread indicators, badges, and responsive rail behavior.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. Its implementation is in [`navigation-sidebar-grouped.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-grouped.tsx).

## Purpose And Scope

Navigation Navigation Sidebar Grouped is the presentation layer for the grouped sidebar variant. It does not decide which route is active, which groups should be opened after a click, or how application-specific navigation is performed. Instead, it receives those decisions through props and callbacks and turns them into accessible navigation rows.

Its responsibilities are:

- Render top-level leaf items as links or buttons.
- Render parent items with children as expandable groups.
- Render children inside an animated, bordered group card.
- Support single-open and multi-open group state through two reusable hooks.
- Preserve the active group when the route changes.
- Persist multi-open choices when a storage key is provided.
- Adapt labels, padding, and tooltips to the sidebar rail width.
- Expose active, pending, disabled, unread, badge, and count states.
- Provide action rows for sidebar slots such as “New chat” or “Needs approval”.
- Provide a skeleton with the same base geometry while navigation data loads.

The surrounding sidebar owns the navigation landmark, spacing, route matching, and application-level click behavior. The grouped module owns the row and group rendering details.

## Architecture Overview

The module is a React client component. It combines navigation data from the shared navigation types with reusable UI primitives from the frontend core library.

```mermaid
flowchart TD
    Config["Navigation Sidebar Configuration"] --> Entries["Navigation Sidebar Grouped Entries"]
    Items["Navigation Sidebar Items"] --> Entries
    Active["Active And Pending IDs"] --> Entries
    GroupState["Open Group State Hooks"] --> Entries
    Entries --> Leaf["Grouped Leaf Row"]
    Entries --> Group["Grouped Group"]
    Group --> Child["Grouped Child Rows"]
    Slots["Sidebar Slot Content"] --> Action["Navigation Sidebar Action Row"]
    Loading["Loading State"] --> Skeleton["Grouped Skeleton"]
    Leaf --> Primitives["Links, Buttons, Badges, Counts, Tooltips"]
    Child --> Primitives
    Action --> Primitives
```

## Core Components And Symbols

### NavigationSidebarGroupedEntries

`NavigationSidebarGroupedEntries` is the main renderer for one grouped entries block. It accepts an immutable list of `NavigationSidebarItem` values and chooses the row shape from the item structure:

- Items with one or more children render as `GroupedGroup`.
- Items without children render as `GroupedLeafRow`.

Important inputs include:

| Input | Meaning |
| --- | --- |
| `items` | Top-level navigation entries. |
| `activeId` | Identifier of the current destination. |
| `pendingId` | Identifier of a destination awaiting navigation or data. |
| `openGroupId` | Open group for single-open mode. |
| `openGroupIds` | Set of open groups for multi-open mode. When supplied, it takes precedence over `openGroupId`. |
| `showLabel` | Whether the caller considers the rail expanded for tooltip and label behavior. |
| `disabled` | Disables all rendered controls. |
| `onItemClick` | Receives leaf or child activation events. |
| `onGroupClick` | Receives parent-group clicks; the owner applies the open, fold, or navigation rule. |

The component intentionally does not create a `nav` landmark. Its caller provides the landmark so that multiple sidebar sections and slots can be composed without nested or duplicated landmarks.

### GroupedLeafRow

A leaf row represents a destination without children. It renders as:

- A link when the item has a path, is enabled, and has no item-level click handler.
- A button when the item is disabled, has no path, or supplies an `onClick` handler.

The row exposes `aria-current="page"` when active and derives its accessible name with `accessibleName`. In a collapsed rail, the same name is also used as the native title tooltip.

### GroupedGroup

A grouped item consists of a parent button and a child region. The parent remains mounted as the first child of the wrapper whether the group is open or closed. This preserves keyboard focus when a user opens a group.

The child region uses:

- `aria-expanded` on the parent button.
- `aria-controls` pointing to a stable, generated group identifier.
- `role="group"` and an accessible label based on the parent item.
- `inert` while closed so descendants are removed from interaction and the accessibility tree.
- A grid-row transition between zero and one fractional row to animate folding without remounting children.

### GroupedChildRow

Children use a connector-column layout with a 16-pixel icon between vertical connector segments. The active treatment applies to the label area in the expanded sidebar and to the icon in the collapsed rail. Like leaf rows, children can render as links or buttons and expose active, pending, disabled, unread, and badge states.

### NavigationSidebarActionRow

`NavigationSidebarActionRow` provides the same row geometry for content that is not a navigation item. Typical uses include actions or host-owned destinations inserted through a sidebar slot.

Supported options include:

| Option | Behavior |
| --- | --- |
| `href` | Renders a link when enabled; otherwise renders a button. |
| `onClick` | Runs for the action and, when present, runs before link navigation. |
| `active` | Applies active styling and `aria-current` for links. |
| `count` | Displays a count pill in the expanded rail and an unread dot in the collapsed rail. |
| `countTone` | Uses either the accent count pill or the warning tag treatment. |
| `variant` | `outline` adds a bordered action appearance. |
| `size` | `default` uses grouped geometry; `sectioned` uses a 40-pixel row and smaller label styling. |
| `minimized` | Supplies the collapsed-rail title behavior. |
| `disabled` | Prevents activation and applies disabled styling. |
| `aria-label` | Overrides the generated accessible name. |

The implementation creates a temporary navigation item from the action properties so that icon, label, badge, count, and unread-dot behavior remain consistent with ordinary entries.

### NavigationSidebarGroupedSkeleton

`NavigationSidebarGroupedSkeleton` is a loading placeholder with an 11-unit row, a 20-pixel icon placeholder, and an expanded-only label placeholder. It is decorative and uses `aria-hidden="true"`.

## State Management

### Single-Open Mode

`useOpenNavigationGroup(activeGroupId)` manages one open group identifier. Its initial state follows the active group. When the active group changes, it resets the open group during render so the commit that marks the new page active also opens the corresponding group.

The hook returns a tuple:

```typescript
const [openGroupId, setOpenGroupId] = useOpenNavigationGroup(activeGroupId)
```

The setter is intentionally returned to the owner. The owner can use it to apply its own group-click policy, including closing the current group, opening a different group, or navigating through a parent item.

### Multi-Open Mode

`useOpenNavigationGroups(activeGroupId, storageKey?)` manages a read-only set of open group identifiers and returns a toggle callback.

```typescript
const [openGroupIds, toggleGroup] = useOpenNavigationGroups(activeGroupId, storageKey)
```

Its behavior is:

1. Before hydration, only the active group is considered open.
2. After hydration, a valid stored set is loaded when `storageKey` is supplied.
3. The active group is added to the effective set without removing other open groups.
4. Once the user toggles a group, the user-selected set becomes authoritative.
5. Every toggle is persisted through the local-storage adapter when storage is configured.
6. Invalid stored values are rejected because the validator requires an array containing only strings.

The hook uses `useIsHydrated` to avoid a server and client render mismatch. The browser-only stored set is not read during the first render.

```mermaid
stateDiagram-v2
    [*] --> ServerShape
    ServerShape --> Hydrating
    Hydrating --> ActiveGroupOnly
    ActiveGroupOnly --> StoredGroupsLoaded: storage key and valid value
    ActiveGroupOnly --> UserChosenSet: user toggles group
    StoredGroupsLoaded --> UserChosenSet: user toggles group
    StoredGroupsLoaded --> ActiveGroupAdded: route changes
    ActiveGroupAdded --> UserChosenSet: active group was not open
    UserChosenSet --> UserChosenSet: toggle and persist
```

## Rendering And Interaction Flow

The caller supplies active and pending identifiers, while the grouped renderer maps each item to a row. Group clicks are delegated upward so navigation policy remains outside this component.

```mermaid
sequenceDiagram
    participant Owner as Sidebar Owner
    participant Entries as Grouped Entries
    participant Hook as Open Group Hook
    participant Row as Parent Row
    participant Router as Runtime Navigation
    Owner->>Entries: Render items and active state
    Entries->>Row: Render leaf or group parent
    Row->>Owner: Report parent click
    Owner->>Hook: Update open group state
    Owner->>Router: Navigate when parent is a destination
    Router-->>Owner: Route changes
    Owner->>Entries: Render new active and pending IDs
    Entries->>Hook: Reconcile active group
    Hook-->>Entries: Return effective open group state
```

For a leaf or child click, the row invokes `onItemClick`. The owner can use the event to close a menu, prevent navigation, mark an item pending, or perform application-specific routing.

## Responsive Rail Behavior

The grouped layout is designed around a 140-pixel container-query boundary declared by the surrounding sidebar. The row keeps its icon position stable while the rail changes width. Labels, badges, counts, and expanded spacing fade in at the expanded width rather than being conditionally mounted.

The implementation distinguishes two concepts:

- `showLabel` controls whether a collapsed rail supplies a title tooltip.
- The container query controls visual expanded or collapsed geometry.

This separation prevents a JavaScript minimized flag from causing a first-paint mismatch and avoids moving icons during a rail transition.

```mermaid
flowchart LR
    Rail["Sidebar Rail Width"] --> Narrow["Collapsed Rail"]
    Rail --> Wide["Expanded Rail"]
    Narrow --> Icon["Stable Icon Position"]
    Narrow --> Title["Native Title Tooltip"]
    Wide --> Labels["Labels, Badges, Counts"]
    Wide --> Clip["Clipped Label Tooltip"]
    Narrow --> Dot["Unread Dot"]
    Wide --> Pill["Unread Count Pill"]
```

## Visual And Motion System

The module centralizes its row behavior in shared class constants and helpers:

- `HOVER_LAYER` places the hover wash on an `after` layer so the active pill remains visible.
- `EXPANDED_ONLY` keeps expanded content mounted while fading its opacity at the rail boundary.
- `sizedIcon` clones valid icon elements with the row size and `currentColor`, while leaving non-element nodes unchanged.
- `accessibleName` appends a badge to the accessible name when one exists.
- `ROW_CLASSES` defines the 44-pixel row, stable left inset, focus treatment, hover layer, and width-transition behavior.
- `EASE` defines the grouped sidebar’s quick-start, soft-landing motion curve.
- `FOCUS_RING` draws keyboard focus inside the row so the card or scroller does not clip it.

Motion transitions are disabled with `motion-reduce:transition-none` or the equivalent reduced-motion classes. This applies to row padding, hover opacity, group borders, child transforms, and group folding.

## Accessibility Behavior

The module provides several layers of accessibility support:

- Links and buttons use an accessible name that includes the badge where applicable.
- Active destinations expose `aria-current="page"`.
- Parent groups expose `aria-expanded` and `aria-controls`.
- Child regions expose `role="group"` and a parent-derived accessible label.
- Closed child regions are `inert`, invisible, and outside the tab order.
- Collapsed rows expose their full name through `title`.
- Clipped expanded labels receive a tooltip only when the label is actually clipped and the pointer interaction is available.
- Skeleton content is hidden from assistive technologies.
- Disabled controls use native button disabling where the row is a button and receive disabled visual treatment.
- Keyboard focus remains on an already-mounted parent button during group expansion.

The component does not add an outer landmark, skip link, or route matcher. Those concerns belong to the surrounding navigation shell.

## Data And Dependency Boundaries

The module consumes and composes the following frontend-core facilities:

| Dependency area | Role in this module |
| --- | --- |
| Navigation types | Supplies `NavigationSidebarItem` and its item fields such as `id`, `label`, `icon`, `path`, `children`, `badge`, and unread count. |
| Local-storage adapter | Validates, loads, and saves multi-open group identifiers. |
| Hydration hook | Prevents browser storage from changing the first client render. |
| Clipped-label tooltip hook | Detects whether an expanded label needs a tooltip. |
| Link shim | Provides application-compatible links for navigable rows. |
| Unified skeleton | Supplies loading placeholders. |
| Floating tooltip | Displays full labels for clipped text. |
| Tag and count pill | Displays warning and accent counts. |
| Navigation item badge and unread dot | Displays secondary item metadata in expanded and collapsed layouts. |
| Class-name utility | Combines conditional layout and state classes. |

The module does not fetch navigation data, query a backend, inspect permissions, or persist the current route. Those behaviors must be provided by the caller or by the surrounding navigation system.

## Interaction State Matrix

| Item state | Expanded rail | Collapsed rail | Semantics |
| --- | --- | --- | --- |
| Inactive leaf | Label and optional count | Icon and optional unread dot | Link or button depending on item configuration |
| Active leaf | Accent icon and active label pill | Accent icon | `aria-current="page"` |
| Open group | Accent parent row and bordered card | Accent parent icon and open card state | `aria-expanded="true"` |
| Active child | Accent child icon and label pill | Accent child icon | `aria-current="page"` |
| Pending item | Hover-like wash | Hover-like wash | State is visual; owner defines pending behavior |
| Disabled item | Dimmed row and disabled control | Dimmed icon and disabled control | Native disabled behavior for buttons |
| Unread item | Count pill or warning tag | Unread dot | Accessible name can include the count |
| Loading | Icon and label skeleton geometry | Icon skeleton geometry | Decorative skeleton |

## Usage Considerations

When integrating the module:

1. Provide stable item identifiers. They are used for React keys, active matching, and group persistence.
2. Keep `activeId` and `pendingId` derived from the same routing state used by the surrounding sidebar.
3. Use `openGroupId` for mutually exclusive groups and `openGroupIds` for independently foldable groups.
4. Do not read local storage in the caller during the first render if it would change the initial markup; let `useOpenNavigationGroups` handle hydration-safe loading.
5. Treat `onGroupClick` as the policy boundary. The grouped renderer only reports the click.
6. Supply `aria-label` for action rows when the visible label does not fully describe the action.
7. Use `countTone="warning"` only for counts that require attention; ordinary navigation counts should use the accent tone.
8. Keep item icons compatible with the optional `size` and `color` props if they should be recolored and resized by `sizedIcon`.
9. Preserve the caller’s outer `nav` landmark and avoid wrapping each entries block in another landmark.
10. Verify narrow-rail behavior at the container-query boundary, because visual expansion follows rail width rather than the `minimized` prop.

## Testing Guidance

Tests for consumers of Navigation Navigation Sidebar Grouped should cover behavior rather than implementation class strings alone:

- A leaf with a path renders a link.
- A leaf with `onClick`, no path, or disabled state renders a button.
- Active items expose `aria-current="page"`.
- Group parents expose the correct `aria-expanded` value and control identifier.
- Closed group content is inert and does not receive focus.
- Clicking a group delegates to `onGroupClick`.
- Clicking a leaf or child delegates to `onItemClick`.
- Counts are omitted at zero and capped visually at `99+`.
- Warning counts use the warning tag treatment.
- Badges are included in the accessible name.
- Multi-open state adds the active group after a route change without closing unrelated open groups.
- Invalid persisted group data is ignored.
- Hydration does not cause a first-render open-state mismatch.
- Reduced-motion preferences disable the relevant transitions.
- Collapsed rows retain accessible names through titles and aria labels.

## Failure Modes And Constraints

- If item identifiers are duplicated, active state, React reconciliation, and persisted group state can become ambiguous.
- A storage key shared by unrelated sidebars causes their open-group choices to overwrite one another.
- A parent with an empty `children` array is treated as a leaf because grouping is based on the presence of at least one child.
- The component cannot determine whether a parent click should navigate or only expand; that decision belongs to `onGroupClick`.
- `showLabel` does not force expanded layout. The container query remains the source of truth for visual width behavior.
- Non-standard icon elements that do not accept `size` or `color` may ignore the values supplied by `sizedIcon`.
- The module’s source is published by the shared frontend-core artifact, so application behavior can change when the consumed artifact version changes.

## Source Reference

The implementation documented here is maintained in the OpenFrame frontend core library:

- [`navigation-sidebar-grouped.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-grouped.tsx)

The OpenFrame OSS Frontend application consumes `@flamingo-stack/openframe-frontend-core` through the pinned package artifact recorded for this repository.
