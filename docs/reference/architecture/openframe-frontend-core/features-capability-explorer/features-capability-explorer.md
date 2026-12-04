# Features Capability Explorer

The Features Capability Explorer is a responsive, host-controlled React component from the `@flamingo-stack/openframe-frontend-core` library. It presents a collection of product capabilities as selectable jobs, pairs each job with a representative product screen, and optionally explains the job through a request-and-outcome example.

The OpenFrame OSS Frontend consumes this library artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`. The implementation documented here is defined in the library source file [`capability-explorer.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/capability-explorer.tsx).

## Purpose And Scope

The component provides a reusable presentation layer for capability-led product pages. Its host supplies the capability data, the active capability, labels, avatars, and the screen renderer. The explorer owns the interaction mechanics and visual consistency across desktop and smaller content widths.

Its responsibilities are to:

- Render capability metadata such as title, icon, caption, highlights, badge, and footer.
- Render a host-provided product screen in compact or full mode.
- Render optional conversational examples with requester and responder marks.
- Switch between a desktop vertical tablist and a smaller-screen snap carousel.
- Preserve stable panel and card dimensions while capability data loads or changes.
- Provide loading announcements and skeleton content.
- Support keyboard navigation and accessible tab-to-panel relationships on desktop.
- Keep the host responsible for URL hash state and section anchors.

It does not fetch capability data, create product screens, determine routes, or create the anchor targets that surrounding page content may use.

## Architecture Overview

The component is a library-level view assembled from shared OpenFrame primitives. The application using it supplies the content and screen renderer; the explorer selects the layout and coordinates user interaction.

```mermaid
flowchart LR
    Host["Host Page"] --> Props["CapabilityExplorerProps"]
    Props --> Explorer["CapabilityExplorer"]
    Explorer --> Breakpoint["Content Breakpoint"]
    Explorer --> Loading["Loading And Skeleton State"]
    Explorer --> Desktop["Desktop Tablist And Panel"]
    Explorer --> Mobile["Mobile Snap Carousel"]
    Desktop --> Screen["Host Rendered Product Screen"]
    Mobile --> Screen
    Desktop --> Shared["Shared UI Primitives"]
    Mobile --> Shared
    Shared --> Library["OpenFrame Frontend Core"]
```

### Runtime Boundary

The component is marked as a client component because it uses React state-adjacent interaction APIs and browser-oriented behavior supplied by shared hooks and controls. The host remains the source of truth for the selected capability:

- `activeId` identifies the selected item.
- `onActiveChange` receives the selected item's `id`.
- The host may map that selection to a URL hash or another page-level state mechanism.
- `renderScreen` converts the selected item into the appropriate product screen.

The component deliberately does not assign the item `id` to an internal DOM anchor. This prevents a page anchor from landing inside the capability list. Instead, the exported `capabilityTabId` helper derives a tab identifier by appending `-tab` to the item identifier.

## Component Model

The feature is centered on five public types and one public helper.

### `CapabilityExplorerItem`

`CapabilityExplorerItem` describes one job the product performs:

| Field | Role |
| --- | --- |
| `id` | Stable key used by `activeId`, `onActiveChange`, carousel keys, and tab identifiers. |
| `title` | Capability title shown in the list, card, and active panel. |
| `iconName` | Optional icons-v2 name rendered through `EntityIcon`. |
| `intro` | Short explanation of the capability. |
| `highlights` | Optional bullet points; only the first three are displayed. |
| `caption` | Optional secondary line, commonly describing what the capability is built on. |
| `badge` | Optional React content displayed beside the title. |
| `example` | Optional request-and-outcome pair with optional party overrides. |
| `footer` | Optional React content pinned below the full product screen or at the bottom of a compact card. |

The item is intentionally data-oriented. It does not contain a screen component. The host uses the item as input to `renderScreen`.

### `CapabilityExampleParty`

