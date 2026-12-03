# Features Walkthrough Video

The Features Walkthrough Video module provides a reusable video experience for platform-specific product demonstrations. It is implemented in the OpenFrame Frontend Core library and consumed by applications through two explicit placement presets:

- `FloatingWalkthroughVideo` displays a dismissible, bottom-corner overlay.
- `InlineWalkthroughVideo` displays an in-flow, responsive video block.

Both presets share one internal engine, one state model, and one theater experience. The host supplies video metadata; the module owns playback handoff, autoplay behavior, dismissal, responsive layout, deep linking, accessibility, and media lifecycle coordination.

The implementation is maintained in the [`walkthrough-video.tsx` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/walkthrough-video.tsx) from the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose And Scope

The module solves a specific product-video interaction problem: a visitor should be able to discover a short demonstration, preview it without disrupting the page, open it into a focused theater, and continue from the same playback position when moving between the two surfaces.

Its responsibilities include:

- Selecting file playback or YouTube playback, with YouTube taking precedence when both URLs are supplied.
- Rendering a floating overlay or an inline 16:9 block without forking playback logic.
- Deferring the floating card until after the configured delay and the visitor's first interaction.
- Preserving playback position and user mute intent across card and theater transitions.
- Preventing overlapping audio during open, close, hover, and controlled-host transitions.
- Providing a paused deep-link experience through a query parameter.
- Supporting poster, preview, resume, and theater states without mounting conflicting card players.
- Respecting reduced-motion and data-saving preferences by suppressing hover previews.
- Providing keyboard focus management and screen-reader labels for the dialog and controls.

The module is a presentation and playback coordinator. It does not fetch walkthrough records, resolve host-specific proxy URLs, or define an application route. Those concerns remain with the embedding application or its data-access layer.

## Architecture Overview

The public API deliberately exposes placement-specific components while keeping the implementation private. This prevents callers from combining an overlay-only option with an inline placement and ensures that future fixes to playback behavior apply to both placements.

```mermaid
flowchart TD
    Host["Application Host"] --> Floating["FloatingWalkthroughVideo"]
    Host --> Inline["InlineWalkthroughVideo"]
    Floating --> Engine["Shared Walkthrough Video Engine"]
    Inline --> Engine
    Engine --> Card["Collapsed Card"]
    Engine --> Theater["Radix Dialog Theater"]
    Card --> Preview["VideoHoverPreviewSurface"]
    Theater --> Player["Video Player"]
    Engine --> Storage["Walkthrough Dismissal Storage"]
    Engine --> Preferences["Hydration And Browser Preferences"]
```

### Dependency Responsibilities

The engine assembles functionality from neighboring library capabilities:

| Dependency | Responsibility in this module |
| --- | --- |
| `Video` | Renders file or YouTube playback in the theater, including captions and player controls. |
| `VideoHoverPreviewSurface` | Provides the card's file-based hover or continuation preview. |
| `CardHitLayer` | Provides a full-card activation target without allowing the media layer to swallow clicks. |
| `DialogPrimitive` and shared dialog components | Provide the theater portal, overlay, focus restoration, and close behavior. |
| `UnifiedSkeleton` | Preserves the inline card's 16:9 layout while data or client state is unavailable. |
| Dismissal storage utilities | Persist per-platform, per-video dismissal state. |
| Image sizing utilities | Select a compact poster size for the small card. |
| Hydration utilities | Delay browser-only preference reads until client hydration. |

## Public Components And Data Contract

### Floating Walkthrough Video

`FloatingWalkthroughVideo` is intended for an app shell or site placement. It pins the card to the lower-left corner by default, or to the lower-right corner when the video data specifies `position: 'right'`.

Floating-only options include:

- `appearDelayMs`: Minimum delay before the card can appear. The default is 3,000 milliseconds.
- `dismissal`: Enables cookie-based dismissal by default and allows a custom storage key. Passing `false` removes the dismiss control.
- `hideNearSelector`: Selects an element, such as a footer, near which the overlay fades and pauses.
- `pathname`: Identifies the current host route so the footer observation can be refreshed after navigation.

### Inline Walkthrough Video

`InlineWalkthroughVideo` is an in-flow block whose width is controlled by its parent. The preset fixes the shared engine's overlay-only behavior:

- Appearance delay is zero.
- Dismissal is disabled.
- Fixed positioning, overlay z-index, footer fading, and overlay shadow are omitted.
- The card remains a rounded, bordered 16:9 block.

### Walkthrough Video Data

The host-facing video record has the following shape:

```typescript
interface WalkthroughVideoData {
  id?: string | number;
  mainVideoUrl?: string | null;
  youtubeUrl?: string | null;
  posterUrl?: string | null;
  captionsUrl?: string | null;
  title?: string | null;
  presenterAvatarUrl?: string | null;
  position?: 'left' | 'right' | null;
}
```

Important contract details:

- `youtubeUrl` wins over `mainVideoUrl` in the theater.
- The card only previews `mainVideoUrl`; YouTube cards remain poster-based until opened.
- `captionsUrl` is expected to be a relative VTT path that the embedding host has made reachable through its proxy.
- `id` is used to distinguish a dismissed video from a newly supplied video.
- `position` affects floating placement only.
- A missing record, or a record with neither video URL, renders no playable widget.

### Shared Control Options

Both presets accept the following shared options:

| Option | Behavior |
| --- | --- |
| `video` | Video data, or `null` while data is loading. |
| `open` | Optional controlled theater state. |
| `onOpenChange` | Notification for theater state changes. |
| `defaultOpen` | Initial uncontrolled theater state. |
| `defaultOpenPaused` | Starts the initial theater session paused. |
| `deepLinkParam` | Query-parameter name that opens the theater paused on the first client render. An empty string disables it. |
| `autoPlayCard` | Starts a file-based inline card in muted continuation mode. |
| `label` | Generic accessible and visual fallback label. |
| `className` | Additional class names for the rendered placement. |

## Placement Behavior

```mermaid
flowchart LR
    Data["Video Data"] --> Choice{"Placement?"}
    Choice -->|"Floating"| Delay["Delay And First Interaction Gate"]
    Choice -->|"Inline"| Layout["Immediate In-Flow Layout"]
    Delay --> Corner["Bottom Corner Card"]
    Layout --> Block["Parent-Width 16:9 Card"]
    Corner --> Open["Open Theater"]
    Block --> Open
    Open --> Dialog["Centered Theater Dialog"]
```

### Floating Placement

The floating card:

- Takes no page layout space.
- Uses a fixed bottom corner container.
- Applies safe-area padding at the bottom of devices with an inset.
- Renders below the chat dock using the module's dedicated z-index.
- Appears only after the delay and after `scroll`, `pointerdown`, or `keydown`.
- Uses an intersection observer to fade and pause near the configured selector.
- Supports dismissal that is scoped by both storage key and video identifier.

The first-interaction gate is intentional. A timer alone cannot guarantee that a late poster will not become the page's Largest Contentful Paint candidate. Waiting until interaction has occurred ensures that the visitor has already engaged with the page before the overlay is introduced.

### Inline Placement

The inline card:

- Fills the host width while preserving a 16:9 aspect ratio.
- Uses a skeleton with the same dimensions before the player mounts, preventing layout shift.
- Does not wait for first interaction.
- Does not fade near a footer or other selector.
- Does not expose dismissal, because removing an in-flow block would leave a hole in the host layout.

## Playback State Model

The implementation uses derived state rather than independent booleans for mutually exclusive card modes. The card has exactly one of these modes:

| Mode | Meaning | Card player |
| --- | --- | --- |
| `poster` | No card player is active. | Not active. |
| `preview` | A file video is active because the pointer or keyboard focus is engaging the card. | Hover preview. |
| `resume` | A theater close left a continuation snapshot. | Continuation player. |

The theater is independent of card visibility, so a controlled host can open it before the floating card appears or after the card has been dismissed.

```mermaid
stateDiagram-v2
    [*] --> Poster
    Poster --> Preview: Mouse hover or keyboard intent
    Preview --> Theater: Activate card
    Theater --> Resume: Close before completion
    Theater --> Poster: Close after completion or near start
    Resume --> Theater: Activate continuation
    Resume --> Poster: Playback ends
    Preview --> Poster: Pointer leaves or focus leaves
    Poster --> Theater: Host open or deep link
```

### State Invariants

The following invariants are central to correctness:

- A resume player and a hover preview are never mounted at the same time.
- Clearing `handoff` means that the continuation player is unmounted; it must not be used merely to represent a paused state.
- `cardMuted` and `cardPaused` describe transport state and remain represented by visible toggles in both values.
- `cardFallback` describes autoplay policy feedback, not user intent.
- `userMuted` records explicit mute intent separately from a browser-forced autoplay mute.
- `handoff` describes the theater-to-card continuation snapshot, including time, mute state, and whether playback was active.
- A completed video reopens from the beginning rather than from its final frame or an older continuation anchor.

## Theater Handoff And Audio Coordination

