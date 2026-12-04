# Features Entity Video Section

The Features Entity Video Section module is a reusable detail-page presentation component from the `@flamingo-stack/openframe-frontend-core` artifact. It composes full-video playback, highlight playback, captions, an optional Markdown summary, and a strip of video bites into one entity-oriented section.

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by this frontend's web application. The source is available in [`entity-video-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/entity-video-section.tsx).

## Purpose and Scope

Features Entity Video Section provides the orchestration layer around entity video content. It does not implement a second video player. Instead, it resolves which media should be displayed and delegates playback to the shared `Video` primitive.

The section is responsible for:

- Choosing YouTube over an uploaded main video when both are supplied.
- Showing a tabbed Full Video and Highlights experience when both media types exist.
- Rendering a single player when only one video source exists.
- Resolving caption URLs from explicit props or an entity identity.
- Rendering an optional Markdown summary through a renderer supplied by the host application.
- Rendering optional video bites through `VideoBitesStrip`.
- Returning no UI when no video, summary, or video bites are available.
- Providing a loading-scope skeleton that preserves the eventual player or tab layout.

## Module Boundary

The module is a client-side React component. Its public contract is represented by `EntityVideoSectionProps`, while the visual and behavioral implementation is the `EntityVideoSection` component in the same source file.

The component belongs to the library artifact rather than application-local source. The frontend consumes the pinned preview package version `@flamingo-stack/openframe-frontend-core@0.0.977` from `openframe-oss-lib`.

```mermaid
flowchart LR
    HostApp["Host application"] --> Section["EntityVideoSection"]
    Section --> CaptionHook["useCaptions"]
    Section --> LoadingScope["useLoadingScope"]
    Section --> Video["Video playback primitive"]
    Section --> Bites["VideoBitesStrip"]
    Section --> Markdown["Injected Markdown renderer"]
    Video --> Sources["YouTube, Mux HLS, or MP4"]
    Bites --> Teasers["Video teaser data"]
```

## Public Contract

`EntityVideoSectionProps` exposes content, playback, captions, loading, and navigation inputs.

### Media Inputs

| Prop | Type | Role |
|---|---|---|
| `mainVideoUrl` | `string` or `null` | Uploaded full-video URL. |
| `youtubeUrl` | `string` or `null` | YouTube full-video URL. It takes precedence over `mainVideoUrl`. |
| `highlightVideoUrl` | `string` or `null` | AI-generated highlight video URL. |
| `mainVideoPoster` | `string` or `null` | Poster for the full video. |
| `highlightVideoThumbnail` | `string` or `null` | Poster for the highlight video. |
| `title` | `string` | Full-video title passed to the player. Defaults to `Video`. |
| `priority` | `boolean` | Requests eager poster loading for the full-video player when true. |

### Summary and Video Bites

| Prop | Type | Role |
|---|---|---|
| `videoSummary` | `string` or `null` | Markdown summary displayed below the player. |
| `MarkdownRenderer` | React component | Host-provided renderer used for the summary. The summary is not rendered when this component is absent. |
| `videoBites` | `VideoTeaser[]` | Collection of teaser moments. |
| `bitesTitle` | `string` | Heading for the bites strip. Defaults to the shared `Key Moments` title. |
| `filterPublishedBites` | `boolean` | Controls whether the bites strip filters to published items. Defaults to true. |
| `bitesProfile` | `VideoBiteStripProfile` or `null` | Section-level profile shown in the strip hover overlay. |
| `bitesHref` | `string` | Navigation target for the strip footer. |
| `bitesHeaderSlot` | React node | Custom content placed between the bites heading and strip. |
| `onBiteNavigate` | callback | Fallback navigation handler for bites without their own navigation behavior. |
| `bitesAutoScroll` | `boolean` | Enables marquee auto-scroll for the strip. Defaults to true. |

### Captions and Loading

| Prop | Type | Role |
|---|---|---|
| `captionsUrl` | `string` or `null` | Explicit VTT URL for the full video. |
| `highlightCaptionsUrl` | `string` or `null` | Explicit VTT URL for the highlight video. |
| `captionsEntity` | `{ type: string; id: string \| number }` or `null` | Entity identity used to derive both caption URLs through the runtime caption service. |
| `skeletonTabs` | `boolean` | Causes the loading state to preserve the two-tab layout. Defaults to false. |

## Rendering Decision Tree

The component performs its main decisions in a fixed order:

1. Read loading state from `useLoadingScope`.
2. If loading, render the section skeleton immediately.
3. Resolve caption URLs, with explicit URLs taking precedence over derived URLs.
4. Determine whether full video, highlights, summary, or bites exist.
5. Return `null` when none of those content sources are available.
6. Resolve the full-video source and its player kind.
7. Render two tabs when both a full video and highlight video are present.
8. Otherwise render the available single video.
9. Append the summary when both summary content and a Markdown renderer exist.
10. Append the video bites strip when at least one bite exists.

```mermaid
flowchart TD
    Start["Receive section props"] --> LoadingCheck{{"Loading scope active?"}}
    LoadingCheck -->|"Yes"| Skeleton["Render player or tab skeleton"]
    LoadingCheck -->|"No"| Captions["Resolve explicit or derived captions"]
    Captions --> ContentCheck{{"Any video, summary, or bites?"}}
    ContentCheck -->|"No"| Empty["Render nothing"]
    ContentCheck -->|"Yes"| FullSource["Resolve YouTube before uploaded video"]
    FullSource --> BothVideoCheck{{"Full video and highlights?"}}
    BothVideoCheck -->|"Yes"| Tabs["Render Full Video and Highlights tabs"]
    BothVideoCheck -->|"No"| SingleVideo["Render available single player"]
    Tabs --> Summary["Optionally render Markdown summary"]
    SingleVideo --> Summary
    Summary --> BitesCheck{{"Video bites present?"}}
    BitesCheck -->|"Yes"| Bites["Render VideoBitesStrip"]
    BitesCheck -->|"No"| Complete["Finish section"]
    Bites --> Complete
```

## Video Source Selection

The section distinguishes between the source-selection policy and the player implementation:

- `youtubeUrl` and `mainVideoUrl` together define whether a full video exists.
- When both are present, `youtubeUrl` wins.
- A YouTube-selected full video is passed to `Video` with `kind="youtube"`.
- An uploaded full video is passed with `kind="auto"`, allowing the shared player to choose the applicable file or streaming strategy.
- Highlight playback is passed without an explicit kind, allowing the shared player to resolve it from the URL.
- The wrapper renders only one resolved source per player instance.

This keeps source precedence in the section while leaving YouTube facades, Mux HLS playback, MP4 fallback, posters, and playback failure handling in the shared `Video` component.

```mermaid
flowchart LR
    YouTube["youtubeUrl"] --> Priority["YouTube precedence"]
    Main["mainVideoUrl"] --> Priority
    Priority --> FullPlayer["Full-video Video instance"]
    Highlight["highlightVideoUrl"] --> HighlightPlayer["Highlight Video instance"]
    FullPlayer --> Kind["youtube or auto kind"]
```

## Caption Resolution

Captions support two host integration styles:

1. **Explicit URLs:** detail-page hosts can pass `captionsUrl` and `highlightCaptionsUrl` when they already have the entity's SRT-related fields.
2. **Entity-derived URLs:** chat-card hosts can pass `captionsEntity` instead. The component calls `useCaptions().forEntityId(type, id)` and obtains both URLs from the runtime captions base.

The nullish-coalescing policy means an explicitly supplied URL wins when present. A missing explicit URL can still fall back to the corresponding derived URL. The resolved URL is passed to `Video`, which renders it through the native track mechanism.

```mermaid
sequenceDiagram
    participant Host as "Host application"
    participant Section as "EntityVideoSection"
    participant Captions as "useCaptions"
    participant Player as "Video"

    Host->>Section: "Pass explicit URLs or captionsEntity"
    Section->>Captions: "Derive URLs when entity identity exists"
    Captions-->>Section: "Full and highlight caption URLs"
    Section->>Player: "Pass resolved captionsUrl"
    Section->>Player: "Pass resolved highlightCaptionsUrl"
    Player-->>Host: "Render native VTT tracks"
```

## Full Video and Highlights Tabs

When both a full video and a highlight video are available, the component renders a `Tabs` container with two static labels:

- **Full Video:** uses the resolved YouTube or uploaded full-video source, its poster, title, full-video captions, centered layout, and optional priority hint.
- **Highlights:** uses the highlight source, highlight thumbnail, highlight captions, and centered layout.

The default tab is Full Video. The tab list and tab content use shared constants so the normal section and its skeleton preserve the same geometry.

When only one video exists, no tabs are introduced. This avoids presenting a navigation control for a single media choice.

## Summary Rendering

The summary is rendered after the video area. It requires both `videoSummary` and `MarkdownRenderer`:

- The heading is `Summary`.
- The host owns the Markdown implementation and its policy for links, rich content, and sanitization.
- The section constrains overflow and applies the shared section-heading styling.
- If summary text exists but no renderer is supplied, the section omits the summary rather than displaying raw Markdown.