`CapabilityExampleParty` customizes one side of an example conversation:

- `name` overrides the default requester or responder label.
- `note` adds secondary context beside the name.
- `mark` supplies the host's avatar or agent mark at the 24-pixel turn size.

If a party omits a value, the explorer falls back to the corresponding `CapabilityExplorerLabels` value or default mark.

### `CapabilityExplorerLabels`

`CapabilityExplorerLabels` provides accessible and display text independent of the capability data:

- `list` labels the capability list or carousel.
- `requester` and `responder` label example participants.
- `requesterNote` and `responderNote` provide optional participant context.
- `previous` and `next` label carousel controls.

This separation allows a host to localize controls and participant labels without changing capability records.

### `CapabilityExplorerProps`

The principal props are:

| Prop | Description |
| --- | --- |
| `items` | Read-only collection of capability items. |
| `labels` | Accessible labels and example fallback copy. |
| `activeId` | Host-controlled selected capability identifier. |
| `onActiveChange` | Callback invoked when selection changes. |
| `renderScreen` | Host callback receiving an item and `{ compact }`. |
| `requesterMark` | Default mark for requester turns without an item-specific mark. |
| `responderMark` | Default mark for responder turns without an item-specific mark. |
| `loading` | Explicitly places the explorer into its loading state. |
| `skeletonCount` | Number of jobs represented by the loading list or carousel. |
| `fold` | Deprecated and ignored. The component uses `skeletonCount`. |
| `className` | Additional class name applied to the rendered root. |

### `capabilityTabId`

`capabilityTabId(id)` returns `${id}-tab`. The helper is used for the desktop tab's DOM `id` and the panel's `aria-labelledby` value. The original capability identifier remains available to host-level anchors and state management.

## Responsive Layouts

The `useContentLgUp` hook selects the layout based on the content breakpoint. The component also handles an indeterminate breakpoint during measurement by rendering its skeleton, avoiding a duplicated desktop and mobile tree in the page.

```mermaid
flowchart TD
    Start["Render Capability Explorer"] --> Scope{"Loading Scope Or Explicit Loading?"}
    Scope -->|"Yes"| Skeleton["Render Capability Explorer Skeleton"]
    Scope -->|"No"| Empty{"No Capability Items?"}
    Empty -->|"Yes"| Null["Render Nothing"]
    Empty -->|"No"| Measure{"Breakpoint Known?"}
    Measure -->|"No"| Skeleton
    Measure -->|"Yes"| Width{"Content Is Large Enough?"}
    Width -->|"Yes"| Desktop["Render Desktop Tablist And Panel"]
    Width -->|"No"| Mobile["Render Mobile Snap Carousel"]
```

### Desktop Layout

At the large content breakpoint, the explorer renders a fixed-height grid with two columns:

1. A vertically scrollable `role="tablist"` containing one row button per capability.
2. A panel identified as `capability-explorer-panel` and associated with the active tab.

The selected tab receives `aria-selected="true"`, `tabIndex={0}`, an active visual state, and a visible chevron. Other tabs receive `tabIndex={-1}` and remain available through keyboard navigation.

The panel is divided into:

- A top region containing the active title, introduction, up to three highlights, and optional example.
- A fixed-height product screen region rendered with `compact: false`.
- An optional footer region pinned beneath the screen.

The panel uses a fixed height of `824px`; the top region is `256px`, the screen region is `420px`, and the optional footer region is `52px`. These dimensions are part of the component's layout contract and allow content changes to avoid shifting the surrounding page.

### Smaller-Width Layout

Below the large content breakpoint, the explorer renders a `SnapCarousel`. Each capability becomes an equal-height card that includes:

- Optional icon tile, title, badge, and caption.
- A three-line-clamped introduction.
- The host-rendered screen with `compact: true`.
- An optional example.
- An optional footer pushed toward the bottom of the card.

