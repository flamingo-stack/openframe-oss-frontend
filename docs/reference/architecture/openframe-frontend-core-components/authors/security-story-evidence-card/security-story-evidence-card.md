# Security Story Evidence Card

The Security Story Evidence Card module renders one piece of evidence associated with a security story. It presents a post, official entry, or external link as a compact fact card with attribution, source text, normalized links, publication metadata, and a footer that either points to the related story or identifies the evidence item's source position.

The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. Its implementation source is [security-story-evidence-card.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-evidence-card.tsx).

## Purpose and Scope

Security Story Evidence Card is the reusable presentation layer for evidence collections. It is designed for both:

- A security story page, where the footer displays the item's numeric source position.
- A list outside the story detail page, where the footer links the evidence back to its security story.

The component deliberately keeps the visual treatment quiet. It emphasizes who published the evidence and what it says, while preserving the original item URL as the primary navigation target.

The module owns card composition and text presentation. It does not fetch evidence, resolve story data, or mutate application state.

## Architecture Overview

```mermaid
flowchart TD
    EvidenceData["SecurityStoryEvidence"] --> EvidenceCard["SecurityStoryEvidenceCard"]
    StoryData["SecurityStoryEvidenceStory"] --> StoryFooter["SecurityStoryEvidenceStoryLink"]
    LoadingScope["Loading Scope"] --> EvidenceCard
    EvidenceCard --> Header["Attribution Header"]
    EvidenceCard --> PostText["Post Text and Short Links"]
    EvidenceCard --> Footer["Evidence Footer"]
    Header --> Avatar["Square Avatar"]
    Header --> BrandMark["X Brand Mark for Posts"]
    EvidenceCard --> FactCard["Fact Card Container"]
    StoryFooter --> ContentNavigation["Security Story Navigation"]
```

### Runtime Ownership

The frontend application consumes this module from the OpenFrame OSS Library rather than defining the component locally. The module depends on shared library primitives for card layout, typography, avatars, loading placeholders, link adaptation, date formatting, domain normalization, and security-story copy.

The module's direct conceptual dependencies are:

| Dependency | Responsibility in the card |
| --- | --- |
| `SecurityStoryEvidence` | Supplies the evidence item's identity, type, attribution, content, date, and source position. |
| `SecurityStoryEvidenceStory` | Supplies the related story title, slug, and URL for the optional story footer. |
| `SecurityStoryEvidenceStoryLink` | Converts a related story into the application's content-card navigation link. |
| `storyDate` | Converts a publication timestamp into the short date shown below the contributor or publisher. |
| `normalizeDomain` | Produces a reader-friendly host name for fallback attribution and inline link labels. |
| `Card` | Provides the fact-card visual container. |
| `useLoadingScope` and skeleton primitives | Keep loading cards structurally consistent with loaded cards. |
| `SquareAvatar`, typography primitives, and `XLogoIcon` | Render attribution and platform-specific visual cues. |

## Component API

### `SecurityStoryEvidenceCard`

```typescript
function SecurityStoryEvidenceCard(props: SecurityStoryEvidenceCardProps): JSX.Element
```

The component accepts the following props:

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `item` | `SecurityStoryEvidence` | No while loading | Evidence data to render. Missing data produces the skeleton state. |
| `story` | `SecurityStoryEvidenceStory` | No | Adds a linked story title in the footer. When omitted, the footer shows `Source` followed by `item.position`. |
| `id` | `string` | No | Adds an element ID to the card and makes it programmatically focusable with `tabIndex=-1`. Useful for source highlighting and hash navigation. |
| `loading` | `boolean` | No | Forces the loading skeleton even when an item is available. |
| `textLines` | `number` | No | Applies a CSS line clamp to the evidence text and uses the same number of lines in the text skeleton. |
| `className` | `string` | No | Adds consumer-provided classes to the outer card. |

### `SecurityStoryEvidence`

The evidence object is defined by the shared security-story types:

```typescript
interface SecurityStoryEvidence {
  position: number;
  kind: 'post' | 'official' | 'link';
  url: string;
  title: string | null;
  authorName: string | null;
  authorHandle: string | null;
  publisher: string | null;
  avatarUrl: string | null;
  role: SecurityStoryPostRole | null;
  publishedAt: string | null;
  text: string | null;
  isSummary: boolean;
}
```

`title` and `authorHandle` are part of the shared data contract, but this card does not display them directly. The card uses `authorName`, then `publisher`, and finally the normalized evidence host as its visible attribution.

