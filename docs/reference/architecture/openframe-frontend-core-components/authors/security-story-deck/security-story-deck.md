# Security Story Deck

The Security Story Deck is a client-side presentation component in the OpenFrame frontend core library. It renders a collection of security stories as a layered, selectable card deck: one complete story is visible in front, while the remaining stories appear as scaled cards behind it with short titles exposed as pointer-accessible tabs.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used by applications built on that library. Its implementation is available in the [Security Story Deck source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-deck.tsx).

## Purpose and Responsibilities

The Security Story Deck coordinates the presentation state and motion of a group of security stories. It is responsible for:

- Selecting the story at the front of the deck through the `index` prop.
- Reporting selection requests through the optional `onSelect` callback.
- Rendering each story with a complete `SecurityStoryStageCard`.
- Providing a loading deck with a configurable number of skeleton frames.
- Maintaining a stable, layered layout while stories change position.
- Exposing short story titles on the visible edges of cards behind the active card.
- Passing the `fixPages` option to stage cards so their fix links can target host-provided remediation pages.
- Preserving all stories in the rendered page rather than creating content only when a story becomes active.

The component does not fetch stories, own the selected index, or implement navigation. Those concerns belong to its host. The deck is therefore a controlled visual component: the host supplies the stories and active index, then updates the index after receiving `onSelect`.

## Component Contract

### Security Story Deck Props

`SecurityStoryDeckProps` defines the public interface:

| Prop | Type | Description |
| --- | --- | --- |
| `stories` | `readonly SecurityStory[] \| undefined` | Stories in their deck order. It defaults to an empty list and is not needed during loading. |
| `index` | `number \| undefined` | Index of the story that should be in front. It defaults to `0`. |
| `onSelect` | `(index: number) => void \| undefined` | Callback invoked when a pointer user presses a story edge. |
| `loading` | `boolean \| undefined` | Explicit loading flag. |
| `skeletonCount` | `number` | Number of background skeleton frames to render while loading. This is required. |
| `fixPages` | `boolean \| undefined` | Indicates that each stage card's fix link should open a host-served remediation page. |
| `className` | `string \| undefined` | Additional classes for the outer deck. |
| `onPointerEnter` | `PointerEventHandler<HTMLElement> \| undefined` | Pointer-enter handler passed to the outer deck. |
| `onPointerLeave` | `PointerEventHandler<HTMLElement> \| undefined` | Pointer-leave handler passed to the outer deck. |

The `SecurityStory` model contains the full story payload, including summary content, affected and unaffected audiences, remediation steps, impact, software, evidence, statistics, change history, and checker information. The deck itself consumes the story identity and title for layering and edge labels, while `SecurityStoryStageCard` renders the story content.

## Architecture Overview

The deck is a composition boundary between host-controlled story state, deck layout logic, and the reusable stage-card presentation.

```mermaid
flowchart TD
    Host["Host Application"] -->|"stories, index, loading"| Deck["Security Story Deck"]
    Host -->|"onSelect"| Deck
    Scope["Loading Scope Context"] -->|"loading state"| Deck
    Deck -->|"full story"| Stage["Security Story Stage Card"]
    Deck -->|"story title"| Edge["Pointer Story Edge"]
    Deck -->|"depth and z-index"| Frame["Deck Frame"]
    Stage -->|"metadata, cover, highlights, sources"| StoryView["Visible Story Presentation"]
```

### Internal Building Blocks

#### `SecurityStoryDeck`

The exported component determines whether the deck is loading, computes each story's depth relative to the active index, and renders both the frames and the story layers.

#### `DeckFrame`

`DeckFrame` supplies the visual surface behind a story. It applies the depth-derived transform and stacking order, adds a background overlay whose opacity increases with depth, and accepts arbitrary `HTMLAttributes<HTMLDivElement>` values. The overlay is marked `aria-hidden` and ignores pointer input so it cannot interfere with the interactive edge controls.

#### `SecurityStoryStageCard`

Each story receives a stage card. The deck supplies the story and the `fixPage` value, while the stage card renders the title, cover, descriptive lines, highlights, evidence sources, checkers, fix action, and read-story action. During loading, the deck renders a single loading stage card above its skeleton frames.