Cards use a `700px` height and an `86%` slide basis so that the next card can peek into view. The carousel receives the active item's index as `focusIndex`, allowing host-controlled selection to move the corresponding card into view without scrolling the page itself.

## Interaction And Selection Flow

Selection is controlled by the host but initiated by either the desktop tablist or the mobile carousel.

```mermaid
sequenceDiagram
    participant User
    participant Explorer
    participant Host
    participant Screen
    User->>Explorer: Select capability tab or carousel card
    Explorer->>Host: onActiveChange(item.id)
    Host->>Explorer: Render with new activeId
    Explorer->>Screen: renderScreen(activeItem, compact mode)
    Screen-->>Explorer: Product screen React node
    Explorer-->>User: Updated capability content
```

### Desktop Keyboard Navigation

The desktop list handles these keys on its `role="tablist"` container:

| Key | Result |
| --- | --- |
| `ArrowDown` | Selects the next item, wrapping to the first item. |
| `ArrowUp` | Selects the previous item, wrapping to the last item. |
| `Home` | Selects the first item. |
| `End` | Selects the last item. |

The handler prevents the browser's default behavior, calls `onActiveChange`, and focuses the newly selected tab. This implements roving focus: only the active tab participates in the normal tab order.

### Mobile Carousel Behavior

The carousel receives `activeId` through `focusIndex`. Selection and movement are delegated to `SnapCarousel`, including its previous and next controls and its own autoplay behavior. The capability explorer passes localized control labels through `prevLabel` and `nextLabel`.

## Rendering A Capability Example

An example consists of two turns:

1. A requester turn containing a mark, participant identity, and quoted request.
2. A responder turn separated by a border, containing a mark, participant identity, a check icon, and the outcome.

The component resolves each value in this order:

1. Use the item-specific party value when supplied.
2. Fall back to the corresponding explorer-level mark or label.
3. Omit optional marks, notes, and example blocks when no content is available.

Request and outcome text are truncated to two lines inside a fixed-height example box. This keeps the desktop panel and mobile card geometry stable even when host content is longer than the intended copy length.

## Loading And Skeleton Behavior

The loading implementation is a first-class layout, not a blank placeholder. It is rendered when:

- The surrounding loading scope is active.
- The `loading` prop is `true`.
- The content breakpoint has not yet been measured.

The component uses `LoadingRegion` to announce loading when it owns the loading boundary. When it is already inside a host loading scope, it suppresses a second announcement by passing `announce={false}`.

The skeleton mirrors both responsive arrangements:

- On smaller widths, it renders a carousel track, card skeletons, and carousel controls.
- On larger widths, it renders the capability list and a fixed panel skeleton.

The default skeleton list contains eight jobs. Hosts can provide `skeletonCount` to match the limit used by their data query. The deprecated `fold` prop has no effect.

The skeleton uses fixed geometry matching the loaded view, including the panel, card, intro, example, and product-screen regions. This minimizes cumulative layout shift when capability data arrives.

## Data And Rendering Flow

The host owns the data lifecycle. The explorer only transforms the current item into visual regions.

```mermaid
flowchart TD
    Query["Host Reads Capability Data"] --> Items["CapabilityExplorerItem Collection"]
    Items --> Active["Host Resolves activeId"]
    Active --> Explorer["CapabilityExplorer"]
    Explorer --> Metadata["Title Icon Caption Highlights Badge"]
    Explorer --> Example["Optional Request And Outcome"]
    Explorer --> Renderer["renderScreen(item, options)"]
    Renderer --> Compact{"Compact Mode?"}
    Compact -->|"Yes"| CardScreen["Screen Inside Mobile Card"]
    Compact -->|"No"| PanelScreen["Full-Width Desktop Screen"]
    Metadata --> View["Responsive Capability View"]
    Example --> View
    CardScreen --> View
    PanelScreen --> View
```

