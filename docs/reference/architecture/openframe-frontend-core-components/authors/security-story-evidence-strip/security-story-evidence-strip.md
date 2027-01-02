# Security Story Evidence Strip

The Security Story Evidence Strip is a reusable client-side presentation component from the OpenFrame frontend core library. It renders the posts and reports that support a security story as a horizontally scrolling strip of evidence cards. The same component also provides a stable loading presentation while evidence is being read.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is available in the [security-story-evidence-strip.tsx source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-evidence-strip.tsx).

## Purpose and Responsibilities

Security Story Evidence Strip has four primary responsibilities:

1. Render a collection of `SecurityStoryEvidence` records as evidence cards.
2. Optionally associate each evidence item with the story it supports.
3. Coordinate loading state from both the local `loading` prop and the surrounding loading scope.
4. Present a fixed-size skeleton strip until evidence is available, without relying on a parent component to create loading cards.

The component intentionally delegates card rendering to `SecurityStoryEvidenceCard` and horizontal marquee behavior to the shared `CardsStrip` component. It therefore acts as an orchestration layer rather than a data-fetching or content-transformation layer.

## Module Location and Ownership

| Concern | Location or dependency |
| --- | --- |
| Strip orchestration | `security-story-evidence-strip.tsx` in OpenFrame frontend core |
| Evidence record type | `../../../types/security-story` |
| Horizontal scrolling and card layout | `../../features/cards-strip` |
| Loading-scope state | `../../ui/loading-scope` |
| Individual evidence card | `./security-story-evidence-card` |
| Optional story label model | `./security-story-evidence-story-link` |

The source file belongs to the OpenFrame OSS Library, while OpenFrame OSS Frontend consumes the packaged frontend-core artifact. The module does not publish an application-specific API or make network requests itself.

## Architecture Overview

```mermaid
flowchart LR
    Parent["Security Story Page or Home"] --> Strip["Security Story Evidence Strip"]
    Scope["Loading Scope"] --> Strip
    Strip --> CardsStrip["Cards Strip"]
    Strip --> EvidenceCard["Security Story Evidence Card"]
    Types["Security Story Evidence Types"] --> Strip
    StoryLink["Evidence Story Link Types"] --> Strip
    CardsStrip --> EvidenceCard
```

The parent supplies evidence items and optional story metadata. The strip derives the effective loading state, configures the shared card-strip engine, and maps each item to an evidence card.

## Public API

### `SecurityStoryEvidenceStripItem`

`SecurityStoryEvidenceStripItem` is the row model consumed by the strip:

- `item`: A `SecurityStoryEvidence` record containing the source data for one evidence card.
- `story`: An optional `SecurityStoryEvidenceStory` record identifying the story supported by the source.

The `story` field is useful when one strip spans multiple stories, such as a home page showing evidence associated with several recent stories. It can be omitted when the strip appears within a single story context.

### `SecurityStoryEvidenceStripProps`

| Property | Type | Behavior |
| --- | --- | --- |
| `items` | `SecurityStoryEvidenceStripItem[]` | Evidence records rendered when the component is not loading. |
| `withStory` | `boolean` | Defaults to `false`. Indicates that cards should include their associated story context. |
| `loading` | `boolean` | Optional local loading override. |
| `id` | `string` | Optional element identifier, suitable for in-page evidence references. |
| `className` | `string` | Optional class name applied to the outer wrapper. |

The component accepts no callbacks, fetch functions, navigation handlers, or mutation controls. Those concerns remain with the surrounding security-story page and card components.

## Rendering Behavior

### Normal Rendering

When loading is false and `items` contains records, the component creates one `SecurityStoryEvidenceCard` per item. Each card receives:

- The evidence record through `item`.
- The optional story record through `story`.
- `textLines={3}` to keep the card text region consistent.
- `className="h-full"` so cards fill their managed strip cell.

The card key combines the evidence URL and position:

```text
${row.item.url}-${row.item.position}
```

This gives React a key based on the source identity and its position in the evidence collection.

### Empty State

