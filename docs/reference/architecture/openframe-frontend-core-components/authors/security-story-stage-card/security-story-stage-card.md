# Security Story Stage Card

The Security Story Stage Card is the full-size presentation card used in a security-story deck. It gives a story a stable, responsive layout that combines its metadata, title, cover, explanatory text, highlights, attribution, verification state, and actions.

The implementation is supplied by the OpenFrame Frontend Core library and is rendered by applications in this repository. The source component is [`SecurityStoryStageCard`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-stage-card.tsx).

## Purpose And Scope

Security Story Stage Card is deliberately a presentation component rather than a data-fetching component. Its responsibilities are to:

- Accept an optional `SecurityStory` value and loading state.
- Render a consistent card height across stories with different text lengths.
- Present the story title, cover, meaning, audience-oriented copy, and fix guidance.
- Show up to three story highlights on wide cards.
- Expose the story-reading action through the host application's content-card link resolver.
- Optionally expose a link to a story-specific page describing how Mingo fixes the issue.
- Preserve a useful skeleton layout while the surrounding story data is loading.

It does not fetch stories, decide which stories belong in a deck, or implement the destination pages for either action.

## Architectural Position

The component belongs to the shared security-story component family in the `openframe-frontend-core` artifact. A deck or list supplies the card with a story and controls whether a fix page exists. The card delegates specialized rendering to sibling security-story components.

```mermaid
flowchart LR
    HostView["Host View or Story Deck"] --> StageCard["Security Story Stage Card"]
    StageCard --> CardMeta["Story Card Meta"]
    StageCard --> CardCover["Story Cover"]
    StageCard --> CardLines["Story Card Lines"]
    StageCard --> Sources["Story Sources Row"]
    StageCard --> Checkers["Story Checkers"]
    StageCard --> FixLink["Story Fix Link"]
    StageCard --> ReadButton["Read Story Button"]
    ReadButton --> LinkResolver["Content Card Link Resolver"]
    StageCard --> StoryTypes["Security Story Type"]
```

The sibling components own their focused concerns. Security Story Stage Card coordinates their placement and loading state but does not duplicate their internal presentation logic.

## Component Contract

The exported component accepts one props object:

| Prop | Type | Role |
| --- | --- | --- |
| `story` | `SecurityStory` or omitted | Complete story data used by loaded card content. It is not required while loading. |
| `loading` | `boolean` or omitted | Explicitly requests the loading presentation. |
| `fixPage` | `boolean` or omitted | Tells `SecurityStoryFixLink` that the host provides a story-specific “How Mingo fixes it” destination. |

The effective loading state is calculated as follows:

```text
loading = loading scope is active OR loading prop is true OR story is absent
```

This means an omitted story always produces the loading presentation, even when the caller does not explicitly pass `loading`.

## Rendering Structure

The card is an article with four major regions:

1. **Header region** — metadata and title sit beside the stage cover.
2. **Narrative region** — `SecurityStoryCardLines` renders the meaning, “for you”, and fix text groups.
3. **Highlights region** — wide cards show up to three highlighted points.
4. **Footer region** — sources, checkers, fix navigation, and the read action are aligned responsively.

```mermaid
flowchart TD
    Article["Article Card"] --> Header["Header"]
    Article --> Narrative["Narrative Lines"]
    Article --> Highlights["Highlights on Wide Cards"]
    Article --> Footer["Footer Actions and Attribution"]
    Header --> Meta["Card Metadata"]
    Header --> Title["Story Title"]
    Header --> Cover["Stage Cover"]
    Narrative --> Meaning["Meaning"]
    Narrative --> ForYou["For You"]
    Narrative --> Fix["Fix Guidance"]
    Footer --> Sources["Sources"]
    Footer --> Checkers["Checkers"]
    Footer --> FixLink["Fix Link"]
    Footer --> Read["Read the Story"]
```

## Layout And Responsive Behavior

The card uses container-query classes instead of relying only on the viewport. The 720-pixel container threshold is the main layout transition:

- Below the threshold, the card uses a stacked, phone-oriented layout.
- At or above the threshold, the title receives the wider heading treatment, highlights become visible, and footer content can share one row.
- The cover remains beside the title block, while the title and metadata occupy the flexible portion of the header.
- The footer pushes itself to the bottom with automatic top margin so cards in a deck maintain a consistent visual rhythm.
- Action controls stack on narrow cards and move into a horizontal arrangement on wide cards.

The card uses minimum and maximum line assumptions to make different story records occupy comparable space. These constraints are presentation guarantees, not validation rules for the underlying story data.

```mermaid
flowchart TD
    Card["Stage Card"] --> Narrow{{"Container narrower than 720 pixels?"}}
    Narrow -->|"Yes"| Phone["Stacked actions and hidden highlights"]
    Narrow -->|"No"| Wide["Horizontal footer and visible highlights"]
    Phone --> Fixed["Stable card rhythm"]
    Wide --> Fixed
```

## Story Content Presentation

### Header Content

`SecurityStoryCardMeta` is rendered before the title. When loaded, the title is taken from `story.title` and receives the complete title as its tooltip value. The title is clamped to fewer lines on wide cards than on narrow cards, matching the available space beside the cover.

While loading, the component renders a four-line heading skeleton for narrow cards and a three-line heading skeleton for wide cards.

### Narrative Content

`SecurityStoryCardLines` receives the story, loading state, an `h4` text size, and line budgets for three content groups:

| Content Group | Narrow Card | Wide Card |
| --- | ---: | ---: |
| Meaning | 4 lines | 3 lines |
| For You | 2 lines | 2 lines |
| Fix | 4 lines | 3 lines |

The “For You” section uses the shared `SECURITY_STORY_FOR_YOU_LABEL` copy constant. This keeps the audience-facing label consistent with the rest of the security-story component family.

### Highlights

The highlights frame is hidden on narrow cards because the meaning and fix sections already fill the available phone-oriented layout. On wide cards, the component:

- Renders at most three entries.
- Limits each entry to two lines.
- Uses an accent bullet rendered as text rather than a browser list marker.
- Reserves enough vertical space for three two-line entries and the gaps between them.
- Shows three matching text skeletons while loading.

The implementation uses the first three entries from `story.highlights`; it does not synthesize missing points.

## Loading Behavior

Loading is coordinated with `useLoadingScope`, which allows an enclosing loading scope to put the card into its skeleton state without changing every caller's props. Explicit loading and missing story data produce the same state.

```mermaid
sequenceDiagram
    participant Host as Host View
    participant Card as Stage Card
    participant Scope as Loading Scope
    participant Children as Child Components

    Host->>Card: Provide story, loading, and fixPage
    Card->>Scope: Read active loading state
    Card->>Card: Combine scope, prop, and story absence
    alt Loading is active
        Card->>Children: Render metadata, cover, lines, and action skeletons
        Card->>Card: Reserve three highlight rows
    else Story is loaded
        Card->>Children: Render story content and attribution
        Card->>Card: Render up to three highlights
        Card->>Card: Render story actions
    end
```

The loading layout is intentionally structural: it preserves the major regions and approximate line counts so a loaded card does not cause a large layout shift.

## Actions And Navigation

The footer has two possible actions:

- **How Mingo fixes it** — supplied by `SecurityStoryFixLink`. A story without anything to fix can omit this action through the delegated component. The `fixPage` prop tells that component whether the host serves a story-specific fix page.
- **Read the story** — rendered by the private `ReadStoryButton` helper once the story is loaded.

`ReadStoryButton` calls `useContentCardLink` with the security-story document type, story slug, and story URL. The resulting link props are passed to the shared accent `Button`. The card therefore does not construct a route directly; navigation remains controlled by the content-card link system.

```mermaid
flowchart TD
    Story["Loaded Security Story"] --> ReadHelper["Read Story Button"]
    ReadHelper --> DocumentType["Security Story Document Type"]
    ReadHelper --> Slug["Story Slug"]
    ReadHelper --> Url["Story URL"]
    DocumentType --> Resolver["Content Card Link Resolver"]
    Slug --> Resolver
    Url --> Resolver
    Resolver --> Button["Accent Button"]
    Button --> Destination["Resolved Story Destination"]
```

