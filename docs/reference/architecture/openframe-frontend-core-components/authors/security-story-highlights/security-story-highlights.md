# Security Story Highlights

The Security Story Highlights module renders the highlight section of a security story. It presents each highlight as a bulleted item and appends numbered source references that point to the story's sources section. While the surrounding page is loading, it renders a fixed three-row skeleton instead of story content.

The module is implemented by `StoryHighlights` in the shared frontend library and is consumed at runtime by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package.

## Purpose and Scope

Security Story Highlights provides a compact, accessible summary of a security story. Its responsibilities are intentionally narrow:

- Read the story's `highlights` collection.
- Render highlight text as a semantic unordered list.
- Render each reference number as an in-page link to the story sources strip.
- Render loading placeholders when the active loading scope is enabled.
- Render nothing when the loaded story contains no highlights.
- Apply the design-system typography, spacing, color, and marker styles used by the security-story presentation.

It does not fetch story data, resolve source records, decide how references are numbered, or render the destination sources strip. Those responsibilities belong to the parent security-story page and its data and presentation layers.

## Module Location and Ownership

- **Component:** `StoryHighlights`
- **Source file:** `openframe-frontend-core/src/components/shared/security-story/security-story-highlights.tsx`
- **Owning artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source revision:** `cd31c6ba7e8df90494b24b217e489cac942e3e3d`
- **Source:** [Security Story Highlights implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-highlights.tsx)

## Architecture Overview

The component is a presentational boundary within the security-story component family. The application supplies a story-shaped object, the component selects only its highlights, and shared library primitives handle loading state, navigation, class composition, and skeleton presentation.

```mermaid
flowchart LR
    Page["Security Story Page"] --> Highlights["StoryHighlights"]
    Highlights --> StoryType["SecurityStory highlights"]
    Highlights --> LoadingScope["useLoadingScope"]
    Highlights --> Skeleton["TextLineSkeleton"]
    Highlights --> LinkShim["Next Link Embed Shim"]
    Highlights --> ClassNames["cn Class Utility"]
    Highlights --> Sources["Story Sources Strip"]
```

The component is part of the broader security-story presentation surface, which also includes cards, detail pages, evidence, facts, impact, steps, and source-related components. Those neighboring components are represented in the module tree, but `StoryHighlights` itself only owns the highlight list and its source anchors.

## Component API

### `StoryHighlights`

```typescript
function StoryHighlights({
  story,
}: {
  story: Pick<SecurityStory, 'highlights'>;
}): JSX.Element | null
```

The prop type deliberately narrows the required input to `SecurityStory['highlights']`. Callers do not need to provide the rest of a security story to render this section.

The implementation relies on each highlight having:

- `text`: the human-readable highlight sentence.
- `refs`: a collection of numeric source references associated with that sentence.

The component does not transform, sort, deduplicate, or validate these values. Their order is preserved exactly as supplied.

## Rendering States

### Loading State

When `useLoadingScope()` returns a truthy value, the component renders an unordered list containing three skeleton rows. Each row contains a full-width `TextLineSkeleton` configured with the `h4` text shape.

The loading state is controlled by the shared loading scope rather than by a prop on `StoryHighlights`. This allows the parent page's loading boundary to coordinate the appearance of multiple security-story sections.

The count is defined by `STORY_HIGHLIGHTS_SKELETON_COUNT`, whose value is three. The skeleton rows use the list's spacing and indentation classes, so the loading layout occupies the same basic list region as loaded content.

### Empty State

After loading has ended, an empty `highlights` array causes the component to return `null`. No empty-state message or placeholder is rendered. This keeps pages without highlight content visually compact and leaves empty-state policy to the parent experience.

### Loaded State

For a non-empty collection, the component renders:

1. A semantic `ul` element.
2. One `li` element per highlight.
3. The highlight's text.
4. One source link per reference number, appended to the text with a preceding space.

The loaded list uses disc markers, primary text color, accent-colored markers, and the `text-h4` typography token. Each source reference is displayed as `[n]`, where `n` is the supplied reference number.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive story highlights"] --> Loading{{"Loading scope active?"}}
    Loading -->|"Yes"| SkeletonRows["Render three skeleton rows"]
    Loading -->|"No"| HasHighlights{{"Highlights present?"}}
    HasHighlights -->|"No"| Empty["Render nothing"]
    HasHighlights -->|"Yes"| List["Render unordered list"]
    List --> Item["Render highlight text"]
    Item --> References["Append numbered source links"]
    References --> Sources["Link to story sources"]
```

## Source Reference Navigation

The module exports the shared anchor identifier `SECURITY_STORY_SOURCES_ID` with the value `story-sources`. Every reference link uses a fragment URL built from that identifier, so all references navigate to the same sources strip rather than to separate source records.

The source link behavior is intentionally simple:

- **Destination:** `#story-sources`.
- **Visible label:** `[n]`.
- **Accessible name:** `Source n`.
- **Interaction:** underline appears on hover, with an underline offset applied by the component's class list.

The sources strip must therefore expose a matching `story-sources` anchor for the links to land correctly. `StoryHighlights` does not create or verify that destination.

## Component Interaction

