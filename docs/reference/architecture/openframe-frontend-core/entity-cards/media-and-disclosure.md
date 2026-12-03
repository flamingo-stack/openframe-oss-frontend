# Media And Disclosure

The Media And Disclosure module provides the media-bearing and state-preserving card primitives used by chat entity cards. It combines a sentinel for block-level card content, a reusable disclosure state machine for optional content, a video presentation adapter, an image placeholder, and a tombstone card for deleted records.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed at runtime by the web application in this repository. The documented source is the pinned OpenFrame OSS Library revision [7a569d782b661df3a80986fb78063b66ec1c244b](https://github.com/flamingo-stack/openframe-oss-lib/tree/7a569d782b661df3a80986fb78063b66ec1c244b).

## Purpose And Scope

Media And Disclosure addresses five related chat rendering concerns:

- Preserving valid placement for block-level entity-card content with `BlockCard`.
- Letting a card expose optional media without loading or displaying it until requested.
- Mapping heterogeneous record fields into a normalized video reference.
- Reusing the shared entity video player for chat and detail-page consistency.
- Keeping deleted records visible as non-interactive tombstones instead of leaving gaps in a conversation.

The module is presentation-oriented. It does not fetch records, navigate to deleted entities, or perform independent video URL sanitization. It receives hydrated record data or a `ChatRef` from the surrounding chat-card dispatch pipeline.

## Architecture Overview

```mermaid
flowchart TD
    Registry["Chat card registry and dispatcher"] --> Block["BlockCard sentinel"]
    Registry --> Disclosure["Disclosure state and actions"]
    Registry --> Deleted["DeletedDataCard"]
    Disclosure --> Source["Record media fields"]
    Source --> Normalize["videoFromItem normalization"]
    Normalize --> VideoRef["Video ChatRef"]
    VideoRef --> VideoCard["ChatVideoEntityCard"]
    VideoCard --> EntityVideo["EntityVideoSection"]
    EntityVideo --> Player["Video and media playback"]
    Source --> Placeholder["BlogImagePlaceholder"]
```

`BlockCard` participates in dispatch rather than rendering a visible wrapper. The disclosure components manage user-controlled expansion. `ChatVideoEntityCard`, `BlogImagePlaceholder`, and `DeletedDataCard` render the resulting content or state.

## Component Inventory

| Component | Responsibility | Rendering Model |
| --- | --- | --- |
| `BlockCard` | Marks a renderer result as block-level content for the chat message renderer | Returns `null`; the host inspects element identity and draws `children` |
| `ChatCardDisclosureButton` | Presents the closed or open action for optional card content | Footer action with icon, label, chevron, and accessibility state |
| `useChatCardDisclosure` | Owns open, mounted, and close-animation lifecycle | Returns an action and an optional panel |
| `ChatCardDisclosureRow` | Provides disclosure UI when no parent card owns the footer | Renders an action row and expandable panel |
| `ChatVideoEntityCard` | Adapts a `ChatRef` into the shared video section | Renders player and media tabs without duplicate card chrome |
| `BlogImagePlaceholder` | Displays a lazy cover image or resolved OG placeholder | Inline-valid image slot with graceful error hiding |
| `DeletedDataCard` | Represents an entity that has been removed | Muted, non-interactive tombstone card |

## Block-Level Card Placement

`BlockCard` is a type-identity sentinel. Its `children` represent content such as a header, a video section, or another block-level element. The component itself deliberately returns `null`; the chat message renderer recognizes the element and extracts the children for the block-level portion of the message.

This design separates two concerns:

1. Entity-card renderers can return a semantic marker that describes the content model.
2. The message renderer remains responsible for placing block content where it is valid in the generated message markup.

The optional `inline` property describes a compact representation of the same record. The sentinel does not render that property itself; the host may use it when a record has both inline and block representations.

## Disclosure Model

The disclosure system supports one content kind today: `VIDEO`. The registry is intentionally data-driven. Each kind supplies:

- `label`, used while closed.
- `openLabel`, used while open.
- An icon.
- `fromItem`, which discovers and normalizes content on a fetched record.
- `render`, which turns the normalized `ChatRef` into React content.

```mermaid
flowchart LR
    Item["Fetched record"] --> Discover["chatCardDisclosureOf"]
    Discover --> Kind["VIDEO disclosure kind"]
    Kind --> Ref["Normalized ChatRef or null"]
    Ref --> Hook["useChatCardDisclosure"]
    Hook --> Action["Footer action or row action"]
    Hook --> Panel["Animated disclosure panel"]
    Panel --> Render["Kind renderer"]
```

### Record Discovery And Normalization

`videoFromItem` reads both metadata and canonical record fields. It selects the first non-empty value for each logical property:

- Main video: `metadata.videoUrl`, `custom_video_url`, or `main_video_url`.
- YouTube video: `metadata.youtubeUrl`, `youtube_url`, or `testimonial_video_url`.
- Highlight video: `metadata.highlightVideoUrl` or `highlight_video_url`.
- Main poster: `metadata.videoPoster`, `main_video_thumbnail`, `highlight_video_thumbnail`, or `featured_image`.
- Highlight poster: `metadata.highlightVideoPoster` or `highlight_video_thumbnail`.

If no main, YouTube, or highlight video URL exists, discovery returns `null`. Poster-only records therefore do not create an actionable video disclosure. When content is found, the function copies the original `ChatRef` and merges normalized media fields into its metadata, avoiding mutation of the source reference.

`chatCardDisclosureOf` iterates the registered disclosure kinds and returns the first kind with content. This allows additional media kinds to be added later without changing the caller's discovery contract.

### Action Behavior

`ChatCardDisclosureButton` uses the disclosure specification to switch between `Watch video` and `Hide video`. It renders a playback icon and an `ExpandChevron`, sets `aria-expanded`, and derives an accessible label that includes the record title when available.

The click handler prevents the surrounding card link from navigating and stops propagation before invoking the toggle callback. This is essential because the action is commonly placed inside a clickable entity card.

### Reserved Layout Slot

When a card type can carry video but a particular record does not, callers can invoke `useChatCardDisclosure` with `reserve: true`. The hook then returns an invisible, inert action slot. The reserved slot keeps card footers aligned without presenting an unreachable control.

When no content exists and reservation is disabled, both action and panel are `null`.

### Mounting And Unmounting

The hook maintains two related states:

- `open` controls the expanded or collapsed visual state.
- `mounted` keeps the panel in the tree from the first open until the close transition finishes.

On first open, the panel mounts before the expansion animation. On close, it remains mounted until `onTransitionEnd` clears `mounted`. This prevents abrupt removal during the collapse and ensures a closed video player is not left playing invisibly.

`DisclosurePanel` delegates height animation to `useCollapsible`. The resulting panel is placed below the card or below its standalone action row.

## Video Rendering

`ChatVideoEntityCard` is the disclosure renderer for `VIDEO`. It reads the normalized metadata fields from `ChatRef` and passes them to `EntityVideoSection`:

- `videoUrl` becomes `mainVideoUrl`.
- `youtubeUrl` becomes `youtubeUrl`.
- `highlightVideoUrl` becomes `highlightVideoUrl`.
- `videoPoster` becomes `mainVideoPoster`.
- `highlightVideoPoster` becomes `highlightVideoThumbnail`.

It also derives the captions entity type from the `ChatRef` document type and supplies the record identifier. Caption lookup therefore remains runtime-driven rather than requiring caption data in the chat payload.

```mermaid
sequenceDiagram
    participant Reader
    participant Card as Chat card
    participant Hook as Disclosure hook
    participant Video as Chat video card
    participant Section as Entity video section
    Reader->>Card: Selects Watch video
    Card->>Hook: Toggles open state
    Hook->>Video: Mounts normalized ChatRef
    Video->>Section: Supplies main, highlight, poster, and captions identity
    Section->>Section: Chooses player and tab presentation
    Section-->>Reader: Displays requested media
    Reader->>Card: Selects Hide video
    Card->>Hook: Toggles closed state
    Hook->>Video: Collapses, then unmounts after transition
```

The chat video card intentionally omits title, date, Ask controls, video summary, and video bites. The compact entity card or assistant text already supplies the surrounding context, while `EntityVideoSection` supplies the shared playback behavior. This avoids duplicating card chrome and keeps chat answers compact.

URL safety and player routing remain the responsibility of the downstream video implementation. `ChatVideoEntityCard` only verifies that metadata values are non-empty strings before passing them onward.

## Image Placeholder Behavior

`BlogImagePlaceholder` provides a cover-image slot for blog-style cards. Its behavior is intentionally defensive:

1. A `null` or empty URL returns no element.
2. A valid URL renders a lazy, unoptimized image using the shared card image-size token.
3. The title becomes the accessible image alternative text through `Cover image for [title]`.
4. If the image fails to load, the error handler hides the failed image so the background remains clean.

The outer element is a `span` with block display. This preserves inline-content validity when the placeholder is inserted into a markdown paragraph while retaining block-like sizing and layout behavior.

## Deleted Record Presentation

`DeletedDataCard` is a pure presentation component for records that can no longer resolve. It accepts a title, an entity label, an optional recovery note, and an optional class name. It does not fetch, navigate, or attempt to reconstruct the deleted object.

The card renders:

- A trash icon.
- A muted, struck-through title.
- A metadata line such as `ClickUp task deleted`.
- Optional recovery guidance appended to the metadata line.

When no title is available, it derives a fallback such as `Deleted item` from the entity label. The default label is `Item`. Reduced opacity and secondary text styling make the tombstone visually distinct while preserving conversation history.

```mermaid
flowchart TD
    Ref["Deleted ChatRef"] --> Data["Title, entity label, recovery note"]
    Data --> Tombstone["DeletedDataCard"]
    Tombstone --> Icon["Trash icon"]
    Tombstone --> Title["Muted struck-through title"]
    Tombstone --> Meta["Deletion and recovery metadata"]
```

## Component Interaction Contracts

### `useChatCardDisclosure`

Callers provide a disclosure kind and either a content `ChatRef` or `null`. The hook returns two renderable values:

- `action`, for a card footer or standalone row.
- `panel`, for the content below the card or row.

Use `reserve: true` only when the surrounding card type supports the disclosure and layout stability is required. A non-null `ChatRef` creates the interactive action and manages the full lifecycle.

### `ChatCardDisclosureRow`

Use this component for content represented by a record link that has no card footer of its own. It composes the same hook, places the action beside the record title, and renders the panel below.

### `ChatVideoEntityCard`

Pass a `ChatRef` whose metadata contains at least one of `videoUrl`, `youtubeUrl`, or `highlightVideoUrl`. The component is designed for normalized references produced by the disclosure registry, although it defensively treats non-string metadata as absent.

### `BlogImagePlaceholder`

Pass a resolved image URL and a human-readable title. The component owns lazy loading and broken-image recovery but does not resolve the URL itself.

### `DeletedDataCard`

Pass presentation data only. The component is appropriate when the underlying entity is unavailable and the conversation must retain a visible record of what was removed.

## State And Data Flow

```mermaid
flowchart TD
    Record["Hydrated entity record"] --> Fields["Metadata and canonical media fields"]
    Fields --> Extract["First non-empty media extraction"]
    Extract --> HasVideo{{"Video URL available?"}}
    HasVideo -->|"No"| Reserved["No action or reserved invisible slot"]
    HasVideo -->|"Yes"| Ref["Media ChatRef"]
    Ref --> Closed["Closed disclosure action"]
    Closed --> Open{{"Reader opens disclosure?"}}
    Open -->|"No"| Closed
    Open -->|"Yes"| Mounted["Mount and animate panel"]
    Mounted --> Playback["Render shared video section"]
    Playback --> Close{{"Reader closes disclosure?"}}
    Close -->|"No"| Playback
    Close -->|"Yes"| Unmount["Collapse, then unmount"]
```

## Accessibility And Layout Considerations

- Disclosure actions expose expanded state through `aria-expanded` and include the record title in the accessible label when available.
- Disclosure clicks do not activate the parent card link.
- Hidden reserved actions are marked `aria-hidden` and `inert`, so they preserve layout without entering the interaction model.
- Video content is mounted only when requested and removed after closing, preventing hidden media from continuing playback.
- Blog image alternatives include the record title, and failed images are hidden rather than leaving a broken-image indicator.
- Deleted records remain legible but visually de-emphasized, preserving thread continuity without implying that the record is still actionable.

## Dependency Boundaries

Media And Disclosure depends on shared chat and presentation primitives supplied by the OpenFrame OSS Library, including:

- `ChatRef` for normalized entity identity and metadata.
- `EntityVideoSection` for video tabs, posters, captions, and player integration.
- `useCollapsible` for disclosure animation.
- `ExpandChevron` and `FooterAction` for consistent chat controls.
- Shared image-size and compact-card styling tokens.
- The generated playback icon and the trash icon library.

The module does not own API calls, record hydration, route navigation, media URL policy, or caption storage. Those responsibilities remain in the surrounding chat dispatch, runtime, and shared media systems.

## Extension Guidance

To add another disclosure kind:

1. Add a constant to `CHAT_CARD_DISCLOSURE`.
2. Extend `ChatCardDisclosureSource` only with fields needed to discover that kind.
3. Add a `ChatCardDisclosureSpec` entry with labels, icon, `fromItem`, and `render`.
4. Keep discovery side-effect free and return `null` when content is absent.
5. Reuse the existing hook so mounting, animation, reserved slots, and accessibility remain consistent.

To add another deleted entity type, keep the presentation contract stable and supply a more specific `entityLabel` and `recoveryNote`; no new fetch path is needed.

## Source References

- [Block Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/block-card.tsx)
- [Chat Card Disclosure source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/chat-card-disclosure.tsx)
- [Chat Video Entity Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/chat-video-entity-card.tsx)
- [Blog Image Placeholder source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/blog-image-placeholder.tsx)
- [Deleted Data Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/entity-cards/deleted-data-card.tsx)