The `renderScreen` callback is especially important because it lets the host select a real product screen without coupling the explorer to any particular feature area. A host can render different screen implementations for devices, tickets, scripts, or another product capability while retaining the same selection and layout behavior.

## Shared Dependencies

The implementation composes the following library capabilities:

| Dependency | Use |
| --- | --- |
| `useContentLgUp` | Determines whether the desktop layout should be shown. |
| `TILE_SIZE` | Establishes the icon tile sizing token. |
| `cn` | Combines conditional class names. |
| `AgentAvatar` | Supplies the default agent skeleton mark. |
| `EntityIcon` | Renders an item icon from an icons-v2 name. |
| `LoadingRegion` | Announces loading content and establishes the loading boundary. |
| `MediaSkeleton`, `TextLineSkeleton`, `UnifiedSkeleton` | Draw loading placeholders. |
| `Button` and `BUTTON_KIND_CLASS` | Provide accessible row-button styling and behavior. |
| `LoadingItems` and `useLoadingScope` | Coordinate repeated skeleton rows and parent loading state. |
| `SnapCarousel`, `SnapCarouselControls`, `SnapCarouselSlide` | Provide the smaller-width carousel and its controls. |
| `SquareAvatar` | Supplies the default requester skeleton mark. |
| `TruncateText` | Clamps titles, descriptions, highlights, requests, and outcomes. |
| `CheckIcon` and `Chevron02RightIcon` | Provide outcome, highlight, and selection indicators. |

All listed dependencies come from the `@flamingo-stack/openframe-frontend-core` library or its internal component tree. The frontend application consumes the capability explorer through that library rather than defining a separate local implementation.

## Accessibility Contract

The desktop layout exposes a conventional tablist relationship:

- The list has `role="tablist"`, vertical orientation, and the localized `labels.list` accessible name.
- Each capability row has `role="tab"`, a stable `id`, `aria-selected`, and `aria-controls` pointing to the shared panel id.
- The panel has `role="tabpanel"` and `aria-labelledby` pointing to the active tab.
- Keyboard navigation supports vertical movement plus `Home` and `End`.
- Decorative selection chevrons are marked `aria-hidden`.
- Loading content is announced through `LoadingRegion` unless a parent loading scope already announces it.

The mobile layout delegates carousel semantics and control labeling to `SnapCarousel`. Hosts should provide meaningful `labels.list`, `labels.previous`, and `labels.next` values, especially when the explorer is used in localized or embedded contexts.

## Extension Guidelines

When adding a new capability:

1. Provide a stable, URL-compatible `id` that is unique within the explorer.
2. Keep `title`, `intro`, and `caption` concise enough for the fixed regions.
3. Put the most important content first in `highlights`; only the first three are displayed.
4. Supply `example` only when both the request and outcome improve understanding.
5. Use item-specific party marks only when the example differs from the host's normal requester or responder identity.
6. Implement both compact and full rendering paths in `renderScreen`.
7. Keep optional footer content short enough for the fixed footer region.
8. Update host-level hash anchors separately; the explorer does not create those anchors.

When changing layout constants or skeleton structure, update the loaded and loading branches together. Their matching geometry is intentional and protects against layout movement during data loading and breakpoint measurement.

## Operational Considerations

The explorer is presentation-only. A consuming page is responsible for:

- Fetching and shaping capability data.
- Handling query errors and empty-state messaging outside the explorer.
- Maintaining the selected capability in URL or application state.
- Providing product screens and any associated data dependencies.
- Supplying marks that match the application's configured people and assistant identity.
- Localizing labels and user-facing copy.

If `items` is empty after loading completes, the component returns `null`. This allows the host to decide whether an empty capability collection should be hidden, replaced with an empty state, or treated as a data issue.

## Source Reference

The implementation source is maintained in the OpenFrame OSS Library repository:

- [`capability-explorer.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/capability-explorer.tsx)

The OpenFrame OSS Frontend consumes the published library artifact rather than publishing a local copy of these component definitions.