The theater is a pure video stage inside a Radix dialog. It has no summary card chrome and uses the player's own controls and captions. The dialog is centered and constrained to keep a 16:9 stage visible on short viewports.

### Opening The Theater

The card activation sequence is deliberately synchronous where audio is involved:

1. Read the live card player before changing its mode.
2. Pause the live card player on pointer down or keyboard activation.
3. Determine the live source from continuation mode first, then preview mode.
4. Read its current time and mute state.
5. Reset the YouTube suspension flag.
6. Clear the continuation snapshot so the card player unmounts.
7. Commit the theater open transition.
8. Construct the theater using the captured time and mute state.

This ordering prevents a click from briefly playing the card and theater at once. It also prevents a stale, permanently mounted preview from being selected when the current card is only a poster.

### Closing The Theater

When the card owns the close transition, the engine snapshots and pauses the theater before committing the close. When a controlled host changes `open` externally, a layout effect performs the falling-edge snapshot while the Radix content is still mounted.

The close result is:

- A `null` handoff when the video finished or is effectively at the beginning.
- A playing handoff when the theater was actively playing.
- A paused handoff when the visitor paused at a meaningful position.

YouTube playback uses suspension rather than an imperative file-player pause because the active media is hosted in an iframe-backed player.

```mermaid
sequenceDiagram
    participant Visitor
    participant Card
    participant Engine
    participant Theater
    Visitor->>Card: Press or click activation
    Card->>Engine: Pointer down and open request
    Engine->>Card: Pause live card player
    Engine->>Engine: Capture time and mute intent
    Engine->>Theater: Mount dialog with captured seed
    Visitor->>Theater: Close or press Escape
    Theater->>Engine: Close request
    Engine->>Theater: Snapshot and pause or suspend
    Engine->>Card: Store continuation handoff
    Card->>Visitor: Show resume player or poster
```

## Autoplay, Preferences, And Deep Links

### Autoplay Policy

The card supports muted autoplay fallback. If the browser blocks autoplay, the card exposes a play or unmute action rather than hiding the only way to recover. The mute toggle remains available in both states so the user can reverse an action.

The theater distinguishes two cases:

- A user-muted video remains intentionally muted when opened.
- A browser-forced autoplay mute does not become standing user intent.

This distinction prevents a blocked hover preview from causing every later theater session to open silently.

### Reduced Motion And Data Saving

After hydration, the module checks:

- `prefers-reduced-motion: reduce`.
- `navigator.connection.saveData`.
- Effective connection types `2g` and `slow-2g`.

When either preference indicates that preview playback should be suppressed, the card does not start hover playback. The theater remains available through normal activation or host control.

### Deep-Link Opening

The `deepLinkParam` option defaults to the library's walkthrough query parameter. The parameter is presence-based: any value counts. It is read once during the first client render, not during an effect, so the theater can be initialized in its correct paused mode.

A deep-linked theater:

- Opens immediately on the client.
- Starts paused.
- Avoids unrequested audio and motion.
- Lets the visitor activate playback from the theater.
- Does not cause the server-rendered markup to differ, because the theater is portal-based and the server renders it closed.

## Dismissal And Visibility

Dismissal is enabled for the floating preset and disabled for the inline preset. When enabled, the storage record combines the configured storage key with the current video identifier. This means dismissing one video does not suppress a later video with a different identifier.

The floating card can also be hidden near a selector, normally the footer. The observer state is tagged with the conditions under which it was measured, including placement, selector, route identity, and mounted state. When those conditions change, the prior observation is no longer treated as authoritative.

When hidden near the selector, the card:

- Fades to zero opacity.
- Becomes pointer-inert.
- Pauses any mounted card player.
- Clears hover intent so audio cannot continue behind an unreachable card.

## Accessibility And Interaction Design

The module includes several accessibility safeguards:

- The theater is a dialog with a screen-reader-only title.
- Opening prevents the dialog's default focus target and moves focus to the close button.
- Closing allows Radix to restore focus to the card activation target.
- A close latch prevents restored focus from being misinterpreted as new keyboard hover intent.
- The full-card activation surface has an accessible label that includes the video title when available.
- Mute, play, dismiss, and close controls have explicit labels and titles.
- The media layer is pointer-transparent, so idle media cannot intercept activation.
- Keyboard focus can activate preview transport controls without requiring a mouse.
- The mobile layout removes the large center glyph when it cannot fit, while retaining the smaller corner controls.

The title pill is visual context only. It is separate from the full-card hit layer so that the activation surface remains full-bleed and the title position remains deterministic.

## Rendering And Loading Behavior