#### Edge Buttons

Each non-front story has a `Button` positioned at the top of its frame. The button exposes the story's short title, or its full title when no short title exists, and invokes `onSelect` with that story's original array index. The edge button is intentionally hidden from the accessibility tree and keyboard tab order because the adjacent story list is the intended keyboard control. It is a pointer-oriented second route to the same selection action.

## Layout and Positioning Model

The deck uses a single grid container. Frames and story layers share the first grid cell, allowing the deck to size itself to the tallest story while cards overlap.

The component uses these layout constants:

| Constant | Value | Effect |
| --- | ---: | --- |
| `EDGE_PX` | `24` | Vertical room and translation per card depth. |
| `SCALE_STEP` | `0.03` | Scale reduction per depth level. |
| `STORY_BEHIND` | `translateY(-8px) scale(0.985)` | Temporary visual position of inactive story content. |

For a card at depth `d`, its frame is placed as follows:

- The front frame at depth `0` has no transform.
- A background frame is translated upward by `d * 24px`.
- A background frame is scaled by `1 - d * 0.03`.
- The frame receives `z-index = count - d`, so nearer frames sit above deeper frames.
- The deck reserves `max(count - 1, 0) * 24px` of top padding for the exposed card edges.

The story content layer uses a higher shared stacking level than the frames. The active story is untransformed and opaque. Inactive story content remains mounted but is marked `inert`, shifted slightly upward and scaled, and faded to opacity `0`. This lets the frames communicate the deck structure while ensuring that only the active story is interactive.

```mermaid
flowchart LR
    Input["Active Index"] --> Depth["Circular Depth Calculation"]
    Depth --> Front["Depth Zero"]
    Depth --> Back["Positive Depth"]
    Front --> FrontStyle["No Transform, Visible Story"]
    Back --> FrameStyle["Translate, Scale, Layered Frame"]
    Back --> EdgeStyle["Visible Edge Title"]
    Back --> Inactive["Inert, Faded Story Layer"]
```

## Selection and Story Ordering

The deck preserves the order supplied by `stories`. For story position `i`, the depth is calculated relative to the active `index` using circular arithmetic:

`(i - index + count) % count`

This means the story at `index` has depth `0`, the next story has depth `1`, and ordering wraps from the last story back to the first. Selecting an edge does not reorder the input array. It requests a new active index from the host, which then re-renders the deck with the new front position.

```mermaid
sequenceDiagram
    participant User as "Pointer User"
    participant Edge as "Story Edge Button"
    participant Deck as "Security Story Deck"
    participant Host as "Host State"
    User->>Edge: "Press exposed story title"
    Edge->>Deck: "Call onSelect(original index)"
    Deck->>Host: "Report requested selection"
    Host->>Deck: "Render updated index"
    Deck->>Deck: "Recompute circular depths"
    Deck->>Deck: "Move frames and fade story layers"
    Deck-->>User: "Selected story is in front"
```

## Loading Behavior

Loading is enabled when either the local `loading` prop is truthy or the surrounding loading scope returns `true` from `useLoadingScope`. The loading scope therefore provides a parent-level way to put the deck into loading mode without requiring every caller to pass an explicit flag.

While loading:

1. The component renders the outer deck with the same grid-based layout.
2. It reserves space using `securityStoryDeckRoom(skeletonCount)`.
3. It creates one empty `DeckFrame` for every requested skeleton depth.
4. It renders a loading `SecurityStoryStageCard` above those frames.
5. It marks the complete loading deck `aria-hidden="true"` because it is placeholder content.

The loading path does not read `stories` or `index`. This allows a host to display the expected deck shape before story data is available.

```mermaid
flowchart TD
    Render["Render Security Story Deck"] --> Scope["Check Loading Scope"]
    Scope -->|"Scope or prop is loading"| Skeleton["Render Skeleton Frames"]
    Scope -->|"Neither is loading"| Stories["Render Story Frames and Layers"]
    Skeleton --> StageSkeleton["Render Loading Stage Card"]
    StageSkeleton --> Hidden["Hide Placeholder Deck from Assistive Technology"]
    Stories --> Active["Render Active Stage Card"]
    Stories --> Edges["Render Pointer Story Edges"]
```

