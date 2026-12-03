# Features Video Bites Strip

The Features Video Bites Strip module provides the unified, horizontally arranged video-bite surface used to present short video moments. It is implemented in the published `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application.

The module combines publish filtering, deterministic ordering, responsive video cards, hover previews, optional entity navigation, loading placeholders, and a marquee or chevron-based strip. It is designed to make every card behave like a video surface while keeping the number of mounted players bounded by the visible viewport.

Source implementation: [video-bites-strip.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-bites-strip.tsx)

## Purpose and Responsibilities

Features Video Bites Strip has five primary responsibilities:

- Convert a collection of video teasers into a consistent strip presentation.
- Filter unpublished bites by default and sort the remaining items with a caller-selected comparator.
- Render responsive cards with poster images, muted hover playback, play controls, profile information, and navigation affordances.
- Coordinate video warmup and near-viewport player mounting for performance.
- Render a structurally equivalent loading state inside the shared loading scope.

The module deliberately leaves generic strip behavior to `CardsStrip`. That shared engine owns track layout, overflow detection, marquee movement, chevrons, clone handling, pointer re-synchronization, and the shared intersection-observer gate. Features Video Bites Strip supplies the video-specific item model and card renderer.

## Architecture Overview

```mermaid
flowchart LR
    Host["Feature or content host"] --> Strip["VideoBitesStrip"]
    Strip --> Filter["Published filter"]
    Filter --> Sort["Selected sort comparator"]
    Sort --> Warmup["useVideoWarmup"]
    Sort --> Engine["CardsStrip"]
    Engine --> Card["VideoBiteCard"]
    Card --> Preview["VideoHoverPreviewSurface"]
    Card --> Profile["UserDisplay"]
    Card --> Hit["CardHitLayer"]
    Engine --> Controls["Marquee and chevrons"]
    Strip --> Skeleton["VideoBitesStripSkeleton"]
    Skeleton --> SkeletonCard["VideoBiteCardSkeleton"]
```

### Package Boundary

The implementation belongs to the OpenFrame frontend core library rather than the application repository. The application receives the exported components through the pinned `@flamingo-stack/openframe-frontend-core` dependency. The module's public API is therefore a library contract: changes to props, exported types, navigation behavior, or card identity can affect multiple surfaces.

The surrounding video-bite support is split into related library modules:

- `features-video-bites-shared` supplies `VideoBiteStripProfile`, the default title, profile conversion, and ordering helpers.
- `features-cards-strip` supplies the generic strip and render context.
- `features-video-hover-preview` supplies the poster, facade, play control, and hover playback surface.
- `features-video-ratio-tabs` supplies aspect-ratio detection and CSS aspect mappings.
- `features-video-bites-display` is the deprecated compatibility surface that delegates to the unified strip.

These are library modules described by the supplied module tree. They are referenced here by responsibility rather than duplicated as separate documentation files.

## Public API

### VideoBitesStripProps

`VideoBitesStripProps` configures the section and its interaction model.

| Property | Purpose | Default |
| --- | --- | --- |
| `bites` | Read-only collection of `VideoBiteStripItem` values. | Required |
| `title` | Section heading. | `DEFAULT_VIDEO_BITES_TITLE` or `Key Moments` |
| `showTitle` | Controls heading visibility. | `true` |
| `filterPublished` | Keeps only bites whose `published` value is true. | `true` |
| `profile` | Fallback profile for bites without an item-level profile. | `null` |
| `href` | Fallback destination for the section's bites. | Not set |
| `headerSlot` | Content rendered between the heading and strip. | Not set |
| `autoScroll` | Enables marquee movement when overflow exists and motion is allowed. | `true` |
| `autoScrollSpeed` | Marquee speed in pixels per second. | `60` |
| `pauseOnHover` | Pauses movement while a card is hovered. | `true` |
| `cardHeightDesktop` | Card height at and above the desktop breakpoint. | `416` pixels |
| `cardHeightMobile` | Card height below the desktop breakpoint. | `300` pixels |
| `showChevrons` | Shows previous and next controls when content overflows. | `true` |
| `onBiteNavigate` | Section-level navigation fallback. | Not set |
| `sortComparator` | Ordering function for the filtered collection. | `sortBitesByCreatedAtDesc` |
| `skeletonCount` | Number of loading cards. | `VIDEO_BITES_SKELETON_COUNT` |
| `className` | Additional section styling. | Not set |

The section-level `profile` and `href` are fallbacks. A bite's own `profile`, `href`, or `onNavigate` takes precedence where applicable.

### VideoBiteStripItem

`VideoBiteStripItem` extends `VideoTeaserWithRatio`. The inherited teaser supplies the video and presentation data, including the raw video URL, thumbnail URL, title, publication state, and `aspect_ratio`. The strip adds:

- `profile`: an optional per-bite `VideoBiteStripProfile` override.
- `href`: a per-bite navigation target.
- `onNavigate`: a per-bite navigation callback.

The implementation uses the raw `bite.url` as the strip item key and as the fallback card identity. Video renditions or playback caps do not alter that identity.

### VideoBiteCardProps

`VideoBiteCardProps` supports both controlled strip rendering and standalone rendering, such as an administrative editor.

The strip supplies `active`, `onActivate`, `onDeactivate`, `cardKey`, `isClone`, `isTouch`, `playerMounted`, and `rootRef`. When these controlled props are omitted, the card manages its own active state and can manage its own near-viewport player mounting through the preview surface.

The card also supports editor-only concerns:

- `toolbar` renders a solid action row below the media.
- `titleEditable` changes the title presentation into a controlled, auto-growing textarea.
- `onTitleChange` and `onTitleCommit` expose edit lifecycle events.
- Omitting `height` makes the card width-driven, which is useful in editor grids.

## Rendering and Data Flow

The component derives its display collection with `useMemo`:

1. When `filterPublished` is true, it creates a filtered collection containing only published bites.
2. When filtering is disabled, it clones the incoming array before sorting.
3. It applies `sortComparator` to establish display order.
4. It warms the origin for the first item when the strip is not inside a loading scope.
5. It passes the ordered items and a bite-specific render function to `CardsStrip`.

```mermaid
flowchart TD
    Input["Incoming bites"] --> Published{"Filter published?"}
    Published -->|"Yes"| Filtered["Published bites"]
    Published -->|"No"| Copied["Copied bite list"]
    Filtered --> Ordered["Sort with comparator"]
    Copied --> Ordered
    Ordered --> Loading{"Inside LoadingScope?"}
    Loading -->|"Yes"| Placeholder["Strip skeleton"]
    Loading -->|"No"| Warm["Warm first video origin"]
    Warm --> Render["CardsStrip render context"]
    Render --> Mount["Near-viewport mount gate"]
    Mount --> Playback["VideoHoverPreviewSurface"]
