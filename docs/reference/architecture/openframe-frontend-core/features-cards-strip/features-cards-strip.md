# Features Cards Strip

The Features Cards Strip module provides the shared horizontal card-strip engine used by OpenFrame frontend applications. It is implemented by `CardsStrip` in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by `apps/web` in this repository.

The component centralizes card-strip behavior that would otherwise be duplicated across feature surfaces: responsive card layout, optional title and header content, overflow detection, edge bleeding and fades, chevron navigation, touch and wheel scrolling, endless marquee motion, reduced-motion handling, clone accessibility, hover and keyboard activation, and near-viewport mounting for expensive card content.

The source is maintained in the [OpenFrame frontend core cards-strip implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cards-strip.tsx). This frontend consumes the core package through the pinned package-preview dependency recorded for the repository.

## Module Scope

The module exposes two core definitions:

- `CardsStrip`: the reusable rendering and interaction engine.
- `CardStripRenderCtx`: the context supplied to render-prop cards and managed internally for children-mode cards.

The implementation is a client component because it uses browser APIs and interaction state, including `window.matchMedia`, `ResizeObserver`, `IntersectionObserver`, `requestAnimationFrame` through the marquee hook, pointer hit testing, and scroll position.

## Architecture Overview

`CardsStrip` normalizes two public input modes into one track, measurement, navigation, and cloning pipeline. The input mode changes how an individual card is rendered, but it does not create a second strip implementation.

```mermaid
flowchart TD
    Host["OpenFrame application host"] --> Strip["CardsStrip"]
    Strip --> Normalize["Input-mode normalization"]
    Normalize --> RenderMode["Render-prop mode"]
    Normalize --> ChildrenMode["Children mode"]
    RenderMode --> Track["Shared scroll track"]
    ChildrenMode --> ManagedCell["Managed cell"]
    ManagedCell --> Track
    Track --> Measure["Overflow and bleed measurement"]
    Track --> Navigation["Chevron, wheel, touch, and drag navigation"]
    Track --> Marquee["Marquee engine"]
    Track --> MountGate["Near-viewport mount gate"]
    Track --> Accessibility["Clone accessibility treatment"]
```

### Runtime Ownership

The application owns the card data and decides which card components to provide. The core library owns strip mechanics. Card implementations remain responsible for their own card-specific content, overlays, media playback, and, in render-prop mode, clone accessibility treatment.

```mermaid
flowchart LR
    App["Application card data"] --> Props["CardsStrip props"]
    Props --> Core["openframe-frontend-core CardsStrip"]
    Core --> UI["Responsive card strip UI"]
    Core --> Hooks["Shared UI hooks"]
    Hooks --> Browser["Browser layout and interaction APIs"]
```

## Input Modes

### Render-Prop Mode

Render-prop mode is the advanced mode for cards that need direct control of strip state. The host supplies:

- `items`: the source collection.
- `itemKey`: a stable key function for each item.
- `renderCard`: a function that receives the item and a `CardStripRenderCtx` value.

The engine does not insert a cell wrapper in this mode. The returned card is the direct child of the track, which preserves the sizing contract used by card measurement and `scrollByCard`.

The card receives `isClone`, `active`, activation callbacks, and the shared `mounted` and `rootRef` mount-gate controls. The card must apply clone accessibility behavior itself, normally by making the clone subtree hidden from assistive technology and removing clone descendants from the tab order.

This mode is used when a card needs to coordinate its own activation or media lifecycle with the strip.

### Children Mode

Children mode accepts arbitrary JSX children. The engine converts children with `React.Children.toArray`, then wraps each child in a `ManagedCell`.

A managed cell provides:

- Fixed mobile and desktop widths.
- A desktop per-card width override through the `data-strip-cell-width` element prop.
- Pointer activation and deactivation for hover-capable devices.
- Focus activation and intra-cell focus handling for keyboard users.
- Clone `aria-hidden` treatment and clone focus suppression.
- Row-height stretching through the cell and inner wrapper styles.

A host should pass an array of card elements, such as the result of a `map` operation. Passing one `Fragment` as the only child makes `Children.toArray` treat the fragment as one cell; development builds warn about this case.

When `autoScroll` is enabled, children should be ref-free, free of unique DOM IDs, and free of mount effects that cannot safely run twice. The clone is a second mounted copy of the same child.

### Mode Selection and Invariants

Mode selection is based on the presence of `renderCard`. The TypeScript props union makes the two modes mutually exclusive by marking the other mode's fields as `never`.