## Motion and Reduced Motion

The deck uses CSS transitions rather than keyframes. Frame and story transforms use a shared spring easing class with a 600 millisecond duration, while opacity changes use a 200 millisecond transition. This gives all moving pieces one coordinated visual movement when the active index changes.

The implementation deliberately limits movement to `transform` and `opacity`, allowing the browser compositor to handle the transition efficiently. The `motion-reduce:transition-none` classes disable these transitions for users who request reduced motion. Reduced-motion users see the same final arrangement without animated movement.

The active story remains mounted while another story becomes active. This avoids rebuilding the story content during a selection transition and prevents a temporary empty card from appearing.

## Accessibility and Interaction

The deck has several accessibility-related behaviors:

- The loading presentation is hidden from assistive technology with `aria-hidden`.
- Background frame overlays are decorative and marked `aria-hidden`.
- Inactive story content is marked `inert`, preventing interaction with links and controls behind the active story.
- The front story's edge button is disabled for pointer interaction and hidden from the accessibility tree because the component expects a separate story list to provide the keyboard-accessible selection mechanism.
- Edge buttons use the story's short title when available, making the exposed deck tabs more concise.
- Hovering an edge changes its title tone to the primary text color, providing pointer feedback without changing the layout.
- The component forwards pointer-enter and pointer-leave handlers to the outer deck, allowing a host to coordinate hover behavior.

A host that needs keyboard selection should provide the adjacent list or tab control referenced by the component's interaction model. The deck itself is primarily a visual and pointer-oriented surface for switching between those controlled selections.

## Rendering Lifecycle

The following lifecycle describes a normal, already-loaded render:

1. The host supplies `stories` and an `index`.
2. The deck determines `count` from the story array.
3. Each story receives a circular depth relative to `index`.
4. A frame is rendered for each story with depth-specific placement and background sinking.
5. A pointer edge is rendered for each story, with the front edge faded and non-interactive.
6. A story layer is rendered for each story in the same grid cell.
7. The active layer renders its `SecurityStoryStageCard` visibly.
8. Inactive layers remain mounted, become inert, and fade out.
9. A pointer selection requests an index change from the host.
10. The next render recalculates all depths and transitions the deck to the new arrangement.

## Integration Guidance

### Controlled State

Keep the selected index in the host and pass it back to the deck. A minimal integration follows this state flow:

```text
Host story state -> Security Story Deck index -> Edge selection callback -> Host story state
```

The callback receives the original array index, not a depth. Hosts should store that index or translate it to their own route or selection model before rendering the next value.

### Skeleton Sizing

Set `skeletonCount` to the number of cards expected in the loaded deck. This makes the loading silhouette reserve approximately the same top-edge space as the final deck. It is also used to determine the number of placeholder frames.

### Fix Pages

Set `fixPages` when the host serves a remediation page beneath each story. The deck passes this option to every `SecurityStoryStageCard`, which uses it when constructing the story's fix action.

### Empty Story Lists

The component safely defaults `stories` to an empty array. With no stories, it renders an empty deck rather than a stage card. Hosts should generally use loading mode while data is pending and provide a dedicated empty-state experience once loading completes.

## Dependency Boundaries

The module has a narrow runtime dependency set:

- `SecurityStory` supplies the story data contract.
- `cn` combines conditional class names.
- `Button` supplies the pointer edge control.
- `useLoadingScope` contributes parent-controlled loading state.
- `Span` renders the exposed edge title with library typography.
- `SecurityStoryStageCard` renders the complete story card and its loading state.

The deck does not depend on a data-fetching service, router, persistence layer, or animation runtime. Data acquisition, navigation, selection state, and route ownership remain outside the component.

## Operational Invariants

Maintainers should preserve these invariants when changing the component:

- The active story must remain at depth `0` and be the only interactive story layer.
- Edge selection must report the story's original array index.
- Frames and story layers must continue to share one grid cell so the deck remains as tall as its tallest story.
- The story content should stay mounted during transitions to avoid empty intermediate states.
- Reduced-motion styles must continue to disable transitions.
- Decorative overlays and loading placeholders must remain hidden from assistive technology where appropriate.
- `fixPages` must be forwarded to the stage card so host-specific remediation links remain consistent.
