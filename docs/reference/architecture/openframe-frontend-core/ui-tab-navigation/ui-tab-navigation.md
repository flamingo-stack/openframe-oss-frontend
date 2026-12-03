# Ui Tab Navigation

The Ui Tab Navigation module provides a reusable tab strip for OpenFrame applications. It renders responsive, horizontally scrollable tabs, keeps the active indicator aligned with variable-width tabs, supports loading states, and can optionally synchronize the selected tab with a URL query parameter.

The module is consumed from the `@flamingo-stack/openframe-frontend-core` artifact. Its implementation is maintained in the [OpenFrame Frontend Core tab-navigation source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/tab-navigation.tsx).

## Module Scope

The core exported concepts are:

- `TabNavigationVariantProvider`, which supplies a default visual variant to descendant tab strips.
- `TabNavigationUrlSyncOptions`, which describes query-parameter synchronization behavior.
- `TabNavigation`, the main tab-strip component exported by the same implementation file.
- `TabItem`, the tab data contract used by the strip.
- `getTabById` and `getTabComponent`, small lookup helpers for tab-driven content.

The implementation is library code assembled by this frontend rather than application-specific route code. Applications provide the tab definitions, selected-tab state or URL-sync configuration, and the body rendered for the active tab.

## Architectural Overview

Ui Tab Navigation separates the visual strip from selection and body orchestration. `TabNavigation` chooses between URL-aware and ordinary rendering, `TabNavigationBody` resolves the active tab and loading behavior, and the memoized `TabBar` owns measurements and overflow interaction.

```mermaid
flowchart TD
    App["Application"] --> Navigation["TabNavigation"]
    Navigation --> Mode["Controlled or URL-synced mode"]
    Mode --> Body["TabNavigationBody"]
    Body --> Bar["Memoized TabBar"]
    Body --> Skeleton["TabNavigationSkeleton"]
    Body --> Content["Deferred tab body render prop"]
    Body --> Router["Router and search parameters"]
    Bar --> Buttons["Tab buttons"]
    Bar --> Indicator["Measured active underline"]
    Bar --> Overflow["Horizontal overflow and edge fades"]
    Body --> Helpers["getTabById and getTabComponent"]
```

### Dependency Roles

| Dependency area | Role in Ui Tab Navigation |
| --- | --- |
| Next navigation shims | Reads the pathname and query parameters and performs `push` or `replace` navigation when URL sync is enabled. |
| Button primitives | Supplies the tab button styling contract through the `tab` variant and shared button classes. |
| Loading scope | Allows an enclosing loading boundary to make the strip render its loading representation. |
| Unified skeleton primitives | Draws label, avatar, and sublabel placeholders with the same general dimensions as loaded tabs. |
| Tag primitive | Displays an optional warning-style badge after a tab label. |
| React context and hooks | Provides variant inheritance, measurement, deferred body rendering, and memoized event handling. |

## Tab Data Model

Each entry in `tabs` is a `TabItem` with an identifier and label. Optional fields control the tab's visual content and the associated panel.

| Field | Description |
| --- | --- |
| `id` | Stable identifier used for selection and, in URL-sync mode, as the query value. |
| `label` | Primary visible tab text. |
| `icon` | Optional SVG component shown before the label when no avatar is supplied. |
| `avatar` | Optional caller-rendered visual. It takes precedence over `icon` and is sized within the tab layout. |
| `component` | Optional component associated with the tab. The lookup helper returns it; the main component does not instantiate it automatically. |
| `indicator` | Optional `success`, `warning`, or `error` status dot. The dot is placed on the leading visual or inline before text-only labels. |
| `badge` | Optional badge text rendered after the label. It is also included in the tab's accessible name. |
| `sublabel` | Optional secondary text. It appears beside the label at wider content widths and below it at narrower widths. |
| `progress` | Optional value from `0` to `1` that changes the active underline into a progress line. Values are clamped before rendering. |
| `accent` | Optional CSS color used for the active tab's icon and underline. |

A tab list may contain heterogeneous panel components. The component field is intentionally broad because callers use both panels with required props and panels rendered without props. Application code that needs stronger typing should type its own tab collection and pass the required props through its own body-rendering layer.

## Rendering And Selection Modes

### Controlled Mode

Controlled mode is the default. The parent supplies `activeTab` and receives changes through `onTabChange`. This mode does not call `useSearchParams`, which keeps ordinary tab strips independent of URL query rendering and suitable for statically rendered or CDN-served pages.

```typescript
const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'activity', label: 'Activity' },
];

<TabNavigation
  tabs={tabs}
  activeTab={selectedTab}
  onTabChange={setSelectedTab}
>
  {(activeTab, state) => (
    <Panel tabId={activeTab} isStale={state.isStale} />
  )}
</TabNavigation>
```