## Video Bites Rendering

When `videoBites` contains at least one item, the section delegates the entire strip to `VideoBitesStrip`. It forwards the title, publication filtering, profile, destination, header slot, navigation fallback, and auto-scroll preference.

This delegation preserves a separation of concerns:

- Features Entity Video Section decides whether the entity has bite content.
- `VideoBitesStrip` manages bite presentation, cards, scrolling, and bite-level interaction.
- The `VideoTeaser` model supplies the bite data shape.

## Loading Behavior

The component reads loading state from `useLoadingScope` before evaluating content props. This is important because loading records commonly provide empty or incomplete props.

- With `skeletonTabs=false`, the section renders a centered loading `Video`.
- With `skeletonTabs=true`, it renders the actual Full Video and Highlights tab row around a centered loading `Video`.
- The tab skeleton is marked `aria-hidden` and `inert`, so placeholder controls are not exposed as interactive content.
- Skeleton class constants are shared with the loaded state, reducing layout shift when the record becomes available.

## Component Interaction

```mermaid
classDiagram
    class EntityVideoSection {
        +EntityVideoSectionProps props
        +resolveCaptionUrls()
        +selectFullVideo()
        +renderVideoContent()
    }
    class EntityVideoSectionProps {
        +string mainVideoUrl
        +string youtubeUrl
        +string highlightVideoUrl
        +string videoSummary
        +VideoTeaser[] videoBites
        +string captionsUrl
        +EntityIdentity captionsEntity
    }
    class Video {
        +renderPlayback()
        +renderCaptions()
    }
    class VideoBitesStrip {
        +renderBites()
        +handleNavigation()
    }
    class CaptionsRuntime {
        +forEntityId(type, id)
    }
    class MarkdownRenderer {
        +render(content)
    }
    EntityVideoSection --> EntityVideoSectionProps
    EntityVideoSection --> Video
    EntityVideoSection --> VideoBitesStrip
    EntityVideoSection --> CaptionsRuntime
    EntityVideoSection --> MarkdownRenderer
```

## Dependencies and Responsibilities

| Dependency | Responsibility in this module |
|---|---|
| `Video` | Single-source playback abstraction for YouTube, streaming, and file-backed video. |
| `useCaptions` | Derives caption URLs from entity identity when explicit URLs are unavailable. |
| `useLoadingScope` | Signals record-loading mode and selects the skeleton path. |
| `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` | Provides accessible full-video and highlight navigation. |
| `VideoBitesStrip` | Displays teaser moments and owns bite-strip presentation. |
| `VideoTeaser` | Defines the input model for video bites. |
| `VideoBiteStripProfile` | Defines profile data used by bite hover overlays. |
| `SECTION_HEADING_CLASS` | Keeps the summary heading consistent with other page sections. |
| `cn` | Combines class names for the tab skeleton container. |

## Integration Guidance

A host application should:

1. Pass at least one of `youtubeUrl`, `mainVideoUrl`, or `highlightVideoUrl` for video output.
2. Prefer explicit caption URLs when the host already owns the entity caption fields.
3. Pass `captionsEntity` for contexts such as chat cards that only have an entity type and identifier.
4. Supply `MarkdownRenderer` when summaries are expected to be shown.
5. Set `skeletonTabs` to true only when the loading record is known to support both full and highlight videos.
6. Provide `onBiteNavigate` when the host needs a navigation fallback for teaser items.
7. Keep video-source precedence out of host wrappers; the section already guarantees YouTube precedence.

## Edge Cases and Invariants

- Empty strings are treated as absent because source checks use truthiness.
- A summary alone can produce a section even when there is no video.
- Video bites alone can produce a section even when there is no video or summary.
- A summary is intentionally omitted without an injected Markdown renderer.
- Explicit caption props override derived caption URLs independently for full and highlight media.
- The full-video player receives the `priority` hint; the highlight player receives it only in the highlight-only branch, not in the two-tab highlight branch.
- The component does not render a fallback error panel itself. Playback failures remain the responsibility of the shared player.
- The section returns `null` for an entirely empty, non-loading state.

## Source and Ownership

The implementation and `EntityVideoSectionProps` definition come from the OpenFrame OSS Library:

- [Entity Video Section source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/entity-video-section.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `0.0.977` preview package
- Runtime consumer: this repository's `apps/web` frontend

The module tree identifies `EntityVideoSectionProps` as the core component for this module. The source file also exports the `EntityVideoSection` implementation and its internal loading skeleton.