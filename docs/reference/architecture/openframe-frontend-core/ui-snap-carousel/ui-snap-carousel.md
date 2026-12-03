# Ui Snap Carousel

The Ui Snap Carousel module provides a reusable, client-side React carousel for horizontally arranged content. It combines native horizontal scrolling with CSS scroll snapping, optional autoplay, keyboard and pointer interaction holds, slide indicators, an accessible position counter, and previous or next controls.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by this repository's web application. Its implementation is maintained in [snap-carousel.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/snap-carousel.tsx).

## Purpose And Scope

Ui Snap Carousel is intentionally presentation-focused:

- It accepts an immutable collection of items and delegates slide rendering to the host through `renderItem`.
- It owns the scroll track, current-slide calculation, looping navigation, autoplay timing, and controls.
- It does not fetch data, persist carousel state, or define the visual content of a slide.
- It returns no markup when the supplied item collection is empty.
- It exposes `SnapCarouselSlide` and `SnapCarouselControls` separately so loading forms and specialized compositions can reuse the carousel's structural conventions.

## Architecture Overview

The module is a small composition of a generic carousel, a slide wrapper, and a controls row. Runtime behavior is supported by shared library hooks and UI primitives.

```mermaid
flowchart LR
    Host["Host Application"] --> Carousel["SnapCarousel"]
    Carousel --> Track["Native Scroll Track"]
    Carousel --> Slide["SnapCarouselSlide"]
    Carousel --> Controls["SnapCarouselControls"]
    Carousel --> Auto["useAutoplay"]
    Carousel --> View["useInView"]
    Carousel --> Timer["useResumableTimeout"]
    Controls --> Arrow["StepArrowButton"]
    Controls --> Skeleton["TextLineSkeleton"]
    Carousel --> Utility["cn Utility"]
```

The component is a runtime part of the frontend library rather than an application-specific data feature. Consumers provide content, labels, and optional sizing classes; the module supplies consistent interaction and accessibility behavior.

## Component Relationships

### Snap Carousel

`SnapCarousel<T>` is the main generic component. It maintains the active index and connects the scroll track to navigation and autoplay.

Its responsibilities are:

1. Measure one slide and the configured track gap to calculate a slide step.
2. Scroll the track smoothly when an arrow, autoplay cycle, or `focusIndex` change requests navigation.
3. Derive the active slide from the track's horizontal scroll position.
4. Loop from the first slide to the last and from the last slide to the first.
5. Start, pause, resume, or reset autoplay according to viewport visibility and user interaction.
6. Render each item through `SnapCarouselSlide`.
7. Render the indicators, counter, and arrows through `SnapCarouselControls`.

### Snap Carousel Slide

`SnapCarouselSlide` is the structural wrapper for one item. It:

- Uses `role="group"` and `aria-roledescription="slide"`.
- Applies non-growing flex behavior and `snap-start` so each slide aligns with the track.
- Accepts a host-provided `className`, normally used to define slide width such as `basis-[300px]`.
- Adds an `aria-label` supplied by the parent in the form `position / count`.
- Marks the active slide with `aria-current="true"`.
- Optionally marks the slide with `data-loading-item` when `readItem` is enabled.

The neighbouring slides are not hidden from assistive technology. This is deliberate: multiple slides can be visible at once, and links or controls in those slides must remain reachable.

### Snap Carousel Controls

`SnapCarouselControls` renders the row beneath the track:

- One indicator dot per slide.
- A position counter such as `2 / 5`.
- A previous arrow.
- A next arrow.
- An optional progress fill inside the active indicator while autoplay is visible.

When the loading scope is active, or when `loading` is explicitly true, the row becomes inert and is hidden from the accessibility tree. The position counter is replaced with `TextLineSkeleton`; the dots and arrows remain visually present but are not interactive.

## Data And Control Flow

The carousel has two related state paths. Scrolling is the source of truth for the visible position, while autoplay schedules a future scroll operation.

```mermaid
flowchart TD
    Items["Items And Render Function"] --> Render["Render Slides"]
    Render --> Track["Horizontal Scroll Track"]
    Gesture["Swipe Or Track Scroll"] --> Track
    Arrow["Previous Or Next Arrow"] --> Request["Navigation Request"]
    Focus["focusIndex Change"] --> Request
    Timer["Elapsed Autoplay Interval"] --> Request
    Request --> Scroll["Smooth scrollTo"]
    Scroll --> Track
    Track --> Measure["Read scrollLeft And Geometry"]
    Measure --> Active["Set Active Index"]
    Active --> Indicators["Dots And Counter"]
    Active --> Restart["Reset Resumable Wait"]
    Restart --> Timer
```

### Measuring A Slide Step

The track uses a fixed gap of `12` pixels, exported as `SNAP_CAROUSEL_GAP_PX`. The navigation step is calculated as:

`first slide width + 12 pixels`