The parent remains the source of truth for selection. An unknown controlled value causes the underline to collapse because there is no matching active button.

### URL-Synced Mode

Set `urlSync` to `true` or to an options object when a tab should be addressable and navigable through browser history. The default query parameter is `tab`, and updates use `replace` by default.

```typescript
<TabNavigation
  tabs={tabs}
  urlSync={{ paramName: 'section', replaceState: false }}
  defaultTab="overview"
>
  {(activeTab, state) => (
    <Panel tabId={activeTab} isStale={state.isStale} />
  )}
</TabNavigation>
```

URL-sync behavior is as follows:

1. A valid query value wins on initial render.
2. If the query value is absent or invalid, `defaultTab` is used; otherwise the first tab is used.
3. A click updates internal selection immediately so the tab bar responds without waiting for navigation.
4. The query parameter is written with `router.replace` by default or `router.push` when `replaceState` is `false`.
5. Query-only navigation uses `scroll: false`, preserving the page reading position.
6. Back, forward, redirects, and links that change the query externally update the selected tab.
7. In-flight writes are tracked so a stale query value arriving before a click's navigation does not move the selection backward.
8. If tabs load asynchronously, the active value is re-resolved when the tab list changes.

## Tab Body Transitions

The bar and the body intentionally use different timing. The selected tab button and underline update immediately, while the body uses `useDeferredValue` to continue showing the previous body until the new render is ready.

The render prop receives both the deferred tab ID and a state object:

```typescript
children?: (
  activeTab: string,
  state: { isStale: boolean },
) => React.ReactNode;
```

`isStale` is `true` when the bar has moved to a new tab but the deferred body still represents the previous tab. A body can use this signal to dim old content or show a pending treatment. Because the render prop runs during both the old and new passes, expensive body content should be isolated behind memoized components where appropriate.

```mermaid
sequenceDiagram
    participant User
    participant Bar as Tab Bar
    participant State as Selection State
    participant Body as Deferred Body
    participant Router
    User->>Bar: Click tab
    Bar->>State: Update active tab immediately
    State->>Bar: Move underline and active styles
    State->>Body: Defer panel change
    State->>Router: Start query navigation transition
    Body-->>User: Keep previous panel while new panel is pending
    Body-->>User: Render new panel when ready
```

## Visual Variants And Layout

`TabNavigationVariantProvider` supplies a default variant through React context. A `variant` prop on an individual strip takes precedence over the provider.

- `default`: tabs touch one another and the underline is the primary active-state marker.
- `admin`: tabs have a spacing gap, and active or hovered tabs receive an accent fade in addition to the underline.

```typescript
<TabNavigationVariantProvider variant="admin">
  <AdminTabs />
</TabNavigationVariantProvider>
```

The strip supports several layout controls:

- `stretchTabs` gives tabs equal flexible widths.
- `tabAlign="center"` centers content, while `tabAlign="start"` aligns it to the leading edge.
- `className` styles the outer frame.
- `shadowClassName` selects the gradient color used by overflow fades.
- `showLeftGradient` and `showRightGradient` force edge fades even when the strip does not currently overflow.
- `progressTransitionMs` controls the duration of forward progress-line animation and defaults to `200` milliseconds.

## Active Indicator And Progress

The active underline is one absolutely positioned element inside the scroll row. The bar measures the active button's `offsetLeft` and `offsetWidth` rather than deriving its geometry from label text. This supports natural-width tabs inside an overflow container and prevents the indicator from appearing under the wrong tab after fonts or layout dimensions change.

The implementation uses a layout effect for the first measurement so the initial paint places the underline under the selected tab. The first placement does not animate, which avoids a visible slide from the left when a deep link opens a later tab. Later ordinary tab changes animate the underline's transform, width, and opacity.

When the active tab has `progress`, the underline becomes a line that grows from the start of that tab. Progress is clamped to the inclusive range `0..1`:

- `0` produces an empty line.
- A value between `0` and `1` produces a proportional line.
- `1` fills the active tab.
- Selecting a different tab or moving progress backward restarts from an empty line over two animation frames.
- `accent` changes the line color; otherwise the platform accent is used.

## Overflow Scrolling

The tab row is horizontally scrollable and hides the scrollbar. The component supports native touch and trackpad scrolling, Shift+wheel behavior, and vertical mouse-wheel translation for mice that only report `deltaY`.

The wheel handler:

1. Leaves horizontal gestures and pinch-zoom events untouched.
2. Normalizes line- and page-based wheel deltas.
3. Consumes the event only while the row can scroll in that direction.
4. Allows the event to chain to page scrolling at either edge.