### `evidenceHost`

```typescript
function evidenceHost(url: string): string
```

`evidenceHost` returns the normalized domain for a URL. If normalization produces no value, it returns the original URL. The helper is used as the final fallback when no author name or publisher is available.

## Rendering States

The card has two primary rendering states. The same outer card and internal spacing are used in both states so that loading content does not cause avoidable layout shifts.

```mermaid
stateDiagram-v2
    [*] --> EvaluateState
    EvaluateState --> LoadingState: "Loading scope active, loading true, or item missing"
    EvaluateState --> LoadedState: "Item available and loading is false"
    LoadingState --> [*]
    LoadedState --> [*]
```

### Loading State

The component renders loading content when any of the following is true:

1. `useLoadingScope()` reports an active loading scope.
2. The `loading` prop is true.
3. `item` is absent.

The loading card uses:

- A fact-card container with `data-loading-item`.
- `aria-hidden="true"`, because skeleton content is not meaningful content for assistive technology.
- A round avatar skeleton.
- Two attribution-line skeletons.
- A text skeleton with `textLines` lines, or three lines by default.
- A footer skeleton that is wider when a story prop is present.

### Loaded State

The loaded card contains:

1. A linked attribution header.
2. Optional evidence text.
3. A story link or source-position footer.

The outer fact card retains `data-loading-item` in both states, allowing surrounding list or grid logic to identify cards consistently.

## Loaded Card Layout

```mermaid
flowchart TD
    Start["Evidence Item"] --> Attribution["Attribution Header"]
    Attribution --> Who["Author, Publisher, or Host"]
    Attribution --> AvatarChoice{{"Post item?"}}
    AvatarChoice -->|"Yes"| PostAvatar["Author Avatar Treatment"]
    AvatarChoice -->|"No"| PublisherAvatar["Publisher Icon Treatment"]
    Attribution --> Metadata["Role and Short Date"]
    Attribution --> Platform["X Mark for Post Items"]
    Start --> HasText{{"Text present?"}}
    HasText -->|"Yes"| Summary["Optional Summary Prefix"]
    Summary --> Links["Clickable Short Links"]
    HasText -->|"No"| Footer["Evidence Footer"]
    Links --> Footer
    Footer --> StoryPresent{{"Story supplied?"}}
    StoryPresent -->|"Yes"| StoryLink["Linked Story Title"]
    StoryPresent -->|"No"| SourcePosition["Source Position"]
```

### Attribution Header

The entire header is an external link to `item.url`, opened in a new tab with `noopener noreferrer`. It includes:

- The avatar from `item.avatarUrl` when present.
- A fallback based on the visible attribution string.
- `contain` fitting and padding for official or link items, so publisher site icons are not cropped like post avatars.
- The visible name selected in this order: `authorName`, `publisher`, then `evidenceHost(item.url)`.
- A role label from `SECURITY_STORY_POST_ROLE_LABELS`, when `item.role` exists.
- A short date from `storyDate(item.publishedAt)`, when a publication date exists.
- The date alone receives the hover underline, rather than the entire metadata line.
- An X logo when `item.kind` is `post`.

The `authorHandle` is intentionally not displayed in the card. The author's external profile or post remains one click away through the header URL.

### Evidence Text

When `item.text` is non-empty, the card renders it with preserved line breaks and word breaking. If `item.isSummary` is true, it prefixes the content with the secondary-toned text `Summary of the post:`.

URLs in the text are detected with a constrained HTTP or HTTPS pattern. The parser avoids including common trailing punctuation, closing brackets, or quotes in the link. Each detected URL is rendered as a new-tab link with `noopener noreferrer`.

Visible link text is shortened as follows:

1. Normalize the host with `normalizeDomain`.
2. Append the URL path and query when they are readable.
3. Fall back to the original URL if the host cannot be normalized.
4. Limit the resulting label to 32 characters, adding an ellipsis when truncated.

This keeps long links readable without removing the destination from the actual `href`.

### Footer Modes

The footer has two mutually exclusive modes:

- **Story mode:** When `story` is supplied, `SecurityStoryEvidenceStoryLink` renders the story title as an accent-colored content link and adds a right-arrow icon. Long titles are visually truncated while remaining available through the title tooltip.
- **Source mode:** When `story` is absent, the card renders `Source {item.position}` as secondary text. This is the mode used on a story's own page, where the position connects the card to the story's source references.

## Interaction and Data Flow

