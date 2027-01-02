# Security Story Card

The Security Story Card module renders a reusable, fixed-height presentation of one security story. It supports the standard card used in story lists and grids, plus a compact digest row used by recap or email-oriented views. A loaded standard card is one navigable link to the story, while its loading state preserves the same visual frame with skeleton content.

The module is implemented by the shared OpenFrame frontend library and is consumed by applications such as `apps/web`. The primary implementation is [`security-story-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-card.tsx).

## Purpose and Responsibilities

The Security Story Card has four principal responsibilities:

- Present the story kind, urgency, and first-reported date.
- Show the title, cover or kind fallback icon, meaning, affected audience, and remediation line.
- Attribute the story to its sources and fact checkers.
- Provide a consistent loading experience and a single navigation target for loaded cards.

The module deliberately does not own story lists, grids, page layouts, or data fetching. Those concerns belong to surrounding security-story components and the host application. The card receives a `SecurityStorySummary` and converts that summary into a responsive visual unit.

## Module Boundary

```mermaid
flowchart LR
    HostView["Host Story View"] --> StoryCard["Security Story Card"]
    StoryCard --> StorySummary["Security Story Summary"]
    StoryCard --> CardMeta["Card Metadata"]
    StoryCard --> CardLines["Story Text Lines"]
    StoryCard --> StoryCover["Story Cover"]
    StoryCard --> SourcesRow["Sources Row"]
    StoryCard --> Checkers["Fact Checkers"]
    StoryCard --> StoryLink["Content Card Link"]
```

The card is one leaf in a broader security-story presentation system. Related components such as the story card list, grid, deck, detail page, and digest views arrange or extend cards; they are not recreated inside this module.

## Public API

### `SecurityStoryCard`

```typescript
function SecurityStoryCard(props: SecurityStoryCardProps): React.ReactElement
```

The exported component accepts the following props:

| Prop | Type | Default | Description |
|---|---|---:|---|
| `story` | `SecurityStorySummary` or `undefined` | `undefined` | Story data to render. It is not required while loading. |
| `loading` | `boolean` or `undefined` | `undefined` | Explicitly requests the skeleton state. |
| `size` | `"default"` or `"digest"` | `"default"` | Selects the full list card or compact digest row. |
| `className` | `string` or `undefined` | `undefined` | Additional classes applied to the outer frame. |

### Size Modes

`default` is the normal card mode. It includes the full story content, a cover, a sources row, and checker attribution.

`digest` is the condensed recap mode. It keeps the metadata, title, one meaning line, and one fix line. It omits the cover and source row so a sequence of stories remains compact. Fact checker attribution remains in the footer.

## Rendering States

The component selects its rendering state in this order:

1. It reads the surrounding loading scope with `useLoadingScope`.
2. If the scope is loading, the explicit `loading` prop is true, or `story` is absent, it renders the skeleton frame.
3. Otherwise, it creates a story link and renders the selected body for the requested size.

```mermaid
flowchart TD
    Start["Render Security Story Card"] --> Scope["Read Loading Scope"]
    Scope --> LoadingDecision{{"Scope Loading, Explicit Loading, or No Story?"}}
    LoadingDecision -->|"Yes"| Skeleton["Render Skeleton Frame and Body"]
    LoadingDecision -->|"No"| SizeDecision{{"Digest Size?"}}
    SizeDecision -->|"Yes"| Digest["Render Digest Body"]
    SizeDecision -->|"No"| Standard["Render Standard Card Body"]
    Digest --> Link["Wrap Loaded Body in Story Link"]
    Standard --> Link
    Skeleton --> EndState["Return Non-Interactive Loading Frame"]
    Link --> EndState["Return Navigable Card"]
```

### Loading State

The loading state uses `CONTENT_CARD_SKELETON_FRAME_CLASS` and the same size-specific frame and body spacing as the loaded card. It is marked `aria-hidden="true"`, preventing placeholder text from being exposed as story content to assistive technology.

The body remains structurally aligned with the loaded state:

- Metadata receives an empty loading model.
- The title uses line-counted skeletons.
- Meaning, affected-audience, and fix lines use the same configured line counts as real content.
- Cover space is reserved by a rectangular skeleton.
- Sources and checker areas retain their footer geometry.

The loading scope also allows a parent page to coordinate loading without passing `loading` to every card.

## Standard Card Structure

The standard body is composed in the following order:

1. **Header** — metadata, title, and card cover.
2. **Story lines** — meaning, audience, and fix.
3. **Footer** — sources and fact checkers.

```mermaid
flowchart TD
    CardFrame["Content Card Frame"] --> Header["Header"]
    Header --> Meta["Kind, Urgency, and Date"]
    Header --> Title["Story Title"]
    Header --> Cover["Cover or Kind Icon"]
    CardFrame --> Lines["Story Lines"]
    Lines --> Meaning["What It Means"]
    Lines --> Audience["For You"]
    Lines --> Fix["Fix"]
    CardFrame --> Footer["Pinned Footer"]
    Footer --> Sources["Reported Sources"]
    Footer --> Verified["Fact Checkers"]
```

### Header

`SecurityStoryCardMeta` renders:

- A `SecurityStoryKindTile` for the story kind.
- An `UrgencyBadge` for the urgency level.
- A localized, compact first-reported date when `firstReportedAt` exists.

The title is rendered as an `h3`. In standard mode, its line configuration allows up to four lines at narrow widths and two lines at wider content breakpoints. The complete title is retained in the `title` attribute so truncated visual text remains discoverable.

`SecurityStoryCover` reserves the cover position beside the header text. It first attempts `coverUrl`; if the image is unavailable or fails, it falls back to the icon associated with the story kind. The cover is decorative in the card context because the title already conveys the story identity.

### Story Lines

`SecurityStoryCardLines` renders three fixed content runs:

| Run | Source field | Label | Standard line budget |
|---|---|---|---|
| Meaning | `subtitle` | None | Three narrow, two wide |
| Audience | `forYou` | `For you:` | Two narrow, one wide |
| Fix | `fixLine` | `Fix:` | Three narrow, two wide |

The fixed budgets make cards in the same row align even when stories have different text lengths. The text component owns truncation and tooltip behavior, while the card supplies the semantic labels and budgets.

### Footer

The standard footer is pinned with `mt-auto`, ensuring the bottom attribution aligns across cards with different body lengths.

`SecurityStorySourcesRow` passes the story's `sources` and a total count to the shared sources-row presentation. The count uses `sourceCount` when available and otherwise falls back to `postCount + linkCount`.

`SecurityStoryCheckers` renders the checker mark and avatar stack. Its tooltip identifies the people who checked the story. The checker block is pushed to the end of the footer and does not create a separate navigation stop because the entire card is already one link.

## Digest Structure

Digest mode uses a deliberately smaller body:

1. `SecurityStoryMetaRow` renders compact story metadata.
2. The title is clamped to three lines on narrow content and two lines at the medium breakpoint.
3. `SecurityStoryDigestLines` renders the subtitle and fix content.
4. The footer contains checker attribution only.

When no subtitle exists, the digest component uses `fixLine` as its first line and leaves the second line empty. When a subtitle exists, the second line is prefixed with the `Fix:` label. Both lines retain a `title` attribute for the full text.

```mermaid
flowchart LR
    DigestMeta["Compact Metadata"] --> DigestTitle["Clamped Title"]
    DigestTitle --> DigestMeaning["Meaning or Fallback Fix"]
    DigestMeaning --> DigestFix["Fix Line"]
    DigestFix --> DigestCheckers["Checker Attribution"]
```

## Navigation and Interaction

For a loaded card, `StoryLink` calls `useContentCardLink` with:

- `type: SECURITY_STORY_DOCUMENT_TYPE`
- `slug: story.slug`
- `url: story.url`

The resulting props are passed to the library's link shim. This keeps navigation compatible with the host application's routing and supports an absolute story URL when supplied by the owning platform.

The outer link receives both the shared content-card frame class and `NAV_FOCUS_CLASS`. Consequently, keyboard focus is applied to the card as a whole. The checker avatars are informational within this context and do not become independent focus targets.

The loading frame is intentionally not wrapped in a link. A placeholder cannot navigate and should not introduce a misleading interactive target.

## Data Contract

The card consumes the following `SecurityStorySummary` fields directly or through child components:

| Field group | Fields | Use |
|---|---|---|
| Identity and navigation | `id`, `slug`, `url`, `title` | Story identity, heading, and destination. |
| Classification | `kind`, `urgency` | Kind tile and urgency badge. |
| Text | `subtitle`, `forYou`, `fixLine` | Meaning, audience, and remediation lines. |
| Dates | `firstReportedAt` | Standard metadata date. Other dates are available to surrounding views. |
| Visuals | `coverUrl` | Cover image with kind-icon fallback. |
| Sources | `sources`, `sourceCount`, `postCount`, `linkCount` | Source attribution and total count. |
| Verification | `checkers` | Fact-checker label and avatar stack. |

Additional summary fields, such as `softwareNames`, `cveIds`, `highlights`, `voices`, and `disruptionLevel`, are part of the broader story contract but are not rendered directly by this card.

## Layout and Fixed-Height Strategy

The layout uses container-aware classes and fixed line budgets rather than a fixed pixel height. This provides predictable row alignment while allowing typography and spacing tokens to adapt to the content breakpoint.

Important layout rules include:

- The body is a full-height flex column.
- The header keeps text and cover side by side.
- The title and story lines use explicit line clamps or skeleton line counts.
- The footer uses `mt-auto` to pin attribution to the bottom.
- Standard and digest modes use different spacing and frame treatment.
- The digest mode is visually part of its parent page rather than a standalone card background.

This approach prevents a long title or missing optional field from shifting the source and checker rows unpredictably.

## Accessibility Behavior

The card's accessibility behavior follows from its structure:

- The loaded standard card has one clear link target and one `h3` title.
- The loading frame is hidden from assistive technology with `aria-hidden`.
- Decorative covers use an empty alternative text value because the title is the accessible story label.
- Cover failures still present a meaningful kind icon visually.
- Checker tooltips expose the checker label and names.
- Focus styling is applied to the card link through `NAV_FOCUS_CLASS`.
- Full titles and digest lines remain available through native title text when visual clamping occurs.

## Integration Guidance

Use the standard size when displaying stories in a list, grid, related-story section, or other content-card collection. Use digest size when the story is one row in a recap or email-like sequence.

Provide `story` once the summary is available. During fetches, either pass `loading` or place the card inside the application's loading scope. Do not create a second outer link around the standard card because the component already owns its navigation target.

When adding a new story field, first determine whether the field belongs in the summary contract or in a surrounding detail component. The card should remain focused on its compact story summary and preserve its fixed line and footer geometry.

## Operational Flow

```mermaid
sequenceDiagram
    participant View as Host View
    participant Card as Security Story Card
    participant Scope as Loading Scope
    participant Navigator as Content Card Link
    participant Parts as Card Parts
    View->>Card: Pass story, size, and loading state
    Card->>Scope: Read loading status
    alt Loading or missing story
        Card->>Parts: Render skeleton frame and line boxes
        Parts-->>Card: Return non-interactive placeholder
    else Loaded story
        Card->>Navigator: Resolve story document link
        Card->>Parts: Render metadata, text, cover, sources, and checkers
        Parts-->>Navigator: Return composed card body
        Navigator-->>Card: Return focused navigable card
    end
    Card-->>View: Render standard or digest presentation
```

## Change Considerations

When modifying this module, preserve the following invariants:

- A loaded standard card remains one link to the story.
- A loading card remains non-interactive and structurally aligned with the loaded card.
- Standard and digest line budgets remain explicit and synchronized with their skeletons.
- Optional source and checker data must not create layout jumps.
- Cover imagery must retain its kind-icon fallback.
- The card must continue to work inside a parent loading scope.
- Changes to the `SecurityStorySummary` contract should be coordinated with the shared security-story types and the child components that consume those fields.

## Related Library Components

The card is assembled from the shared security-story presentation components listed below:

- `SecurityStoryCardMeta` for kind, urgency, and date metadata.
- `SecurityStoryCardLines` for meaning, audience, and fix text.
- `SecurityStoryDigestLines` for compact recap text.
- `SecurityStoryCover` for cover imagery and fallback icons.
- `SecurityStorySourcesRow` for evidence attribution.
- `SecurityStoryCheckers` for fact-checker attribution.
- `useContentCardLink` and the content-card frame classes for navigation and focus behavior.

The source implementation and its complete import relationships are maintained in the OpenFrame OSS Library file linked at the beginning of this document.
