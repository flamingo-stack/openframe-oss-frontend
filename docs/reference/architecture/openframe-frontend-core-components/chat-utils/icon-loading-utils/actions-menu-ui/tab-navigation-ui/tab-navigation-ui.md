# Tab Navigation Ui

The Tab Navigation Ui module provides a reusable tab bar for the OpenFrame frontend. It combines tab selection, optional URL synchronization, responsive overflow behavior, loading states, animated active indicators, progress presentation, accessibility metadata, and horizontal or vertical layouts.

The implementation is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The primary implementation is [`tab-navigation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/tab-navigation.tsx) in OpenFrame OSS Library.

## Module Role

Tab Navigation Ui is a presentation and interaction boundary between a host page and a set of tab panels:

- The host supplies an ordered list of tab descriptors.
- The module renders the tab controls and determines the active tab.
- Selection can be controlled by the host or synchronized with a URL query parameter.
- The optional render prop receives the active tab and a stale-state signal for deferred panel rendering.
- The visual strip remains responsive while heavy tab content is being swapped.

The module is intentionally generic. A tab can contain an icon, avatar, badge, status indicator, tooltip, sublabel, accent color, progress value, or a panel component reference. The host decides what each panel does with its shared props.

## Architecture Overview

```mermaid
flowchart TD
    HostPage["Host Page"] --> TabNavigation["Tab Navigation"]
    TabNavigation --> ModeSelect["Controlled Or URL Synced Mode"]
    ModeSelect --> TabNavigationBody["Tab Navigation Body"]
    TabNavigationBody --> TabBar["Tab Bar"]
    TabNavigationBody --> Skeleton["Tab Navigation Skeleton"]
    TabNavigationBody --> VerticalList["Vertical Tab List"]
    TabNavigationBody --> DeferredBody["Deferred Tab Body"]
    TabBar --> Buttons["Tab Buttons"]
    TabBar --> Underline["Measured Underline"]
    TabBar --> Overflow["Overflow Scroll And Edge Fades"]
    TabNavigationVariantProvider["Variant Provider"] --> TabNavigationBody
    UrlState["URL Query State"] --> TabNavigationBody
```

The public `TabNavigation` function selects the implementation path without invoking URL hooks for ordinary controlled tabs. This distinction lets pages that do not use URL synchronization remain compatible with prerendering and CDN delivery.

## Core Components

### Tab Navigation Variant Provider

`TabNavigationVariantProvider` supplies a default visual variant to descendant tab navigations through React context. A local `variant` prop always takes precedence over the provider.

Supported variants are:

- `default`: tabs touch, and the active tab is primarily marked by the underline.
- `admin`: tabs have a small gap, and active or hovered tabs receive an accent fade in addition to the underline.

A layout can mount the provider once when an entire section uses the same tab-bar appearance.

### Tab Navigation

`TabNavigation` is the public entry point. Its `urlSync` prop determines whether it renders the URL-aware path:

- When `urlSync` is disabled or omitted, the component uses the controlled `activeTab` and `onTabChange` contract.
- When `urlSync` is enabled, it reads and writes the configured query parameter.
- The URL-aware path calls the navigation shim's search-parameter hook only when needed.

### Tab Navigation Body

`TabNavigationBody` coordinates the module's state and rendering decisions. It resolves the variant, chooses the active tab, manages loading behavior, creates the tab-change callback, and defers the panel body independently of the tab strip.

It can render one of four visual paths:

1. A `VerticalTabList` when `orientation` is `vertical`.
2. An inert real tab bar when loading labels are static.
3. A skeleton tab bar when labels are still being read.
4. The interactive horizontal `TabBar` when data is ready.

The body render prop is invoked after the tab controls. Its first argument is the deferred active tab, and its second argument is `{ isStale }`.

### Tab Bar

`TabBar` is memoized independently from the body. It owns visual state that changes while users scroll or the browser re-measures the layout:

- Horizontal scroll position and edge-fade visibility.
- The active button reference.
- The measured underline position and width.
- Initial placement state that suppresses an unwanted entrance animation.
- Progress-line restart and animation state.

Separating the bar prevents a narrow-screen scroll event or a `ResizeObserver` update from re-rendering a potentially expensive panel beneath the bar.

### Tab Navigation Skeleton

`TabNavigationSkeleton` mirrors the loaded strip's geometry rather than showing generic blocks. It uses the same tab sizing, optional avatar, optional sublabel, alignment, variant gap, and bottom border so the layout does not jump when data arrives.

The skeleton count defaults to the number of supplied tabs, but hosts can provide `skeletonCount` when the tab list itself has not loaded yet. `skeletonAvatar` and `skeletonSublabel` allow the host to describe fields that are not yet available for inspection.

## Tab Data Model

A `TabItem` has the following principal fields:

| Field | Purpose |
| --- | --- |
| `id` | Stable identifier used for selection and optional URL synchronization. |
| `label` | Visible tab name. |
| `icon` | Optional SVG component used as the leading visual. |
| `avatar` | Optional leading React node, preferred over `icon`. |
| `component` | Optional panel component reference for host-managed rendering. |
| `indicator` | `success`, `warning`, or `error` status dot. |
| `badge` | Warning-style label appended to the tab and included in its accessible name. |
| `tooltip` | Description shown on hover or focus. |
| `sublabel` | Secondary explanatory line. |
| `progress` | Active-tab fraction from `0` to `1`, rendered as an underline progress line. |
| `accent` | CSS color used by the active icon and underline. |
| `href` | Vertical-navigation destination metadata for page-like tabs. |

The implementation clamps progress to the inclusive range from `0` to `1`. A missing progress value means the underline represents selection and spans the full active tab.

## Selection Modes

### Controlled Mode

Controlled mode is the legacy and simplest contract. The host owns the active tab:

```typescript
<TabNavigation
  tabs={tabs}
  activeTab={activeTab}
  onTabChange={setActiveTab}
>
  {(tabId, state) => renderPanel(tabId, state)}
</TabNavigation>
```

The component calls `onTabChange` when a button is selected. It does not read search parameters, change the browser URL, or manage an internal selected-tab state for the host.

### URL-Synchronized Mode

URL synchronization is enabled with `urlSync` set to `true` or to an options object:

```typescript
<TabNavigation
  tabs={tabs}
  urlSync={{ paramName: 'tab', replaceState: true }}
  defaultTab="overview"
>
  {(tabId, state) => renderPanel(tabId, state)}
</TabNavigation>
```

The options are:

- `paramName`: query parameter name, defaulting to `tab`.
- `replaceState`: uses replacement navigation by default. Set it to `false` to use push navigation.

The initial active tab is the valid URL value when one exists. Otherwise, the component uses `defaultTab`, then the first tab, then an empty string.

A click updates the internal active tab immediately. The URL write occurs inside `startTransition`, uses `scroll: false`, and records the requested tab in an in-flight queue. That queue prevents a stale search-parameter render from undoing a click before router navigation lands.

External URL changes, including back navigation, forward navigation, redirects, and links elsewhere on the page, take precedence over pending local writes. Invalid URL values fall back to the configured default or the first available tab.

## Selection And Rendering Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Bar as Tab Bar
    participant Body as Tab Navigation Body
    participant Router as Router
    participant URL as URL State
    participant Panel as Panel Render Prop
    User->>Bar: Click tab
    Bar->>Body: Request tab change
    Body->>Body: Update active tab urgently
    Body->>Router: Schedule query navigation
    Body->>Panel: Defer panel swap
    Router->>URL: Replace or push query parameter
    URL->>Body: Report committed URL state
    Body->>Panel: Render deferred tab body
    Panel-->>Body: Mark stale while waiting when needed
```

## Deferred Panel Updates

The tab controls and tab body intentionally have different responsiveness characteristics:

- The bar follows a click immediately so the underline and active styling feel responsive.
- The body uses `useDeferredValue`, allowing React to keep the previous panel visible while a newly selected panel suspends or performs expensive work.
- `isStale` is true while the active control has moved but the deferred body still uses the previous tab.

Hosts should use `isStale` to dim the old panel, display a pending hint, or otherwise communicate that the body is catching up. Expensive panel rendering should be isolated behind memoized components because the render prop can run for both the old and new tab during the transition.

## Indicator And Progress Behavior

### Selection Underline

The active underline is one absolutely positioned element inside the scroll container. Its position is measured from the active button's `offsetLeft` and `offsetWidth` rather than inferred from label text or CSS widths.

This design supports:

- Natural-width tabs with different labels.
- Stretched tabs with equal widths.
- Scrollable tab rows.
- Correct placement after a resize or font load.
- Smooth translation and width animation after the first placement.

The first measured placement does not animate. This avoids an underline visibly traveling from the left edge when a deep link opens a later tab.

### Progress Underline

When the active tab has a numeric `progress`, the underline becomes a linear progress line:

- It starts at the beginning of the active tab.
- Its width is the active tab width multiplied by the clamped progress value.
- A newly selected tab starts empty and then grows.
- A reset to a smaller value starts a new empty run.
- The duration is controlled by `progressTransitionMs`, which defaults to `200` milliseconds.
- A progress value of `0` has no transition duration.

This supports timed demonstrations and auto-advancing tab strips without confusing progress animation with tab-to-tab selection animation.

## Overflow And Scrolling

The horizontal strip uses an overflow container with hidden scrollbars. It supports:

- Native trackpad horizontal gestures.
- Shift-wheel scrolling.
- Vertical mouse-wheel translation into horizontal movement when horizontal overflow exists.
- Edge fades that appear only when more content exists in that direction.
- Forced left or right gradients through `showLeftGradient` and `showRightGradient`.
- A configurable gradient color through `shadowClassName`.

Wheel events are consumed only while the strip can scroll in the requested direction. At either edge, the event is allowed to bubble so normal page scrolling continues. Pinch-zoom and native horizontal wheel gestures are left untouched.

When the active tab changes, the strip nudges only the tab container far enough to reveal the active button. The initial reveal is instant, while later reveals use smooth scrolling. The page itself is not moved.

## Loading Behavior

Loading is enabled by the explicit `loading` prop or by the surrounding loading scope. The behavior depends on whether labels are static:

- With `staticLabels: false`, the module renders `TabNavigationSkeleton` and marks loaded tab items with `data-loading-item` when the strip is interactive.
- With `staticLabels: true`, the actual tab labels remain visible but the strip is wrapped as inert and its click handler is replaced by `LOADING_NOOP`.
- For vertical navigation, loading is passed to `VerticalTabList` along with row skeleton configuration.

Use static labels only when the labels are configuration or otherwise known not to depend on loading data. Use the skeleton path when labels, avatars, or sublabels come from an asynchronous read.

## Horizontal And Vertical Layouts

The default `horizontal` orientation renders the measured, scrollable tab strip described above. It accepts the full horizontal visual feature set, including variants, badges, tooltips, stretch behavior, progress, and accent colors.

The `vertical` orientation delegates row layout and vertical-specific behavior to `VerticalTabList`. Relevant props include:

- `label`: accessible name for the list.
- `panelId`: identifier of the associated panel.
- `autoAdvance`: scenario-player behavior for automatic progression.
- `skeletonRowAvatar`: placeholder visual for row avatars.
- `href`: per-tab page destination metadata.

Use vertical orientation when tab labels are sentence-like or when each tab represents a page beside a panel rather than a compact horizontal choice.

## Accessibility Behavior

The module supports accessible interaction through several mechanisms:

- Each tab is rendered as a button with `type="button"`.
- A badge is folded into the button's accessible label as `Label (Badge)` while the visual badge is hidden from assistive technology.
- Tooltips are attached to the tab trigger and appear on hover or focus.
- Decorative underline and loading visuals are marked as hidden from assistive technology.
- The vertical implementation receives the panel identifier and list label needed to associate navigation with content.
- The `inert` loading path prevents static tabs from receiving interaction while their labels remain visible.

Hosts remain responsible for rendering panel content with appropriate headings, landmark structure, and any additional `aria` relationships required by the surrounding page.

## Component Interaction Details

```mermaid
flowchart LR
    TabItems["Tab Items"] --> ResolveActive["Resolve Active Tab"]
    Controlled["Controlled Props"] --> ResolveActive
    Query["Query Parameter"] --> ResolveActive
    ResolveActive --> RenderBar["Render Tab Bar"]
    ResolveActive --> RenderBody["Render Deferred Body"]
    RenderBar --> Measure["Measure Active Button"]
    Measure --> Indicator["Move Underline"]
    RenderBar --> Scroll["Observe Scroll And Resize"]
    Scroll --> Fades["Update Edge Fades"]
    RenderBody --> Stale["Expose Is Stale"]
    Stale --> HostPanel["Host Panel"]
```

The active-tab resolution and body rendering are coordinated by `TabNavigationBody`, while measurement and scroll state remain encapsulated by the memoized `TabBar`.

## API Configuration Summary

The most important `TabNavigation` props are grouped below.

### Selection And Content

- `tabs`: ordered `TabItem` descriptors.
- `activeTab`: selected tab in controlled mode.
- `onTabChange`: controlled-mode selection callback.
- `defaultTab`: fallback for URL mode.
- `children`: render prop for the tab body.

### URL Synchronization

- `urlSync`: boolean or `TabNavigationUrlSyncOptions`.
- `paramName`: query parameter name inside the options object.
- `replaceState`: replacement versus push navigation inside the options object.

### Presentation

- `variant`: `default` or `admin`.
- `orientation`: `horizontal` or `vertical`.
- `stretchTabs`: equal-width tab layout.
- `tabAlign`: `center` or `start`.
- `progressTransitionMs`: progress-line duration.
- `className`: outer strip or vertical-list class name.
- `shadowClassName`: edge-fade color class.
- `showLeftGradient` and `showRightGradient`: forced edge fades.

### Loading

- `loading`: explicit loading state.
- `staticLabels`: keep configured labels visible while inert.
- `skeletonCount`: number of horizontal skeleton tabs.
- `skeletonAvatar`: whether horizontal skeleton tabs include avatars.
- `skeletonSublabel`: whether horizontal skeleton tabs include second lines.
- `skeletonRowAvatar`: vertical-row avatar placeholder.

## Usage Guidance

### Use Controlled Mode When

- The tab state is local to a component.
- The selected tab should not be shareable or bookmarkable.
- The page does not need back and forward navigation between tabs.
- Avoiding URL-driven rerenders is desirable.

### Use URL Synchronization When

- A tab should be deep-linkable.
- Back and forward navigation should restore tab selection.
- A page may be opened from another link with a selected tab.
- The query parameter is part of the page's useful state.

### Use Deferred Body State Carefully

- Treat `isStale` as a real UI state, not merely an implementation detail.
- Keep expensive panels memoized.
- Do not assume the render prop runs only once per click.
- Ensure the body can tolerate the previous panel remaining visible while the new panel loads.

### Avoid Invalid Tab Identifiers

Every active tab should correspond to a current `TabItem.id`. In URL mode, invalid values are safely replaced with the default or first tab, but stable identifiers are still required for predictable links and browser history.

## Runtime Dependencies

The implementation assembles several capabilities from OpenFrame Frontend Core:

- Next navigation shims for pathname, router, and search parameters.
- The shared `cn` utility for class composition.
- Unified loading primitives for skeletons and loading scopes.
- The shared `Button` and button-kind styles for tab semantics and visual consistency.
- `Tag` for warning-style tab badges.
- Tooltip primitives for focus and hover descriptions.
- `VerticalTabList` for the vertical orientation.
- React context, state, effects, refs, memoization, deferred values, and transitions for coordination and performance.

At the repository level, the dependency is pinned to the OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core` version `0.0.1124` through the package preview URL recorded for OpenFrame OSS Frontend.

## Operational Invariants

The following invariants are important when changing the module:

1. URL hooks must remain isolated to the URL-synchronized implementation path.
2. The tab bar must remain independently memoized so scroll and resize updates do not re-render heavy bodies.
3. The active underline must collapse when no active button exists.
4. Initial indicator placement must not animate.
5. URL writes must preserve the existing query parameters and must not scroll the page.
6. A pending local URL write must not be mistaken for an external URL edit.
7. Loading tabs must not be interactive when static labels are rendered as inert content.
8. Progress lines must restart from zero when a run changes tabs or moves backward.
9. Active-tab reveal must scroll the tab strip rather than the document.
10. Motion-reduction styles must disable indicator transitions where supported.

## Summary

Tab Navigation Ui is a stateful but reusable navigation primitive. It keeps selection feedback fast, makes slow panel transitions explicit, preserves reading position during URL navigation, and adapts the same tab model to responsive horizontal strips or vertical page-like navigation. Its most important design boundary is the separation between the memoized visual bar and the deferred content body: the bar owns interaction and layout feedback, while the host retains ownership of panel rendering and data concerns.