The component returns early for loading-scope states, missing video data, and records without a playable URL.

For inline placement, the loading path renders `InlineWalkthroughVideoSkeleton`, which uses the same aspect-ratio, width, border, and radius classes as the collapsed card. This keeps the surrounding layout stable while video data or hydration-dependent state resolves.

For floating placement, the card does not reserve page space. Before it is eligible to mount, the page remains unchanged.

Poster handling is placement-aware:

- The theater receives the supplied poster URL.
- The small file-preview card requests a compact resized poster using the host's image sizing utilities.
- File preview uses `preload="none"` and is marked in view because the pinned card may otherwise be the largest newly painted element.

## Integration Guidance

A host should provide a stable video record and mount the appropriate preset for the desired layout.

```tsx
<FloatingWalkthroughVideo
  video={walkthroughVideo}
  pathname={pathname}
  onOpenChange={setWalkthroughOpen}
/>

<InlineWalkthroughVideo
  video={walkthroughVideo}
  defaultOpenPaused
/>
```

Recommended integration practices:

1. Keep `id` stable for the lifetime of a video record.
2. Supply both a poster and a title when available.
3. Pass already-proxied media URLs when the host data layer owns media proxying.
4. Use controlled `open` only when the host genuinely owns theater visibility.
5. Use `defaultOpenPaused` or a deep-link parameter for non-gesture entry points.
6. Do not implement a second card player or a second dismissal mechanism around the preset.
7. Pass a route identity to floating placement when the host navigation can change without a full page reload.
8. Keep caption URLs reachable from the embedding application's media route.

## Operational Scenarios

### Video Data Arrives After Mount

The component waits for a non-null video record before reading dismissal state and starting the appearance timer. This prevents a dismissed placeholder identity from flashing before the actual record arrives.

### The Visitor Pauses And Closes

The theater stores a paused handoff. The card remains able to resume or reopen, and hover preview is not permanently disabled merely because a continuation snapshot exists.

### The Visitor Switches Tabs

When a resume card is active and the document becomes hidden, the player pauses in place and retains its timestamp. The handoff is not cleared, so returning to the tab does not destroy the card transport state.

### A Host Closes A Controlled Theater

The layout-effect falling-edge path reads the still-mounted theater handle, pauses it, captures position and mute intent, and stores the handoff before Radix removes the dialog content.

### Autoplay Is Blocked

The card reports a fallback state and exposes a play or unmute action. Browser-forced mute is not promoted to user intent, so opening the theater does not unexpectedly inherit silence.

### The Visitor Uses Reduced Motion Or Data Saving

Hover preview is suppressed, but the card and theater remain available through explicit activation and host-controlled opening.

## Maintenance Notes

The module's own source comments describe several recurring classes of regression that future changes should preserve:

- Do not add booleans when a derived discriminant can express card mode.
- Do not read a render-scoped mode value from a memoized event callback when a committed ref is required.
- Do not clear a continuation snapshot to represent pause.
- Do not hide a control based on the same state that the control changes.
- Do not move theater close snapshotting to a passive effect; the player may already be unmounted.
- Do not treat autoplay fallback mute as explicit user mute.
- Do not allow media layers to intercept the activation click.
- Keep inline and floating defaults in their public wrappers rather than repeating them at call sites.

## Testing Considerations

Tests and manual verification should cover the state transitions rather than only static rendering:

- Floating appearance waits for both delay and first interaction.
- Inline appearance does not wait for either condition.
- A dismissed video remains hidden, while a new video identifier reappears.
- Hover preview opens the theater at the current time.
- A paused theater closes into a resumable card.
- A completed theater closes to a poster and reopens from the beginning.
- Controlled open and close transitions preserve the same handoff semantics as user-driven transitions.
- File and YouTube playback use their respective card and theater rules.
- A blocked autoplay state exposes a working recovery action.
- Mute and play controls remain reversible in every card-player state.
- Reduced-motion and data-saving preferences suppress preview playback.
- Deep links open paused without server-rendering differences.
- Escape close does not restart hover preview when Radix restores focus.
- Footer visibility pauses and pointer-disables a floating card.
- Inline layout remains stable while its skeleton changes to the player.

## Summary

Features Walkthrough Video is a shared, state-driven media widget rather than two independent video components. `FloatingWalkthroughVideo` and `InlineWalkthroughVideo` provide clear placement contracts, while the private engine coordinates card playback, theater playback, audio exclusivity, continuation snapshots, browser policy, dismissal, accessibility, and responsive behavior. The result is a consistent walkthrough experience across application shells, in-page content, and embedding hosts.