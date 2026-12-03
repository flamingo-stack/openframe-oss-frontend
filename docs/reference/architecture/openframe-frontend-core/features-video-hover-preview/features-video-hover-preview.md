# Features Video Hover Preview

The Features Video Hover Preview module provides a shared, layered media surface for video cards that need a poster-first experience and muted playback on hover. It is implemented by `VideoHoverPreviewSurface` in the OpenFrame Frontend Core library and consumed by this application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The surface deliberately separates media geometry, activation, and player mounting. Hosts retain the sized card wrapper and own hover or touch state, while the surface owns poster fallback, first-frame fallback, playback construction, play-badge presentation, near-viewport mounting, and continuation-mode playback.

## Module Scope

The module contains two public components:

| Component | Responsibility |
| --- | --- |
| `VideoHoverPreviewSurface` | Renders the absolute-fill media surface and coordinates poster, facade, player, badge, and mount gates. |
| `VideoHoverPreviewSurfaceProps` | Defines the host contract for media source, hover state, mounting, playback, accessibility, and continuation behavior. |

The implementation is located in the upstream library source: [`video-hover-preview.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/video-hover-preview.tsx).

## Architectural Role

`VideoHoverPreviewSurface` is a reusable media zone rather than a complete card. A host supplies the dimensions and interaction state. The surface fills that host with one of three visual layers:

1. A resolved poster image.
2. A first-frame `Video` facade when no poster is available.
3. A flat card surface when `preload` is `none` and no poster exists.

When playback is permitted, a second chromeless `Video` instance overlays the visual fallback. Both the facade and player use the same rendition-capped URL.

```mermaid
flowchart TD
    Host["Sized video-card host"] --> Surface["VideoHoverPreviewSurface"]
    Host --> State["Controlled active and player-mounted state"]
    Surface --> Mount["Media mount gate"]
    Mount --> Poster["Poster fallback chain"]
    Mount --> Facade["First-frame Video facade"]
    Mount --> Player["Chromeless hover Video player"]
    Surface --> Badge["VideoPlayBadge"]
    Surface --> Cap["Mux preview URL cap"]
    Cap --> Facade
    Cap --> Player
```

## Component Boundaries

The boundary is intentional:

- The host owns aspect ratio, height, width, maximum width, card-root attributes, hover and touch handlers, and any bottom overlay.
- The surface renders only `absolute inset-0` content and accepts the host's `active` state as a controlled value.
- A strip host can pass `playerMounted` from a shared gate.
- A standalone card can omit `playerMounted` and let the surface use its own two-way near-viewport observer.
- A continuation host can set `continuation` to bypass both hover and viewport gates without creating a second player implementation.

Keeping these responsibilities separate prevents the media layer from changing strip geometry or duplicating playback behavior across cards.

## Rendering And State Flow

The surface computes three independent decisions:

- `showMedia`: whether the card is close enough to mount media, or whether continuation mode forces it on.
- `showPlayer`: whether the player should overlay the poster or facade. This follows continuation mode, current hover activation, or the global visitor-acted signal.
- `facadeSkipped`: whether the no-poster first-frame fetch must be suppressed for a `preload="none"` surface.

```mermaid
flowchart TD
    Props["Surface props"] --> Gate{"Controlled mount gate?"}
    Gate -->|"Yes"| Controlled["Use playerMounted"]
    Gate -->|"No"| Observer["Observe near viewport"]
    Controlled --> Media{"Continuation mode?"}
    Observer --> Media
    Media -->|"Yes"| MediaOn["Render media layers"]
    Media -->|"No"| Flat["Render flat card surface"]
    MediaOn --> Poster{"Poster resolves?"}
    Poster -->|"Yes"| Image["Render lazy or eager poster"]
    Poster -->|"No"| Preload{"preload is none?"}
    Preload -->|"Yes"| NoFetch["Render flat surface and optional badge"]
    Preload -->|"No"| FirstFrame["Render first-frame facade"]
    MediaOn --> Visitor["active, continuation, or visitor acted"]
    Visitor -->|"Yes"| Player["Overlay chromeless Video player"]
    Visitor -->|"No"| PosterOnly["Keep poster or facade visible"]
```

## Mounting And Playback Policy

### Controlled Mounting

When `playerMounted` is provided, the surface does not create an `IntersectionObserver`. The host controls whether the media subtree is present. This is the intended path for a strip with a shared player budget.

The component still waits for the visitor to act before mounting the player. This means a first-screen visitor can see posters without immediately loading the largest player script, while a later hover can find a player that has already been mounted near the screen.

### Self-Managed Near-Viewport Mounting

When `playerMounted` is omitted, the surface observes its own root element. The observer uses `NEAR_VIEWPORT_ROOT_MARGIN` and updates `isNear` in both directions. Players therefore unmount after moving sufficiently away from the viewport instead of accumulating indefinitely.

If `IntersectionObserver` is unavailable, the self-managed gate remains closed. Hosts that need deterministic behavior can use the controlled `playerMounted` path.

### Visitor-Acted Gate

`useVisitorActed` provides a shared signal that the visitor has interacted with the page. Before that signal is true, `active` alone does not cause the player to mount unless the host has already opened the media path through continuation. After the signal is true, a near-viewport surface can mount its player before hover playback begins.

This policy avoids the late start and stutter caused by mounting the player only on the first hover.

### Continuation Mode

Continuation mode is intended for a mini-player or resume workflow. It forces both media and player mounting regardless of hover and viewport state. In this mode:

- `startTime` is passed to the player.
- `autoPlay` is split into muted or unmuted autoplay based on `startMuted`.
- The play badge is hidden.
- The player uses the `continuation` key so load-time seeking and autoplay props are applied to a fresh player instance.
- `onEnded` can notify the host when playback completes.

The explicit remount is important because seeking and autoplay are bound during load events. Re-propping an already-loaded element can silently omit the requested seek, particularly for plain MP4 sources.

## Media Layer Resolution

The resolution order is:

1. `posterUrl` is passed through the shared cover-image fallback chain.
2. A valid poster is rendered with the configured image size and loading policy.
3. If the poster fails, the fallback chain drops it and the surface can use the first-frame facade.
4. If no poster exists and `preload` is `none`, the facade is skipped to preserve zero-network behavior.
5. Otherwise, the `Video` primitive renders a first-frame-only facade.
6. If playback is active, a second chromeless `Video` overlays the fallback.

The player remains the single video primitive. The surface does not introduce a separate Mux player or an alternate MP4 player implementation.

```mermaid
sequenceDiagram
    participant H as Host
    participant S as Surface
    participant F as Cover fallback
    participant V as Video primitive
    H->>S: Provide url, posterUrl, active, and mount state
    S->>S: Convert source with toMuxPreviewUrl
    S->>F: Resolve poster
    alt Poster available
        F-->>S: Poster source
        S->>S: Render poster image
    else No poster and preload none
        F-->>S: No source
        S->>S: Render flat surface
    else No poster and facade allowed
        F-->>S: No source
        S->>V: Render first-frame facade
    end
    alt Player gate is open
        S->>V: Render chromeless player
        V-->>H: Playback and muted-fallback callbacks
    end
```

## Public API

### Required Props

| Prop | Type | Description |
| --- | --- | --- |
| `url` | `string` | Mux HLS or Supabase MP4 source. Mux sources are capped internally. |
| `active` | `boolean` | Controlled hover activation. The host owns this state and the surface maps it to `playWhenHovered`. |

### Mounting And Visual Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `playerMounted` | `boolean` | Omitted | Controlled media mount gate. Omission enables the self-managed near-viewport gate. |
| `posterUrl` | `string \| null` | `null` | Poster or thumbnail source. |
| `isClone` | `boolean` | `false` | Applies `inert` to cloned media, preventing cloned content from creating accessibility focus problems. |
| `badge` | `'play' \| 'none'` | `'play'` | Controls the inactive center play badge. |
| `fit` | `'contain' \| 'cover'` | Player default | Object-fit behavior for the video player and facade. |
| `posterSizes` | `string` | Fixed cover slot | Image `sizes` value. |
| `posterInView` | `boolean` | `false` | Uses eager poster loading for a card visible at first paint; otherwise poster loading is lazy. |
| `className` | `string` | None | Additional classes on the absolute-fill surface. |

### Playback And Resource Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `preload` | `'none' \| 'metadata' \| 'auto'` | Player default | Controls player preload and the no-poster facade skip rule. |
| `mutedIntent` | `boolean` | `false` | Preserves the host's mute intent when hover playback begins. |
| `hideMutedBadge` | `boolean` | `false` | Suppresses the player's internal unmute glyph when the host supplies its own. |
| `onMutedFallbackChange` | `(state: VideoMutedFallbackState) => void` | None | Receives muted-fallback state from the player. |
| `previewHandleRef` | `React.Ref<VideoPlayerHandle>` | None | Exposes imperative play, pause, mute, time, duration, and state methods. |

### Continuation Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `continuation` | `boolean` | `false` | Forces media and player mounting and switches the player to resume mode. |
| `startTime` | `number` | None | Resume position passed at player load time. |
| `autoPlay` | `boolean` | `false` | Requests playback on continuation mount. |
| `startMuted` | `boolean` | `false` | Determines whether continuation autoplay starts muted. |
| `onEnded` | `() => void` | None | Called when continuation playback ends. |

## Source URL Handling

`toMuxPreviewUrl` rewrites only public Mux HLS manifests. It adds `max_resolution=720p` when all of the following are true:

- The URL is valid.
- The origin is the configured Mux stream origin.
- The path ends in `.m3u8`.
- The URL does not already contain a token.

Invalid URLs, non-Mux URLs, non-HLS paths, and tokenized manifests pass through unchanged. The rewritten URL is shared by the first-frame facade and the live player, preventing the preview and playback layers from requesting different uncapped manifests.

## Accessibility And Interaction

- The surface is an absolute-fill media layer, so the host remains responsible for the interactive card semantics.
- The poster uses an empty alternative because it is decorative within the card media region.
- The play badge is pointer-transparent and cannot become an independent hover target.
- The badge color follows the host card's `group/card` hover state rather than maintaining a separate hover implementation.
- Marquee clones receive `inert`, preventing cloned media from introducing focusable or actionable content.
- Hosts should preserve an accessible name and keyboard activation path on the card itself; `active` is a visual playback control, not a replacement for semantic card interaction.
- Reduced-motion and touch behavior belong to the host and its surrounding interaction system. The surface only consumes controlled state.

## Performance Characteristics

The module is optimized around three budgets:

1. **Network budget:** A poster is preferred. A no-poster widget with `preload="none"` does not fetch a first-frame facade.
2. **JavaScript budget:** A visitor who has not acted does not immediately mount the player from a poster-only first screen.
3. **Live-player budget:** Self-managed instances mount near the viewport and unmount when they move away; strip hosts can impose an additional shared gate.

The poster uses `fixedImageSlot('cover')` by default and can be marked eager only when the host knows it is visible from first paint. The player is rendition-capped to 720p for public Mux manifests, which is appropriate for card-sized previews and continuation mini-players.

## Integration Pattern

A host should keep its geometry and interaction state outside the surface. The following example illustrates the contract without assuming a particular card implementation:

```tsx
import { VideoHoverPreviewSurface } from '@flamingo-stack/openframe-frontend-core';

function PreviewCard({ url, posterUrl, active, playerMounted }: Props) {
  return (
    <article className="group/card relative aspect-video overflow-hidden">
      <VideoHoverPreviewSurface
        url={url}
        posterUrl={posterUrl}
        active={active}
        playerMounted={playerMounted}
        badge="play"
        posterInView={false}
        preload="metadata"
      />
      <div className="relative z-10">Card metadata and actions</div>
    </article>
  );
}
```

For a standalone card, omit `playerMounted` to enable the surface's near-viewport observer. For a resume card, use continuation mode instead of rendering a second player:

```tsx
<VideoHoverPreviewSurface
  url={url}
  posterUrl={posterUrl}
  active={false}
  continuation
  startTime={resumeTime}
  autoPlay
  startMuted
  onEnded={handleEnded}
  badge="none"
/>
```

## Related Library Responsibilities

The surface composes adjacent OpenFrame Frontend Core responsibilities rather than reimplementing them:

- The shared video primitives provide file playback, hover playback, chromeless layout, preload behavior, muted fallback, and the imperative player handle.
- The shared video helpers provide visitor-acted state and video-related types.
- The Mux-origin helper applies the preview rendition cap.
- The cover-image fallback helper removes failed poster sources and allows the first-frame fallback to take over.
- The near-viewport hook constants define the observer margin used by the self-managed gate.
- The center badge component standardizes the play glyph and host-card hover treatment.

This repository consumes these capabilities from `@flamingo-stack/openframe-frontend-core` at the generated package preview version recorded by the repository ecosystem metadata. Changes to the upstream surface should therefore be reviewed for both library behavior and all application hosts that supply its controlled gates.

## Failure Modes And Maintenance Notes

### Player Does Not Appear

Check whether media is mounted first. With a controlled gate, `playerMounted` must be true. Without one, the root must intersect the near-viewport margin. In either mode, a visitor who has not acted may still see only the poster until the shared visitor signal changes.

### Hover Starts Late

Do not move player mounting into the first hover handler. Mount the player through the shared strip gate or allow near-viewport mounting so the stream can load before hover playback is requested.

### Resume Position Is Lost

Continuation playback depends on the `continuation` key and load-time props. Preserve the mode distinction and do not replace it with a re-propped, already-loaded player.

### Unexpected Network Request

For a fixed widget that must remain network-quiet, provide `preload="none"` and understand that the no-fetch rule applies when the poster fallback resolves to null. A valid poster can still load according to its own eager or lazy policy.

### Clone Receives Interaction

Pass `isClone` for marquee clones. The surface applies `inert` to the media subtree, while the host should also ensure clone-level navigation semantics are not duplicated.

## Testing Guidance

Tests and reviews should cover the state combinations that define the contract:

- Controlled and self-managed mounting are mutually exclusive.
- Continuation mode mounts regardless of hover and viewport state.
- The play badge is hidden while active or in continuation mode.
- Poster load failure reaches the first-frame facade when allowed.
- `preload="none"` with no poster skips the facade.
- Public Mux HLS URLs receive the 720p cap, while tokenized and non-Mux URLs do not.
- Self-managed observers disconnect on cleanup and respond to both entering and leaving the margin.
- Clones receive `inert`.
- Continuation remounts when switching between preview and continuation modes.
- Muted intent, muted-fallback reporting, imperative handles, and end callbacks are forwarded to the player.

## Summary

Features Video Hover Preview is the shared policy boundary for card-sized video previews. It keeps host geometry and interaction ownership outside the media layer, while consolidating poster fallback, first-frame rendering, controlled hover playback, viewport-aware mounting, Mux rendition limits, accessibility treatment for clones, and continuation playback into one implementation. This prevents bite strips, walkthrough cards, widgets, and future video surfaces from drifting into incompatible player behavior.