The activation invariant is especially important: hover and focus activation must be attached in exactly one place. Children mode uses `ManagedCell`; render-prop mode expects the card to use the context. Wiring both creates competing activation and deactivation events.

## Public Configuration

The engine-level options are grouped below.

| Option | Purpose | Default or behavior |
| --- | --- | --- |
| `title` | Section heading content | Hidden when absent or when `showTitle` is false |
| `showTitle` | Controls heading rendering | `true` |
| `headerSlot` | Node between heading and track | Omitted when not supplied |
| `autoScroll` | Enables marquee cloning and animation when eligible | `true` |
| `autoScrollSpeed` | Marquee speed in pixels per second | `60` |
| `reverse` | Mirrors automatic travel direction | `false` |
| `pauseOnHover` | Pauses while the strip is hovered or a card is active | `true` |
| `showChevrons` | Shows previous and next controls when content overflows | `true` |
| `prevLabel`, `nextLabel` | Accessible labels for icon-only controls | `Previous items`, `Next items` |
| `bleed` | Allows overflowing content to run to page boundaries and fade | `true` |
| `rootRef` | Merged with the engine wrapper ref | Omitted when not needed |
| `cardWidthDesktop` | Managed-cell width above 767px | `400` in children mode |
| `cardWidthMobile` | Managed-cell width through 767px | `320` in children mode |
| `skeleton` | Loading-state card and count | No strip is drawn unless supplied in a loading scope |

The shared maximum cell width is `90vw`. The track gap is 16 pixels, matching the `gap-4` layout class.

## Card Strip Render Context

`CardStripRenderCtx` is copy-aware and contains the state required by a custom card:

| Field | Meaning |
| --- | --- |
| `index` | Source item index, shared by the original and clone copies |
| `cardKey` | Unique key composed from the item key, copy index, and item index |
| `isClone` | Whether the rendered card belongs to the second copy |
| `isTouch` | Whether the environment reports no hover capability |
| `isMobile` | Whether the viewport is at most 767px wide |
| `active` | Whether this card is the active hover or focus target |
| `onActivate` / `onDeactivate` | Controlled activation callbacks |
| `mounted` | Whether this source index is near the viewport in either copy |
| `rootRef` | Registers the card root with the shared mount observer |

The index-based `mounted` value is deliberate. Both copies of a card become mounted together, so a seam jump cannot replace a visible card with an unmounted placeholder.

## Rendering and Layout Flow

The following flow describes a typical non-empty render.

```mermaid
sequenceDiagram
    participant Host as Application host
    participant Strip as CardsStrip
    participant Layout as Browser layout APIs
    participant Track as Scroll track
    Host->>Strip: Provide items or children
    Strip->>Strip: Normalize input mode and keys
    Strip->>Track: Render one or two copies
    Strip->>Layout: Read wrapper and track dimensions
    Layout-->>Strip: Return overflow and width measurements
    Strip->>Track: Apply width, mask, gap, and bleed styles
    Track-->>Strip: Emit scroll, pointer, wheel, or focus events
    Strip->>Strip: Update activation, suppression, and seam state
```

### Responsive Widths

In children mode, the cell's mobile and desktop widths are expressed as CSS custom properties. The breakpoint is kept in CSS at 768 pixels, while the JavaScript media query reports mobile at 767 pixels or below. This lets the first paint use the final width without waiting for hydration to resize the strip.

Render-prop mode leaves width ownership to the returned card. The direct-child layout is intentional because the engine measures the first track child when calculating a chevron step.

### Overflow States

The engine tracks two distinct overflow states:

1. `overflows`: the source copy is wider than the wrapper by more than one pixel. This controls chevron visibility and whether the strip is navigable.
2. `marqueeEligible`: the source copy is wider than the displayed region plus the joining gap. This prevents cloning and animation from activating when there is not enough physical space to complete a seamless loop.

A strip can therefore be chevron-navigable while remaining a static row. Razor-thin overflow at or below the 16-pixel track gap does not start the marquee.

### Bleed and Edge Fades

When an overflowing strip is configured with `bleed`, the engine measures the nearest horizontal clipping ancestor, adjacent sidebar-like columns, and the viewport. It computes left and right insets, applies negative margins to the strip shell, and uses a horizontal mask gradient to dissolve both ends.

The wrapper itself remains the reference for overflow measurement, preventing the bleed margin from feeding back into the decision to enable bleed. Static, non-marquee strips retain inset padding so their first card does not begin underneath the fade.