While loading, the read action is replaced with an interactive button skeleton. The fix link receives the loading state and can render its own matching placeholder behavior.

## Attribution And Verification

The footer keeps story provenance and verification together:

- `SecurityStorySourcesRow` renders the story's source information.
- `SecurityStoryCheckers` renders the checking or verification identities.
- The checker component is requested in standalone mode and is kept from shrinking in the footer.

On narrow layouts, the checker group can move toward the end of the attribution row. On wide layouts, the sources and checkers remain grouped while the actions occupy the opposite side of the footer.

## Dependency Responsibilities

| Dependency | Responsibility In This Card |
| --- | --- |
| `SecurityStory` type | Defines the story value consumed by the component. |
| `SECURITY_STORY_DOCUMENT_TYPE` | Identifies the story kind to the content-card link resolver. |
| `cn` | Combines the title's generated line-clamp classes with typography classes. |
| `SECURITY_STORY_FOR_YOU_LABEL` | Supplies the shared label for the audience-oriented narrative section. |
| `useContentCardLink` | Resolves the destination for the read action from story identity and URL data. |
| `InteractiveSkeleton` and `TextLineSkeleton` | Preserve action and text geometry during loading. |
| `Button` | Renders the loaded read action using the accent style. |
| `useLoadingScope` | Incorporates parent-controlled loading state. |
| `Span` | Renders accessible, styled highlight bullets and text. |
| `SecurityStoryCardLines` | Presents the story's narrative sections and their line budgets. |
| `SecurityStoryCardMeta` | Presents story metadata. |
| `SecurityStoryCheckers` | Presents checker or verification information. |
| `SecurityStoryCover` | Presents the stage-specific cover treatment. |
| `SecurityStoryFixLink` | Resolves and renders the optional Mingo fix action. |
| `SecurityStorySourcesRow` | Presents story source attribution. |

## Data And Control Flow

The component receives already-prepared domain data and transforms it into a visual card. No network request or mutation is initiated by the stage card itself.

```mermaid
flowchart LR
    Input["Story Data and Props"] --> LoadingDecision["Calculate Effective Loading"]
    LoadingDecision --> Skeletons["Render Skeleton Regions"]
    LoadingDecision --> Loaded["Render Loaded Regions"]
    Loaded --> Metadata["Metadata and Title"]
    Loaded --> Text["Narrative Text"]
    Loaded --> Points["First Three Highlights"]
    Loaded --> Attribution["Sources and Checkers"]
    Loaded --> Actions["Fix and Read Actions"]
    Actions --> LinkSystem["Content Card Link System"]
```

## Accessibility And Stability Considerations

The implementation includes several details that support usable, stable rendering:

- The card uses an article landmark for the complete story unit.
- The title exposes its full text through a title attribute when visual clamping is active.
- Highlight bullets are marked as decorative so the point text is not announced twice.
- Highlight text also exposes its full value through a title attribute when clamped.
- Loading items are marked with `data-loading-item`, allowing shared loading or styling behavior to identify them.
- Fixed line budgets and reserved highlight space reduce layout movement between skeleton and loaded states.
- The cover, title, metadata, and actions retain separate component boundaries, allowing each area to evolve without changing the card's data contract.

## Usage Guidance

Use Security Story Stage Card when a story needs the largest card treatment in a story deck or similar presentation surface. Callers should:

1. Pass a complete `SecurityStory` for the loaded state.
2. Pass `loading` when the caller owns the loading lifecycle, or rely on the parent loading scope.
3. Omit `story` only when intentionally rendering the skeleton state.
4. Set `fixPage` only when the host application provides the corresponding story-specific fix destination.
5. Let the component's content-card link resolver create the read destination rather than constructing a route in the caller.

The card is not intended to replace a list card, detail page, or deck container. Those surfaces should continue to own collection behavior, page framing, and full-story presentation respectively.

## Source Reference

The implementation documented here is maintained in the OpenFrame OSS Library artifact consumed by this frontend application:

- [`security-story-stage-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-stage-card.tsx)