```

The default ordering is newest created first. Featured surfaces can provide `sortBitesByFeaturedAtDesc`, allowing the client display order to match a server-side featured-recency ranking. The comparator is intentionally injectable so the strip does not encode a single product surface's ranking policy.

## Card Composition

Each `VideoBiteCard` has three conceptual layers:

1. **Media layer**: a responsive aspect-ratio box containing `VideoHoverPreviewSurface`.
2. **Interaction layer**: a full-card `CardHitLayer` when navigation is available.
3. **Detail layer**: a bottom-docked overlay containing the title, profile, and chevron affordance.

The overlay is visually a black, partially opaque panel with a border and shadow. It is hidden at rest and becomes visible on hover, focus, or active touch preview. When the card is navigable, the hit layer owns the interaction and the overlay remains visual, avoiding duplicated accessible controls.

```mermaid
flowchart TD
    CardRoot["Card root"] --> MediaBox["Responsive media box"]
    MediaBox --> PreviewSurface["Poster and hover preview"]
    MediaBox --> HitLayer["Full-card hit layer"]
    MediaBox --> DetailOverlay["Bottom detail overlay"]
    DetailOverlay --> Title["Title or inline editor"]
    DetailOverlay --> User["Optional profile row"]
    DetailOverlay --> Chevron["Navigation chevron"]
    CardRoot --> Toolbar["Optional editor toolbar"]
```

### Navigation Resolution

Navigation is resolved in this order:

1. `bite.href` is used when present.
2. Otherwise, the section-level `href` is used.
3. If neither URL exists, `bite.onNavigate` is called.
4. If no item callback exists, `onBiteNavigate(bite, index)` is used.

The card is considered navigable when any of these targets exists. On touch devices, the first tap activates the preview and the second deliberate interaction can open the destination. Mouse and keyboard interaction can activate navigation immediately. Clone cards remain visually and semantically inert through clone-specific handling.

## Video Playback and Performance

The strip uses `VideoHoverPreviewSurface` as its video surface. The card does not instantiate an alternate player primitive. Its behavior is intentionally preview-oriented:

- The poster is available before playback begins.
- Playback starts on hover or active interaction rather than immediately for every card.
- Playback uses a muted fallback when sound cannot start automatically.
- The strip passes the shared player mount state to the preview surface.
- The first video origin is warmed through `useVideoWarmup` so the first hover has lower startup latency.

The mount gate is two-way. As a card approaches the viewport, the strip engine mounts its player. When marquee movement carries the card sufficiently far away, the player is unmounted again. This bounds live player count by the visible strip width plus the observer margin rather than by the number of source records or marquee clones.

```mermaid
sequenceDiagram
    participant Visitor as "Visitor"
    participant Strip as "VideoBitesStrip"
    participant Engine as "CardsStrip"
    participant Card as "VideoBiteCard"
    participant Preview as "VideoHoverPreviewSurface"
    participant Player as "Video player"
    Visitor->>Strip: "View video-bites section"
    Strip->>Strip: "Warm first video origin"
    Engine->>Card: "Set mounted when near viewport"
    Card->>Preview: "Pass playerMounted and active state"
    Visitor->>Card: "Hover or focus card"
    Card->>Preview: "Activate preview"
    Preview->>Player: "Start muted hover playback"
    Visitor->>Card: "Leave card"
    Card->>Preview: "Deactivate preview"
    Engine->>Card: "Unmount player when far off-screen"