If the effective loading state is false and `items` is empty, the component returns `null`. It does not render an empty-state message, title, or placeholder. Empty-state communication belongs to the enclosing security-story experience.

### Loading Rendering

While loading, the strip renders four loading cards. Each card uses three text-line placeholders and receives a blank story object when `withStory` is enabled. This preserves the card shape and story-label layout during loading without exposing incomplete content.

Loading cards are rendered directly as children of `CardsStrip`. The component also passes an equivalent skeleton configuration to `CardsStrip`, allowing the shared strip implementation to retain its own loading contract.

### Loading State Resolution

The effective loading state is calculated as follows:

```text
loading = useLoadingScope() || Boolean(loadingProp)
```

Consequences:

- An active loading scope forces the strip into loading mode.
- A true `loading` prop also forces loading mode.
- A false local prop cannot turn off an active loading scope.
- When neither source is active, normal item rendering is used.

## Data and Rendering Flow

```mermaid
flowchart TD
    Input["Parent supplies items and props"] --> Resolve["Resolve loading scope and loading prop"]
    Resolve --> LoadingCheck{{"Loading?"}}
    LoadingCheck -->|"Yes"| StoryShape["Create optional blank story shape"]
    StoryShape --> Skeletons["Render four loading evidence cards"]
    Skeletons --> StaticStrip["Cards Strip with auto-scroll disabled"]
    LoadingCheck -->|"No"| EmptyCheck{{"Items empty?"}}
    EmptyCheck -->|"Yes"| Nothing["Render nothing"]
    EmptyCheck -->|"No"| MapItems["Map evidence items to cards"]
    MapItems --> MovingStrip["Cards Strip with auto-scroll enabled"]
```

## Layout and Interaction Configuration

The strip configures `CardsStrip` with a deliberately constrained interaction model:

| Configuration | Value | Rationale |
| --- | --- | --- |
| Title | Disabled | The surrounding security-story page owns section titling. |
| Chevrons | Disabled | Evidence advances through the shared strip behavior rather than explicit arrow controls. |
| Desktop card width | `320` | Keeps every managed cell at the same width. |
| Mobile card width | `320` | Preserves one card width across breakpoints so the row drifts at one pace. |
| Auto-scroll | Enabled only when not loading | Evidence can drift after it is available, while loading remains still. |
| Skeleton count | `4` | Provides a typical loading strip without pagination semantics. |
| Card text lines | `3` | Keeps evidence cards in a consistent visual row height. |

The strip is designed for a marquee-like experience. The shared `CardsStrip` implementation loops overflowing cards and pauses on hover according to its own behavior. Security Story Evidence Strip only supplies the configuration and children.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Security Story Page
    participant Strip as Security Story Evidence Strip
    participant Scope as Loading Scope
    participant Cards as Cards Strip
    participant Card as Security Story Evidence Card

    Parent->>Strip: Provide items and display props
    Strip->>Scope: Read active loading state
    Scope-->>Strip: Return scoped loading status
    Strip->>Strip: Combine scope status with loading prop
    alt Loading is active
        Strip->>Cards: Configure fixed widths and disabled auto-scroll
        Strip->>Card: Create four loading cards with three text lines
        Card-->>Cards: Return loading card content
    else Evidence is available
        Strip->>Cards: Configure fixed widths and enabled auto-scroll
        loop For each evidence item
            Strip->>Card: Pass evidence and optional story
            Card-->>Cards: Return rendered evidence card
        end
    end
    Cards-->>Parent: Render the evidence strip