```mermaid
sequenceDiagram
    participant Parent as "Evidence List or Story Page"
    participant Card as "Security Story Evidence Card"
    participant Scope as "Loading Scope"
    participant EvidenceUrl as "External Evidence URL"
    participant StoryLink as "Related Story Link"

    Parent->>Card: "Pass item and optional story"
    Card->>Scope: "Read loading state"
    alt loading or item missing
        Scope-->>Card: "Loading state"
        Card-->>Parent: "Render accessible skeleton card"
    else item available
        Scope-->>Card: "Loaded state"
        Card-->>Parent: "Render attribution, text, and footer"
        Parent->>EvidenceUrl: "Activate header or inline evidence link"
        EvidenceUrl-->>Parent: "Open published evidence in a new tab"
        opt story supplied
            Parent->>StoryLink: "Activate story footer"
            StoryLink-->>Parent: "Navigate to related security story"
        end
    end
```

## URL and Text Handling

The module separates URL handling into three concerns:

| Concern | Implementation behavior |
| --- | --- |
| Attribution fallback | `evidenceHost` normalizes the evidence URL's domain and falls back to the raw URL. |
| Inline URL detection | `PostText` splits text with `URL_PATTERN`, preserving non-URL text as fragments. |
| Inline URL labeling | `shortLink` displays a normalized host plus path and query, capped at 32 characters. |
| URL path extraction | `pathOf` uses the platform URL parser and returns an empty string for invalid URLs. |
| Destination navigation | Header and inline links open in a new tab and include `noopener noreferrer`. |

The original evidence URL is never replaced by its shortened display label. The short label is presentation-only.

## Accessibility and Semantics

- Loading content is hidden from assistive technology with `aria-hidden="true"`.
- The header is a single link target for the published evidence, reducing the number of competing controls in the card.
- The X mark uses an image role and the accessible label `On X` when shown.
- The story footer uses a semantic link through the shared content-card link adapter.
- The card receives `tabIndex=-1` only when an `id` is provided. This supports programmatic focus or scroll highlighting without adding every card to the normal tab sequence.
- The evidence body is a paragraph, preserving line breaks while allowing long words and URLs to wrap.
- The date is visually emphasized on header hover without making the entire header look like a date-specific action.

## Layout and Styling Invariants

The implementation centralizes layout classes in constants:

- `FRAME_CLASS` establishes a full-height vertical flex layout, compact gap, and card padding.
- `HEAD_CLASS` aligns avatar, identity text, and platform mark horizontally.
- `TEXT_CLASS` preserves whitespace, wraps long words, and uses the primary text h6 treatment.
- `MUTED_CLASS` applies secondary h6 typography and truncates metadata.
- `EVIDENCE_CARD_FOOT_CLASS` is shared with the story-link component so both footer modes occupy the same structural area.

`textLines` is implemented with `WebkitLineClamp` and the corresponding multi-line display styles. Omitting it leaves the entire evidence text visible.

## Integration Guidance

Use the component when a screen needs a reusable evidence tile rather than a bespoke rendering of a post or official source.

Recommended integration pattern:

```tsx
<SecurityStoryEvidenceCard
  item={evidence}
  story={relatedStory}
  id={`evidence-${evidence.position}`}
  textLines={3}
/>
```

For a story detail page, omit `story` when the page already owns the story context and the source position should be shown. For a cross-story evidence list, pass `story` so readers can navigate back to the story associated with each item.

During asynchronous loading, either pass `loading` or rely on the active loading scope. Do not fabricate a partial `item`; an absent item is intentionally treated as loading and keeps the skeleton contract predictable.

## Operational Considerations

- The component is marked `'use client'` because it reads the loading scope hook and renders interactive links.
- Evidence URLs and inline URLs are treated as external destinations and opened in a separate tab.
- Invalid URLs do not crash inline label generation; `pathOf` safely returns no path or query.
- Missing author, publisher, avatar, role, date, or text values degrade to the remaining available presentation rather than creating empty visual regions.
- The component does not validate the trustworthiness of evidence URLs. URL safety and content policy remain responsibilities of the data and application layers.

## Source and Maintenance Notes

The component, its public props, and the `evidenceHost` helper are implemented in the OpenFrame OSS Library. Changes to the shared `SecurityStoryEvidence` contract, story-link behavior, date formatting, or security-story role labels can affect this card even when the card source itself is unchanged. When modifying the component, preserve the two footer modes, the loading geometry, and the distinction between visible URL labels and actual link destinations.