This measurement is taken from the first rendered track child. If the track or first slide is unavailable, navigation safely does nothing until geometry exists.

### Determining The Active Slide

On every track scroll, the component calculates the nearest slide index from `scrollLeft / slideStep`. At the physical end of the track, it explicitly selects the final item. This handles layouts where several slides fit in the viewport and the last slide's ideal offset cannot be placed at the left edge.

### External Focus Requests

`focusIndex` is not continuously synchronized with the carousel. A change to `focusIndex` causes one navigation request. The request is held through a ref so that later item additions do not unexpectedly move the visitor back to an earlier slide.

## Autoplay Behavior

Autoplay is enabled when `autoAdvanceMs` is greater than zero and there is more than one item. The default interval is `5000` milliseconds. Setting `autoAdvanceMs` to `0` disables automatic advancement.

The component uses `useAutoplay(inView)` and passes the outer element's hold handlers to the carousel container. According to the implementation, autoplay advances only when the carousel is sufficiently visible, the browser tab is active, the user is not holding the carousel, and reduced motion does not prevent motion. A pointer or touch hold and keyboard interaction pause the wait without requiring a separate pause button.

`useResumableTimeout` tracks how much of the current interval has elapsed:

- A new active index receives a complete interval.
- Moving by an arrow or swipe therefore gives the newly selected slide a full wait.
- Visibility changes, tab changes, and interaction holds pause the existing wait rather than restarting it.
- When the interval completes, the component advances to the next slide and wraps to the first slide after the last.

When reduced motion is preferred, the carousel can still advance if the autoplay hook permits it, but the progress fill is not shown. The controls instead use a normal active dot.

```mermaid
stateDiagram-v2
    [*] --> Waiting
    Waiting --> Playing: Visible and eligible
    Playing --> Paused: Hold, hidden, tab inactive, or hook pause
    Paused --> Playing: Eligibility restored
    Playing --> Navigating: Interval elapsed
    Navigating --> Waiting: New index and full interval
    Waiting --> ManualNavigation: Arrow or swipe
    ManualNavigation --> Waiting: New index and full interval
```

## Accessibility Model

Ui Snap Carousel includes several accessibility signals:

- The track is a `group` with `aria-roledescription="carousel"` and the required accessible `label`.
- Each slide is a `group` with `aria-roledescription="slide"` and a positional label.
- The active slide receives `aria-current="true"`.
- The counter uses `aria-live="polite"` by default so manual position changes can be announced.
- The counter's live announcement is disabled while autoplay is actively playing to avoid repeated announcements during automatic movement.
- Previous and next controls receive configurable labels, defaulting to `Previous` and `Next`.
- Controls are disabled when the carousel is loading or has fewer than two slides.
- Slides are not marked `aria-hidden`, preserving access to content in neighbouring visible slides.
- The loading controls use `aria-hidden` and `inert` together so a loading presentation cannot be operated or announced as live controls.

Consumers should provide a meaningful `label`, localized arrow labels where appropriate, and accessible content inside each rendered slide.

## Public API

### Snap Carousel Props

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `readonly T[]` | Required | Items to display. |
| `renderItem` | `(item: T, index: number) => ReactNode` | Required | Produces the content for each slide. |
| `getKey` | `(item: T, index: number) => string \| number` | Index key | Provides stable keys for rendered slides. |
| `label` | `string` | Required | Accessible name for the carousel. |
| `autoAdvanceMs` | `number` | `5000` | Autoplay interval in milliseconds. `0` disables autoplay. |
| `slideClassName` | `string` | `basis-[300px]` | Classes controlling the width and styling of each slide. |
| `prevLabel` | `string` | `Previous` | Accessible label for the previous control. |
| `nextLabel` | `string` | `Next` | Accessible label for the next control. |
| `focusIndex` | `number` | Undefined | Requests a track movement when this value changes. |
| `readItems` | `boolean` | `false` | Adds loading-list markers to slides. |
| `className` | `string` | Undefined | Classes for the outer carousel wrapper. |

### Snap Carousel Controls Props

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `count` | `number` | Required | Number of slides and indicator dots. |
| `index` | `number` | `0` | Active slide index. |
| `prevLabel` | `string` | `Previous` | Accessible previous-control label. |
| `nextLabel` | `string` | `Next` | Accessible next-control label. |
| `onPrevious` | `() => void` | Undefined | Callback for the previous control. |
| `onNext` | `() => void` | Undefined | Callback for the next control. |
| `wait` | `{ durationMs: number; ranMs: number; running: boolean } \| null` | `null` | Autoplay progress information for the active dot. |
| `announce` | `boolean` | `true` | Enables the polite live region on the counter. |
| `loading` | `boolean` | `false` | Renders an inert loading form. |
| `className` | `string` | Undefined | Additional controls-row classes. |

### Snap Carousel Slide Props