```

## Story Context and `withStory`

`withStory` controls whether the strip prepares story context for loading cards. When enabled, the component creates this blank shape:

```typescript
{
  title: '',
  slug: '',
  url: ''
}
```

The shape is passed as the loading card's `story` value. During normal rendering, each row's actual `story` value is passed through unchanged. This makes the loading layout match the multi-story layout without inventing display content.

The prop is especially relevant for a home or aggregate view where evidence cards may support different stories. On a single story page, the enclosing context can generally omit it because the story is already known.

## Anchoring and Accessibility-Related Behavior

When `id` is provided, it is applied to the outer wrapper and the wrapper receives `tabIndex={-1}`. This supports programmatic focus or scrolling to the evidence section, including story references that target the section by identifier.

When `id` is absent, no `tabIndex` is added. The component does not introduce a focus target unnecessarily.

The component itself does not define card semantics, link behavior, or source attribution. Those responsibilities belong to `SecurityStoryEvidenceCard` and its related evidence-link components.

## State Matrix

| Loading scope | `loading` prop | Items | Result |
| --- | --- | --- | --- |
| Inactive | False or absent | Empty | Render nothing. |
| Inactive | False or absent | Non-empty | Render evidence cards with auto-scroll. |
| Inactive | True | Empty or non-empty | Render four loading cards with auto-scroll disabled. |
| Active | False or absent | Empty or non-empty | Render four loading cards with auto-scroll disabled. |
| Active | True | Empty or non-empty | Render four loading cards with auto-scroll disabled. |

This matrix shows why the component can be mounted before evidence has arrived: an empty collection is hidden only after all loading signals are inactive.

## Error and Boundary Behavior

The implementation has no explicit error branch. In particular, it does not:

- Fetch evidence.
- Retry failed requests.
- Display an error state.
- Normalize evidence records.
- Filter or sort items.
- Paginate the collection.
- Provide a fallback card for malformed records.

A parent data layer is responsible for producing valid `SecurityStoryEvidenceStripItem` records and deciding how failures should be represented. The strip only distinguishes between loading, empty, and populated states.

## Integration Guidance

Use Security Story Evidence Strip when a page needs a visual row of supporting posts or reports and wants the standard OpenFrame evidence-card presentation.

Recommended integration sequence:

1. Load or derive `SecurityStoryEvidence` records in the parent page or view model.
2. Wrap each record in a `SecurityStoryEvidenceStripItem`.
3. Set `withStory` when one strip spans multiple stories.
4. Pass `loading` while the parent data request is unresolved, or rely on the surrounding loading scope.
5. Provide an `id` when another part of the story page links to the evidence section.
6. Let the strip own card sizing and marquee configuration rather than duplicating those values in the parent.

Example usage:

```tsx
<SecurityStoryEvidenceStrip
  id="evidence"
  items={evidenceItems}
  withStory
  loading={isEvidenceLoading}
/>
```

The example assumes that `evidenceItems` has already been shaped as `SecurityStoryEvidenceStripItem[]` and that the parent has decided whether aggregate story labels are required.

## Performance and Stability Considerations

- The component renders a bounded set of four skeleton cards during loading.
- Normal rendering maps only the supplied evidence items and does not duplicate the collection for animation.
- Auto-scroll is disabled during loading, avoiding motion while placeholders are visible.
- The fixed card width prevents breakpoint-dependent drift-rate changes in the strip engine.
- React keys use evidence URL and position, which helps preserve card identity when the evidence collection is refreshed.
- The component is marked `'use client'` because it reads loading context and participates in interactive strip behavior.

## Related Security Story Responsibilities

Security Story Evidence Strip is one part of the broader security-story component family. The surrounding components are responsible for concerns that this module deliberately does not duplicate:

- Evidence-card content, source presentation, and individual links are handled by the evidence-card and evidence-story-link components.
- Story-level layout and page composition are handled by the security-story detail, grid, deck, and page-frame components.
- Security-story evidence and story shapes are defined in the security-story type modules.
- Source grouping, labels, and URL behavior are handled by the corresponding security-story utility modules.

Refer to the [OpenFrame OSS Library security-story source tree](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story) for the implementation family surrounding this module.

## Summary

Security Story Evidence Strip provides the standard evidence-row orchestration for security-story experiences. It combines loading-scope awareness, four-card skeleton rendering, fixed 320-pixel card sizing, optional story context, and shared marquee behavior while keeping data access and page-level empty or error states outside the component. Its small public API makes it suitable for both a single story page and an aggregate view of evidence spanning several stories.