```

## Responsive Layout

The media box always derives its CSS aspect from `bite.aspect_ratio` through `detectAspectRatio` and `ratioToCategory`. In strip mode, a fixed height drives the width, with separate desktop and mobile custom properties:

- Desktop default: `416` pixels.
- Mobile default: `300` pixels.
- Maximum strip cell width: supplied by `STRIP_CELL_MAX_WIDTH` from the shared strip engine.
- Default portrait ratio: `9:16` when the skeleton has no source bite ratio.

In standalone mode, omitting `height` makes the card width-driven. The aspect ratio then determines the media height, which allows the same card implementation to fit an editor grid.

## Loading State

When `useLoadingScope` reports that the section is loading, `VideoBitesStrip` returns `VideoBitesStripSkeleton` instead of the live strip. The skeleton intentionally reuses `CardsStrip` so its heading, spacing, track width, and edge behavior match the resolved state.

`VideoBiteCardSkeleton` uses the same frame and media geometry as the live card and places `UnifiedSkeleton` over the media box. Titles and profiles are not drawn because those details are part of the hover overlay and are not visible in the resting card.

The default skeleton count is computed as a full line:

```typescript
const VIDEO_BITES_SKELETON_COUNT = Math.ceil(
  2560 / ((416 * 9) / 16),
);
```

A host can pass `skeletonCount={0}` when the surrounding loading state already represents an empty record set. The skeleton disables auto-scroll and chevrons because loading content is not interactive.

## Touch, Hover, and Focus Behavior

Features Video Bites Strip distinguishes pointer and touch interaction:

- Non-touch pointers activate on pointer enter and deactivate on pointer leave.
- Touch interaction uses an intentional preview-first model and does not navigate on the first tap.
- Keyboard focus activates the card and reveals its details.
- Blur deactivates the card.
- `pauseOnHover` is interpreted by the strip engine at the card level, so whitespace and the heading do not pause the marquee.

The card root carries `data-strip-card-key`. The strip engine uses this marker to re-synchronize hover state when moving cards pass beneath a stationary pointer. This is especially important for a moving marquee and for cloned items.

## Accessibility and Interaction Safety

The card implementation addresses several interaction and accessibility constraints:

- The navigation hit layer provides one full-card target instead of duplicating an anchor and button in the same visual area.
- Clone cards use `aria-hidden` and decorative hit-layer behavior so duplicated marquee content does not create duplicate accessible destinations.
- Invisible overlays use `pointer-events-none`, preventing a hidden panel from intercepting media clicks.
- Navigation labels use the bite title when available and fall back to `source content`.
- Editor action controls are placed in a solid row below the media rather than over the video, preserving non-text contrast.
- The strip engine can disable movement when the visitor prefers reduced motion.
- Chevrons are hidden automatically when there is no overflow.

## Usage Pattern

A typical host supplies bites and relies on the defaults:

```tsx
<VideoBitesStrip
  bites={bites}
  profile={profile}
  href={entityHref}
/>
```

A featured surface can preserve its server ranking with a different comparator:

```tsx
<VideoBitesStrip
  bites={featuredBites}
  sortComparator={sortBitesByFeaturedAtDesc}
  autoScroll={false}
/>
```

These examples show the public contract without requiring the host to reproduce filtering, responsive card sizing, warmup, or player lifecycle logic.

## Operational Considerations

When changing this module, maintain the following invariants:

- Keep raw `bite.url` stable for item keys and card identity.
- Pass `ctx.cardKey` to `VideoBiteCard` so cloned cards can match the strip engine's active key.
- Preserve the two-way mount gate instead of mounting a player for every record.
- Keep `VideoHoverPreviewSurface` as the single video preview primitive for this surface.
- Preserve the loading geometry by using the same card frame and dimensions for live and skeleton states.
- Do not re-export the shared leaf from this module. The feature barrel already exports both the strip and shared video-bite utilities, and duplicate wildcard exports can make names ambiguous.
- Treat `VideoBitesStripProps`, `VideoBiteCardProps`, and `VideoBiteStripItem` as public library APIs.

## Related Library Responsibilities

The module tree identifies several adjacent responsibilities that should remain separate:

- Use the shared video-bite utilities for profile conversion and ordering.
- Use the shared cards-strip engine for generic horizontal layout and motion state.
- Use shared video components for playback, warmup, aspect normalization, and player behavior.
- Use the display compatibility module only when maintaining callers of the deprecated display surface.

This separation keeps Features Video Bites Strip focused on composition and bite-specific policy while the core library continues to provide reusable media and layout primitives.