```mermaid
sequenceDiagram
    participant Page as "Security Story Page"
    participant Highlights as "StoryHighlights"
    participant Scope as "Loading Scope"
    participant Browser as "Browser"
    participant Sources as "Sources Strip"
    Page->>Highlights: Provide story highlights
    Highlights->>Scope: Read loading state
    alt loading
        Scope-->>Highlights: Active
        Highlights-->>Page: Render three skeleton rows
    else loaded with highlights
        Scope-->>Highlights: Inactive
        Highlights-->>Page: Render text and reference links
        Browser->>Highlights: Activate source reference
        Highlights-->>Sources: Navigate to story-sources
    else loaded without highlights
        Scope-->>Highlights: Inactive
        Highlights-->>Page: Render null
    end
```

## Styling and Layout

The list uses a shared class constant, `LIST_CLASS`, for both loading and loaded states:

- Vertical spacing is based on `--spacing-system-sf`.
- Left padding is based on `--spacing-system-mf`.
- The list remains a block list. The implementation comment specifically preserves this choice because Safari may omit bullets when list items are flex items.

The loaded state adds:

- `list-disc` for semantic bullet markers.
- `text-ods-text-primary` for highlight text.
- `text-h4` for the highlight scale.
- `marker:text-ods-accent` for accent-colored bullets.

Reference links add an underline offset and enable underlining on hover. The component does not introduce inline style objects or local layout calculations.

## Accessibility Behavior

The component uses native list semantics, which gives assistive technologies a meaningful grouping for multiple highlights. Source references are links rather than click handlers, and each link has an explicit accessible label in the form `Source n`.

The visible reference number remains part of the sentence, including a preceding space. This supports readable wrapping when a reference appears at the end of a line. The implementation uses a fragment for each reference so the spacing and link remain adjacent without introducing an extra wrapper element.

The loading rows expose `data-loading-item`, consistent with the loading conventions used by the surrounding component library. The component does not itself announce loading status or manage focus; those behaviors are expected to be supplied by the parent loading system.

## Dependencies

### Direct Dependencies

| Dependency | Role |
| --- | --- |
| React `Fragment` | Groups the reference spacing and link without adding a DOM wrapper. |
| Next Link embed shim | Provides the application's link abstraction for the `#story-sources` fragment. |
| `SecurityStory` type | Supplies the `highlights` property shape through `Pick`. |
| `cn` utility | Combines the shared list classes with loaded-state classes. |
| `TextLineSkeleton` | Represents each highlight while loading. |
| `useLoadingScope` | Reads the active loading boundary. |

### Relationship to the Frontend Library

The component is supplied by the OpenFrame frontend library artifact consumed by this repository. The application is responsible for placing it in the security-story page composition and for rendering the corresponding sources strip. Data acquisition and security-story domain typing are outside this component's implementation boundary.

## Data and Contract Considerations

The component assumes that `story.highlights` is an array. For each entry, it assumes `text` is renderable text and `refs` is an iterable collection of values suitable for display in a fragment URL label and accessible name.

Reference values are interpolated into text rather than used to construct the URL. This means the destination is fixed to the sources strip, while the number communicates which source the reader should inspect there. The source strip and the story data must agree on the meaning and ordering of those reference numbers.

The list item key is `h.text`. Highlight text should therefore be unique within a story. Duplicate highlight text would produce duplicate React keys and should be avoided or addressed if the upstream data contract permits duplicates.

## Operational Behavior

`StoryHighlights` is marked as a client component because it reads the client-side loading scope and uses the application link abstraction. It has no network operation, subscription, mutation, timer, or local state. Re-rendering is driven by prop changes and changes to the loading context.

The component's runtime behavior can be summarized as follows:

| Condition | Output |
| --- | --- |
| Loading scope is active | Three full-width skeleton rows. |
| Loading scope is inactive and highlights are empty | `null`. |
| Loading scope is inactive and highlights are present | Bulleted list with text and source links. |

## Testing Guidance

Tests for this module should verify behavior rather than implementation details:

1. An active loading scope renders exactly three loading list items.
2. A non-empty highlights collection renders one list item per highlight.
3. Highlight text appears in the supplied order.
4. Each reference appears as `[n]` and has an accessible name of `Source n`.
5. Every reference points to `#story-sources`.
6. An empty loaded collection renders no highlight section.
7. The list uses semantic `ul` and `li` elements.
8. Multiple references preserve the intended spacing and order.
9. Repeated or unusual reference values are handled consistently with the upstream data contract.

Visual regression coverage should include loading, one highlight, multiple references, long wrapping text, and the empty state. The long-text case is especially useful because reference links are deliberately rendered within the sentence so they can wrap naturally.

## Maintenance Notes

- Keep `SECURITY_STORY_SOURCES_ID` synchronized with the anchor used by the story sources strip.
- Preserve the three-row loading contract unless the surrounding security-story layout changes with it.
- Preserve block-list behavior unless browser support and marker rendering are re-evaluated.
- Use the shared link shim, skeleton, loading scope, and class utility instead of introducing local equivalents.
- If the highlight data shape changes, update the `SecurityStory` type and this component's narrow prop contract together.
- If source references should navigate to individual records in the future, update both the URL contract and the sources-strip behavior; changing only the visible reference label would make navigation misleading.
