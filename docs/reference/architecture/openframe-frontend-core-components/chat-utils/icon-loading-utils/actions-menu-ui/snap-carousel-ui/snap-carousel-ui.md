# Snap Carousel Ui

The Snap Carousel Ui module provides a client-side, generic React carousel for horizontally scrolling content. It combines native horizontal scrolling, CSS scroll snapping, responsive slide rendering, looping arrow controls, position indicators, accessible announcements, loading placeholders, and optional autoplay.

The module is implemented in the OpenFrame frontend core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact. The documented implementation is [`snap-carousel.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/snap-carousel.tsx).

## Module Scope

Snap Carousel Ui contains five public symbols and two exported layout constants:

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `SnapCarousel` | Generic React component | Owns the track, active index, scrolling, autoplay, and control composition. |
| `SnapCarouselSlide` | React component | Provides the semantic slide wrapper and optional loading-list marker. |
| `SnapCarouselControls` | React component | Renders position dots, the counter, and previous and next arrow buttons. |
| `SnapCarouselProps<T>` | TypeScript interface | Describes carousel data, rendering, navigation, autoplay, and accessibility options. |
| `SnapCarouselControlsProps` | TypeScript interface | Describes the standalone control-row contract. |
| `SNAP_CAROUSEL_GAP_PX` | Constant | Defines the 12-pixel gap used for both layout and index calculations. |
| `SNAP_CAROUSEL_TRACK_CLASS` | Constant | Defines the shared horizontal scroll and snap-track classes. |

The component is intentionally presentation-focused. It does not fetch data, own a data store, or impose a specific slide content type. The host supplies items and a `renderItem` function.

## Architecture Overview

Snap Carousel Ui is a thin orchestration layer over browser scrolling and shared frontend hooks. The carousel measures the first slide to calculate a logical step, while the browser performs the actual horizontal scrolling and snapping.

```mermaid
flowchart LR
    Host["Host application"] --> Carousel["SnapCarousel<T>"]
    Carousel --> Track["Native horizontal track"]
    Carousel --> Slides["SnapCarouselSlide items"]
    Carousel --> Controls["SnapCarouselControls"]
    Controls --> Arrows["StepArrowButton controls"]
    Carousel --> View["useInView"]
    Carousel --> Auto["useAutoplay"]
    Carousel --> Timer["useResumableTimeout"]
    Controls --> Loading["useLoadingScope and skeleton"]
```

### External Source And Ownership

The implementation belongs to `openframe-oss-lib`, not to an application-local module. The frontend application receives the component from the pinned frontend-core package. Changes to behavior, public props, layout constants, or accessibility semantics should therefore be reviewed as library API changes.

The implementation imports these shared library capabilities:

- `useAutoplay` determines whether automatic movement is allowed based on visibility, tab state, user holds, and reduced-motion preferences.
- `useInView` reports when at least half of the carousel is visible.
- `useResumableTimeout` tracks elapsed autoplay time and pauses without losing progress.
- `useLoadingScope` makes controls inert when their surrounding page is loading.
- `StepArrowButton` supplies the previous and next button presentation and interaction.
- `TextLineSkeleton` supplies the loading form of the counter.
- `cn` combines host classes with the module's required classes.

## Component Relationships

`SnapCarousel` owns state and behavior, while the two presentational pieces expose the semantic structure used by assistive technology and loading states.

```mermaid
classDiagram
    class SnapCarousel~T~ {
        +items: readonly T[]
        +renderItem(item, index): ReactNode
        +label: string
        +autoAdvanceMs: number
        +focusIndex: number
        +readItems: boolean
        -index: number
        -goTo(next): void
        -goBack(): void
        -goNext(): void
        -onScroll(): void
    }
    class SnapCarouselSlide {
        +className?: string
        +readItem?: boolean
        +children: ReactNode
        +aria-label?: string
        +aria-current?: true
    }
    class SnapCarouselControls {
        +count: number
        +index?: number
        +wait?: WaitState
        +loading?: boolean
        +onPrevious?: void
        +onNext?: void
    }
    SnapCarousel --> SnapCarouselSlide : renders one per item
    SnapCarousel --> SnapCarouselControls : supplies state and callbacks
```

## Rendering Model

A non-empty carousel renders three layers:

1. An outer wrapper that receives the autoplay hold handlers.
2. A scrollable track with `role="group"`, `aria-roledescription="carousel"`, and the supplied accessible label.
3. A control row containing dots, a counter, and arrow buttons.

Every item is wrapped in `SnapCarouselSlide`. The slide uses `shrink-0`, `grow-0`, and `snap-start`, so each rendered item remains a discrete snap target. The default slide width is `basis-[300px]`, although the host can replace it with `slideClassName`.

```mermaid
flowchart TD
    Outer["Outer wrapper"] --> Track["Scrollable snap track"]
    Track --> SlideOne["Slide 1"]
    Track --> SlideTwo["Slide 2"]
    Track --> SlideMany["Additional slides"]
    Outer --> ControlRow["Control row"]
    ControlRow --> Dots["Position dots"]
    ControlRow --> Counter["Accessible position counter"]
    ControlRow --> Previous["Previous arrow"]
    ControlRow --> Next["Next arrow"]
```

When `items` is empty, `SnapCarousel` returns `null`. This prevents an empty track and control row from occupying layout space.

## Public API

### Snap Carousel Props

`SnapCarousel` is generic over the item type, allowing callers to retain typed data while keeping visual rendering in the host.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `readonly T[]` | Required | Items to render as slides. |
| `renderItem` | `(item: T, index: number) => ReactNode` | Required | Produces the contents of each slide. |
| `getKey` | `(item: T, index: number) => string \| number` | Index key | Supplies stable keys when item identity is available. |
| `label` | `string` | Required | Accessible name for the carousel group. |
| `autoAdvanceMs` | `number` | `5000` | Delay before advancing. A value of `0` disables autoplay. |
| `slideClassName` | `string` | `basis-[300px]` | Classes controlling each slide's width and presentation. |
| `prevLabel` | `string` | `Previous` | Accessible label for the previous button. |
| `nextLabel` | `string` | `Next` | Accessible label for the next button. |
| `focusIndex` | `number` | Unset | Scrolls to a non-negative index when this value changes. |
| `readItems` | `boolean` | `false` | Marks every slide as an item in one loading/read list. |
| `className` | `string` | Unset | Additional classes on the outer wrapper. |

The `focusIndex` prop is change-driven. It does not continuously control the active slide, and incoming items do not pull the visitor back to an earlier focus target.

### Snap Carousel Slide

`SnapCarouselSlide` accepts `children`, an optional `className`, and the accessibility attributes `aria-label` and `aria-current`. It renders a `div` with:

- `role="group"` and `aria-roledescription="slide"`;
- `shrink-0`, `grow-0`, and `snap-start` layout classes;
- a nested `min-w-0 flex-1` content wrapper;
- `data-loading-item` when `readItem` is true.

Slides are not marked `aria-hidden`. Neighboring slides can be partially visible, and links or other controls inside them must remain reachable by keyboard and pointer input.

### Snap Carousel Controls

`SnapCarouselControls` can be used independently when a host needs the same control-row behavior around a custom track.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `count` | `number` | Required | Number of slides and dots. |
| `index` | `number` | `0` | Active slide index. |
| `prevLabel` | `string` | `Previous` | Previous-button label. |
| `nextLabel` | `string` | `Next` | Next-button label. |
| `onPrevious` | `() => void` | Unset | Previous action. |
| `onNext` | `() => void` | Unset | Next action. |
| `wait` | `{ durationMs, ranMs, running } \| null` | `null` | Autoplay progress used to fill the active dot. |
| `announce` | `boolean` | `true` | Controls whether the counter uses `aria-live="polite"`. |
| `loading` | `boolean` | `false` | Forces an inert loading row and skeleton counter. |
| `className` | `string` | Unset | Additional control-row classes. |

The control buttons are disabled when loading or when `count < 2`. The controls still display the static dots and arrows in loading mode, but the row receives `aria-hidden` and `inert`, and the counter becomes a `TextLineSkeleton`.

## Navigation And Indexing

The carousel maintains a zero-based `index`. The visible counter converts it to one-based text, such as `2 / 5`.

The track step is calculated as:

```text
slide step = first slide offsetWidth + 12 pixels
```

`goTo` clamps requested indexes to the valid range and calls `scrollTo` with smooth behavior. The scroll handler rounds the track's horizontal offset divided by that step. If the track reaches its maximum scroll position, the handler explicitly reports the last item. This matters when several slides fit in the viewport: the final scroll position may show multiple slides even though the last slide is not aligned to the left edge.

```mermaid
flowchart TD
    Action["Arrow, focus, or autoplay action"] --> ReadTrack["Read track and first slide"]
    ReadTrack --> HasStep{{"Step available?"}}
    HasStep -->|"No"| Ignore["Do nothing"]
    HasStep -->|"Yes"| Clamp["Clamp target to valid index"]
    Clamp --> Scroll["Smooth scroll to target step"]
    Scroll --> ScrollEvent["Browser emits scroll event"]
    ScrollEvent --> EndCheck{{"At maximum scroll?"}}
    EndCheck -->|"Yes"| Last["Set index to last item"]
    EndCheck -->|"No"| Round["Round scroll offset to step"]
    Last --> Controls["Update dots and counter"]
    Round --> Controls
```

Arrow navigation loops:

- Previous from the first item moves to the last item.
- Next from the last item moves to the first item.
- Previous navigation accounts for the special end-of-track case, where the active index is the last item but the scroll offset is limited by the viewport.

## Autoplay Lifecycle

Autoplay is enabled only when all of the following are true:

- `autoAdvanceMs` is greater than zero;
- there is more than one item;
- `useAutoplay` reports that playback is allowed;
- reduced motion has not disabled the visible progress treatment.

`useInView` uses a threshold of `0.5`, so the carousel must be at least half visible before it is considered in view. `useAutoplay` also supplies hold handlers to the outer wrapper. Holding a pointer or touch interaction, or focusing within the carousel with the keyboard, pauses playback according to the shared autoplay policy.

The timeout resets whenever `index` changes. Therefore, a swipe or arrow action starts a complete new interval rather than inheriting the previous slide's elapsed time. When visibility, tab focus, or a hold interrupts playback, `useResumableTimeout` preserves the elapsed duration and resumes from that point.

```mermaid
stateDiagram-v2
    [*] --> Waiting
    Waiting --> Playing: In view, tab visible, no hold, motion allowed
    Playing --> Paused: Out of view or interaction hold
    Paused --> Playing: Autoplay conditions restored
    Playing --> Advancing: Interval elapsed
    Advancing --> Waiting: Scroll to next or first item
    Waiting --> Disabled: One item or autoAdvanceMs is zero
    Disabled --> [*]
```

The active dot displays a fill animation while autoplay is running. `DotFill` starts from `ranMs / durationMs`, then transitions to full over the remaining interval. A new index remounts the fill so the next slide starts empty. When autoplay is paused, the fill remains at its current position rather than resetting.

## Accessibility Behavior

The module treats accessibility as part of the component contract:

- The track has an accessible group name from `label`.
- The track uses `aria-roledescription="carousel"` and each slide uses `aria-roledescription="slide"`.
- Each slide announces its position through an `aria-label` such as `1 / 5`.
- The active slide receives `aria-current="true"`.
- The counter uses a polite live region by default.
- The counter's live announcement is disabled while autoplay is actively moving slides, avoiding repeated announcements during automatic motion.
- Neighboring slides are not hidden because their interactive descendants remain usable.
- Previous and next labels are configurable for localization and context.
- The control row becomes inert while loading, preventing interaction with placeholder content.
- Motion transitions are reduced for the dot width transition under `motion-reduce`; autoplay progress is also suppressed when the shared autoplay hook reports reduced motion.

Hosts should provide a meaningful `label`, localized button labels, and slide content with its own suitable headings, alternative text, and focus behavior.

## Loading And Read Lists

Loading behavior is coordinated through two inputs:

1. The explicit `loading` prop on `SnapCarouselControls`.
2. The ambient loading state returned by `useLoadingScope`.

Either state makes the control row inert. The dots and arrow shapes remain present to preserve layout, while the counter is replaced by a fixed-width line skeleton.

When `readItems` is true, each slide receives `data-loading-item`. This allows a host's loading form to identify one consistent list of slide items and preserve the loaded carousel's structure. The carousel does not create or manage the loading scope itself; it only consumes the shared scope for the controls.

## Data Flow And Interaction Flow

```mermaid
sequenceDiagram
    participant Host as Host component
    participant Carousel as SnapCarousel
    participant Track as Scroll track
    participant Auto as Autoplay hooks
    participant Controls as Controls
    Host->>Carousel: Provide items and renderItem
    Carousel->>Track: Render slides and snap classes
    Carousel->>Auto: Register visibility and hold state
    Auto-->>Carousel: Report playing and reduced-motion state
    Carousel->>Controls: Pass index, count, wait, and callbacks
    Host->>Controls: Click arrow or change focusIndex
    Controls->>Carousel: Invoke navigation callback
    Carousel->>Track: Smooth-scroll to target
    Track-->>Carousel: Emit scroll event
    Carousel->>Controls: Update active index and counter
    Auto-->>Carousel: Report elapsed interval
    Carousel->>Track: Scroll to next item or wrap to first
```

## Integration Guidance

A typical integration supplies stable item keys and delegates slide markup to `renderItem`:

```tsx
<SnapCarousel
  items={cards}
  label="Featured resources"
  getKey={(card) => card.id}
  renderItem={(card) => <Card card={card} />}
  slideClassName="basis-[280px] md:basis-[360px]"
  prevLabel="Previous resource"
  nextLabel="Next resource"
/>
```

For a static carousel, set `autoAdvanceMs={0}`. The active dot then appears as a complete dot instead of an autoplay progress track, and the counter remains live-announced after user navigation.

For externally selected content, change `focusIndex` when the selection changes. The component scrolls only for a new value, so ordinary re-renders and appended items do not unexpectedly move the visitor.

## Layout And Styling Contract

The exported constants are part of the layout contract:

- `SNAP_CAROUSEL_GAP_PX` must match the CSS gap on the track and the arithmetic used by `slideStep`.
- `SNAP_CAROUSEL_TRACK_CLASS` is shared by the carousel and hosts that need to draw a structurally equivalent loading track.
- `SNAP_CAROUSEL_CONTROLS_CLASS` is internal and establishes the control row's spacing and alignment.

Changing the gap without updating both the rendered style and the measured step will desynchronize scrolling from the active index. Changing slide width behavior should be tested with one slide visible, multiple slides visible, and a partially visible final slide.

## Edge Cases And Invariants

- Empty `items` render nothing.
- A one-item carousel still renders its track and position indicator, but its arrow buttons are disabled and autoplay cannot start.
- Invalid negative `focusIndex` values are ignored.
- A `focusIndex` greater than the item count is passed through to `goTo`, which clamps it to the final valid index.
- A missing first slide or zero calculated step causes navigation and index updates to no-op safely.
- The final scroll position always maps to the last item, even when the last item cannot align to the left edge.
- A new item list does not itself reset the active index or trigger an old focus target.
- `getKey` is optional, but stable keys are recommended when items can be reordered or inserted.
- The control counter assumes a positive `count`; the composed carousel only creates controls after confirming that the item count is non-zero.

## Testing Considerations

Tests and manual verification should cover:

1. Empty, one-item, and multi-item collections.
2. Previous and next wrapping at both ends.
3. Swipe or trackpad scrolling updating the active dot and counter.
4. Multiple visible slides and the final maximum-scroll position.
5. `focusIndex` changes without page-level scrolling.
6. Autoplay pausing while off-screen, during a hold, and when the tab is hidden.
7. Resumption from the saved elapsed point after a temporary interruption.
8. Reduced-motion behavior and the absence of progress animation.
9. Loading scope and explicit loading prop behavior, including `inert` and the skeleton counter.
10. Keyboard access to controls and links inside neighboring slides.
11. Stable custom keys and item insertion during an active carousel session.

## Maintenance Notes

Snap Carousel Ui is a reusable library component rather than an application feature. Keep behavioral changes aligned with the shared autoplay, loading, and button primitives. In particular:

- Preserve the relationship between the 12-pixel gap, slide measurement, and scroll position.
- Avoid adding `aria-hidden` to neighboring slides unless the interaction contract is redesigned for hidden descendants.
- Keep autoplay interruption resumable; resetting on every visibility change makes the progress indicator misleading.
- Preserve the distinction between a user-driven index change, which starts a full wait, and an interruption, which resumes the existing wait.
- Update the public prop documentation and accessibility behavior together when changing controls or announcements.
- Validate source changes against the upstream library file because this repository consumes the library artifact rather than defining the component locally.