## Marquee Behavior

The marquee is driven by the shared `useMarqueeEngine` hook. `CardsStrip` supplies the scroller-specific adapter: it applies engine positions to `scrollLeft`, reads the position back, handles reverse-direction mirroring, and performs seam correction.

The engine renders two copies only when all of the following are true:

- `autoScroll` is enabled.
- Reduced motion is not requested.
- The source items are non-empty.
- The source copy is sufficiently wider than the displayed region.

The two-copy track makes it possible to move continuously. When the scroller crosses a seam zone, the component shifts by one source-copy width. Because both copies are identical, the visual result is continuous.

### Pause Reasons and Suppression Windows

Marquee motion is active only when the pause-reason set is empty and manual-interaction suppression has expired. Relevant conditions are:

- Pointer presence over the scroller when `pauseOnHover` is enabled.
- An active card from hover or keyboard focus.
- The strip being outside its near-viewport gate.
- The browser tab being hidden or autoplay being unavailable.
- `prefers-reduced-motion: reduce`.
- The four-second chevron suppression window.
- The three-second horizontal user-scroll suppression window.

Chevron and manual-scroll suppression are separate timestamps. Horizontal wheel gestures and touch starts arm user-scroll suppression; vertical wheel movement and ordinary clicks do not.

```mermaid
flowchart TD
    Start["Candidate animation frame"] --> View["Near viewport and autoplay allowed?"]
    View -->|"No"| Stop["Do not advance"]
    View -->|"Yes"| Motion["Reduced motion disabled?"]
    Motion -->|"No"| Stop
    Motion -->|"Yes"| Pause["Pointer, focus, or suppression pause active?"]
    Pause -->|"Yes"| Stop
    Pause -->|"No"| Advance["Advance position"]
    Advance --> Wrap["Apply seam wrap when needed"]
    Wrap --> HitTest["Re-sync card under pointer"]
```

### Reverse Direction

The marquee engine advances in one logical direction. For a reversed strip, `CardsStrip` mirrors the logical position into `scrollLeft`. This changes automatic travel direction while preserving the behavior of chevrons, wheel input, touch input, seam wrapping, and reduced-motion handling.

## Interaction Model

### Hover and Focus

Pointer activation is restricted to hover-capable pointers. Touch interactions are treated as scrolling rather than hover. Keyboard focus activates the relevant card, and focus changes inside one managed cell do not briefly deactivate it.

The component separately tracks pointer presence over the scroller. This prevents cards from moving underneath a stationary pointer even when pointer boundaries do not emit new events as the track shifts. While the pointer remains over the scroller, `elementFromPoint` resolves the card currently underneath it, scoped to this strip so stacked strips cannot activate one another.

A page-hidden, window-blur, or pointer-cancel path clears hover state. This self-healing prevents a missed leave event from freezing the marquee indefinitely.

### Chevron Navigation

Chevron buttons are rendered only when enabled and when `overflows` is true. The step is the first direct track child's measured width plus the 16-pixel gap.

When marquee clones are active, navigation uses the shared engine's glide function and remains seam-aware. When the strip is static, native smooth scrolling is used and navigation wraps from either end to the opposite end.

Both icon-only buttons receive explicit accessible labels through `prevLabel` and `nextLabel`.

### Manual Scrolling and Seam Correction

Horizontal wheel and touch interactions can move the track while the marquee is paused. The scroll handler re-centers the track across the clone seam whenever it reaches a hysteresis zone. This keeps manual scrolling continuous and gives the user headroom in both directions.

The handler also re-resolves the card under a stationary pointer after every meaningful scroll movement. This keeps per-card activation aligned with the card actually visible under the pointer.

## Loading and Empty States

The component uses `useLoadingScope` to distinguish an intentionally loading strip from an empty strip.

- Empty outside a loading scope: returns `null`.
- Empty inside a loading scope without `skeleton`: returns `null`.
- Empty inside a loading scope with `skeleton`: renders the heading, header slot, and the requested number of skeleton cards.

Children-mode skeletons use the same managed-cell width contract as loaded cards. Render-prop skeletons are rendered directly because render-prop cards own their dimensions.

## Accessibility Design

Accessibility is handled differently by input mode but follows the same outcome:

- The original card remains available to assistive technology and keyboard navigation.
- The clone copy is marked `aria-hidden`.
- Focusable descendants in a clone are suppressed from the tab order.
- Clone pointer events remain available, so a visible clone can still be clicked.
- Icon-only chevrons have explicit labels.
- Keyboard focus pauses the relevant card and does not blip during intra-card focus movement.
- Reduced-motion preferences disable the animated clone loop.