`SnapCarouselSlide` accepts a `className`, a `children` node, optional `readItem`, and the supported slide accessibility attributes `aria-label` and `aria-current`. The component fixes the structural classes needed for a scroll-snap slide and merges host styles with `cn`.

### Exported Layout Constant

`SNAP_CAROUSEL_GAP_PX` is exported with the value `12`. It can be used by host loading layouts or related geometry calculations that must match the carousel track.

## Integration Example

The host supplies domain data and keeps the slide content independent from carousel behavior.

```tsx
import { SnapCarousel } from '@flamingo-stack/openframe-frontend-core';

type Announcement = {
  id: string;
  title: string;
  summary: string;
};

export function AnnouncementCarousel({ items }: { items: readonly Announcement[] }) {
  return (
    <SnapCarousel
      items={items}
      label="Announcements"
      getKey={(item) => item.id}
      renderItem={(item) => (
        <article>
          <h3>{item.title}</h3>
          <p>{item.summary}</p>
        </article>
      )}
      slideClassName="basis-[300px]"
      prevLabel="Previous announcement"
      nextLabel="Next announcement"
    />
  );
}
```

The example demonstrates the required contract only. The host remains responsible for the content's semantics, loading state, links, media, and visual treatment.

## Loading State Composition

The module supports loading layouts that preserve the loaded carousel's shape. Set `readItems` when the slides represent a single list of data and use `SnapCarouselControls` with `loading` or within an active loading scope.

The loaded and loading structures should use the same track gap and slide width. This prevents layout shifts when data replaces placeholders. `SnapCarouselControls` deliberately retains the dots and arrow geometry while replacing the readable position counter with a skeleton.

The implementation also exports `SNAP_CAROUSEL_TRACK_CLASS`, allowing a host loading form to reuse the same track classes. The controls-row class is internal; use the public controls component rather than depending on that implementation detail.

## Navigation And Looping Details

### Previous Navigation

The previous control wraps from the first slide to the last. When the track is already at its physical end, the implementation accounts for the difference between the logical final index and the last scrollable offset before stepping backward. This prevents the first backward action from appearing to do nothing when multiple slides are visible.

### Next Navigation

The next control increments the active index and wraps from the final item to the first item. Autoplay uses the same looping rule as the next control.

### Empty And Single-Item Collections

An empty collection renders nothing. A single-item collection renders the slide and controls row, but the arrow controls are disabled and autoplay cannot start because automatic movement requires more than one item.

## Styling And Layout Contracts

The carousel relies on these layout conventions:

- `SNAP_CAROUSEL_TRACK_CLASS` creates a horizontal, hidden-scrollbar, mandatory snap track.
- Each slide is non-growing and begins at a snap point.
- The track gap is fixed at `12` pixels.
- `slideClassName` determines the visible width of each slide. The default is a `300` pixel basis.
- The controls row reserves its height through the arrow controls and uses a small top margin.
- Motion-reduction behavior is applied to indicator transitions and autoplay progress presentation.

Avoid changing the slide width without considering the first-child measurement used for navigation. Responsive width classes are supported, but the track should be allowed to settle before issuing programmatic navigation.

## Dependency Responsibilities

| Dependency | Responsibility In Ui Snap Carousel |
| --- | --- |
| `useAutoplay` | Determines whether autoplay is eligible and provides interaction hold behavior and reduced-motion state. |
| `useInView` | Reports whether the carousel is sufficiently visible in the viewport. |
| `useResumableTimeout` | Tracks an interval that pauses and resumes without losing elapsed progress. |
| `cn` | Merges fixed and host-provided class names. |
| `TextLineSkeleton` | Represents the counter while loading. |
| `useLoadingScope` | Connects the controls to an ambient loading state. |
| `StepArrowButton` | Provides the previous and next arrow controls. |

These dependencies are imported from the same frontend core library. The carousel does not directly depend on application APIs, GraphQL, NATS, or domain stores.

## Maintenance Guidance

When changing this module, preserve the following invariants:

1. Keep the track and slide geometry synchronized with `SNAP_CAROUSEL_GAP_PX`.
2. Keep active-index updates tied to actual track scrolling so swipes and programmatic navigation behave consistently.
3. Do not hide neighbouring slides from assistive technology because they may contain focusable content.
4. Reset autoplay only when the active index changes; pauses caused by visibility or user interaction must remain resumable.
5. Keep autoplay progress keyed by the active index so each new slide starts with an empty progress indicator.
6. Preserve inert loading controls and the skeleton counter when loading behavior changes.
7. Use stable item keys when item identity is available, especially if content can be added or reordered.
8. Keep the component client-side because it uses React state, effects, refs, browser scrolling, animation frames, and viewport observation.

## Source Reference

The authoritative implementation and inline behavioral documentation are in [openframe-oss-lib's snap-carousel.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/snap-carousel.tsx). This repository consumes the component through the pinned `@flamingo-stack/openframe-frontend-core` artifact rather than defining a local duplicate.