Edge fades are derived from the scroll position. A left fade appears when content exists to the left, and a right fade appears when content exists to the right. Resize observation recalculates both the fades and the underline measurement. The active tab is brought into view when selection changes; the first positioning is immediate, and later positioning uses smooth scrolling.

## Loading Behavior

The strip can be marked loading with `loading`, or it can inherit loading from an enclosing loading scope. There are two loading representations:

1. The default skeleton draws placeholder tabs using the requested count, avatar shape, and sublabel shape.
2. With `staticLabels`, the real tab strip is rendered inert while the body can continue to show its own loading state.

Relevant loading props are:

| Prop | Behavior |
| --- | --- |
| `loading` | Explicitly marks the strip as loading. |
| `staticLabels` | Keeps static labels visible but prevents interaction while loading. |
| `skeletonCount` | Overrides the number of skeleton tabs; otherwise the loaded tab count is used. |
| `skeletonAvatar` | States that loading tabs have leading avatars when the loaded list is not available yet. |
| `skeletonSublabel` | States that loading tabs have secondary lines when the loaded list is not available yet. |

Loaded, data-backed tabs receive loading-item markers for integration with the loading scope. Static labels omit those markers so configuration text does not get treated as fetched data.

## Accessibility And Interaction Details

The implementation contributes several accessibility behaviors:

- Tab controls are buttons with `type="button"`, avoiding accidental form submission.
- Badge text is included in the tab's accessible label as `Label (Badge)` while the visual badge itself is hidden from assistive technology.
- The loading skeleton is `aria-hidden`.
- Static labels shown during loading are inert and `aria-hidden`.
- The underline and edge fades are decorative and do not add accessible content.
- The active tab is kept visible when selection changes, including when selection originates from a deep link.

The component does not define the tab-panel semantics for the body render prop. Applications rendering a panel should supply the appropriate panel labeling and relationship semantics for their own UI structure.

## Performance Design

The implementation isolates frequently changing strip state from the body:

- `TabBar` is memoized, so scroll position, resize measurements, and edge-fade changes do not re-render the body render prop.
- The tab-change callback is kept stable and reads current navigation values from a ref, preventing query-parameter object identity from invalidating the memoized bar on every navigation.
- URL navigation runs in a transition, while the immediate active-tab update remains urgent.
- The body is deferred independently from the bar so a slow or suspending panel does not make the underline feel unresponsive.
- Indicator measurements retain their previous object when geometry is unchanged, reducing unnecessary placement updates.
- Font readiness triggers a final measurement because loaded web fonts can change tab widths without resizing the outer strip.

## Helper Functions

### `getTabById`

`getTabById(tabs, tabId)` returns the matching `TabItem` or `undefined`. It is useful when a panel needs the selected tab's metadata, such as its label, accent, or progress value.

### `getTabComponent`

`getTabComponent(tabs, tabId)` returns the selected tab's `component` or `null`. It is a lookup utility only; callers decide how to instantiate the returned component and which shared props to provide.

```typescript
const tab = getTabById(tabs, activeTab);
const TabComponent = getTabComponent(tabs, activeTab);

return TabComponent ? <TabComponent /> : <EmptyPanel label={tab?.label} />;
```

## Integration Guidance

When adding a new use of Ui Tab Navigation:

1. Give every tab a stable, unique `id`.
2. Keep IDs URL-safe when using URL synchronization.
3. Choose controlled mode for local view state and URL-sync mode for deep links or browser navigation.
4. Provide `defaultTab` when the tab list may be empty during an asynchronous load or when a specific fallback is required.
5. Pass `skeletonAvatar` and `skeletonSublabel` when the tab list is not available yet but its shape is known.
6. Use `staticLabels` only for labels that are configuration copy rather than fetched data.
7. Use `isStale` to make deferred body updates understandable to users.
8. Keep tab-panel rendering separate from the strip so panel-specific data and accessibility semantics remain with the consuming feature.
9. Avoid recreating expensive panel trees in the render prop; use memoized panel components where necessary.
10. Test deep links, back and forward navigation, asynchronous tab loading, narrow-screen overflow, and reduced-motion behavior.

## Operational Invariants

The following behaviors are central contracts of the module:

- A valid URL tab takes precedence over the fallback.
- A URL write never forces page scrolling.
- A click updates the visible tab bar before query navigation completes.
- A stale query value from an in-flight write cannot undo the latest click.
- An unknown active ID collapses the underline rather than leaving it under a previous tab.
- The first active-indicator placement is not animated.
- Progress lines begin empty when a run starts over.
- Overflow interaction moves the tab row without moving the page unless the row is already at the relevant edge.
- Loading representations preserve the approximate dimensions and layout of the loaded strip.