The outer managed cell is not made inert or hidden. Hiding the outer cell would retarget pointer events to the track and break clone hover behavior; clone accessibility is applied to the inner wrapper instead.

## Near-Viewport Mount Gate

Cards may opt into the shared mount gate by registering their root through `rootRef`. An `IntersectionObserver` uses the library's near-viewport root margin and records source indices rather than individual DOM copies.

When either the original or clone copy for an index is near the viewport, both copies receive `mounted: true`. This is useful for expensive content such as video players: crossing the seam does not reveal a newly unmounted clone and cause a placeholder flash.

Cards that do not call `rootRef` are not observed and do not incur per-card observation work.

## Dependencies and Shared Services

The module is assembled from the `@flamingo-stack/openframe-frontend-core` package. Its directly used shared services are:

- `useAutoplay`: gates animation based on document and autoplay visibility state.
- `useInView`: provides the two-way near-viewport state for the strip wrapper.
- `useMarqueeEngine`: owns logical position, animation frames, glide behavior, and wrap envelope.
- `useResetOnPageHidden`: clears hover state when the page or window loses visibility.
- `useSuppressCloneFocus`: removes clone descendants from keyboard navigation.
- `NEAR_VIEWPORT_ROOT_MARGIN`: shared observation distance for expensive content.
- `cn`: combines the engine's structural and caller-provided classes.
- Design-system `Button`: renders accessible outline chevrons.
- Page-heading utilities: render the optional heading with the established accent treatment.
- `useLoadingScope`: determines whether an empty strip should render a skeleton.

```mermaid
flowchart TD
    Cards["CardsStrip"] --> Auto["useAutoplay"]
    Cards --> View["useInView"]
    Cards --> Engine["useMarqueeEngine"]
    Cards --> Hidden["useResetOnPageHidden"]
    Cards --> Focus["useSuppressCloneFocus"]
    Cards --> Loading["useLoadingScope"]
    Cards --> Design["Button and heading utilities"]
    Engine --> Scroll["Scroller scrollLeft"]
    View --> Engine
    Auto --> Engine
    Hidden --> Cards
    Focus --> Clone["Clone focus behavior"]
    Loading --> Skeleton["Loading skeleton behavior"]
```

## Integration Guidance

Use children mode for ordinary card composition and render-prop mode when a card needs direct access to activation, clone state, or the shared mount gate.

For children mode:

1. Pass an array of card elements rather than one fragment containing all cards.
2. Set `cardWidthDesktop` and `cardWidthMobile` for the strip's normal card size.
3. Use `data-strip-cell-width` only for a child that needs a different desktop width.
4. Ensure auto-scrolling children tolerate a second mounted copy.
5. Do not add a second hover activation layer inside the card when the managed cell owns activation.

For render-prop mode:

1. Provide stable `itemKey` values.
2. Render the card as the direct track child; do not assume an engine cell wrapper exists.
3. Apply clone accessibility using `ctx.isClone`.
4. Use `ctx.active`, `ctx.onActivate`, and `ctx.onDeactivate` for controlled card activation.
5. Register the card root with `ctx.rootRef` if expensive content should use the mount gate.
6. Use `ctx.mounted` to choose between the expensive content and its lightweight placeholder.

## Operational Considerations

- The strip measures layout after rendering and again on wrapper, track, and window resize changes.
- Pointer hit testing can run while a marquee moves beneath a stationary pointer. This is intentional because it preserves activation accuracy; profile pages with many stacked strips if performance becomes a concern.
- A static overflowing strip still supports chevron navigation even when it is not eligible for marquee cloning.
- `bleed` is layout-sensitive and depends on measured clipping ancestors and adjacent columns; it should not be replaced with an assumed CSS viewport width.
- The engine's 767px JavaScript breakpoint and 768px CSS breakpoint must remain aligned when changing responsive behavior.
- Changes to track gap, cell width, clone structure, or direct-child layout must be reviewed together because measurement, seam wrapping, and chevron stepping depend on those contracts.

## Source Reference

The implementation documented here comes from the OpenFrame frontend core library rather than a local source file in this repository:

- [cards-strip.tsx in openframe-oss-lib](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/cards-strip.tsx)

The consuming repository is [flamingo-stack/openframe-oss-frontend](https://github.com/flamingo-stack/openframe-oss-frontend).