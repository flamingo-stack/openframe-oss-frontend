# Security Story Sources Row

The Security Story Sources Row module adapts a security story summary into the shared sources-row presentation used by the OpenFrame frontend. It is a small client-rendered boundary: it selects the source data and count from a story, applies the fallback count semantics required by older or differently populated stories, and delegates visual rendering to `SourcesRow`.

The implementation is supplied by the OpenFrame OSS Library package consumed by this application. The source file is [security-story-sources-row.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-sources-row.tsx).

## Purpose and Scope

Security Story Sources Row presents who reported or published a security story. It does not fetch data, transform individual source records, or own layout primitives. Its responsibilities are:

- Accept a partial `SecurityStorySummary` containing only source-related fields.
- Convert an absent source list into an empty list.
- Select the preferred aggregate source count when it is available.
- Fall back to the sum of post and link counts when the aggregate count is absent.
- Forward loading state to the shared `SourcesRow` component.
- Render a count of zero while the story input is unavailable.

The component is intentionally narrow so that security-story cards and detail views can use the same source presentation without passing the complete story model through the component tree.

## Ownership and Runtime Context

The module belongs to the `shared/security-story` component family in the OpenFrame OSS Library. The application consumes that library as the `@flamingo-stack/openframe-frontend-core` package. The frontend application assembles this component with the library's shared UI primitives at runtime; the component itself has no network, storage, or state-management responsibilities.

```mermaid
flowchart LR
    StoryView["Security Story View"] --> SecurityRow["Security Story Sources Row"]
    SecurityRow --> SourcesRow["Shared Sources Row"]
    SourcesRow --> AvatarStack["Avatar Stack"]
    SourcesRow --> SourceNames["Source Names and Overflow"]
    SecurityRow --> StoryTypes["Security Story Summary Type"]
```

## Component API

`SecurityStorySourcesRow` accepts one object with two properties.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `story` | `Pick<SecurityStorySummary, 'sources' \| 'sourceCount' \| 'postCount' \| 'linkCount'>` | `undefined` | Source-related story data. The full story object is not required. |
| `loading` | `boolean` | `undefined` | Indicates that the source row should display its loading treatment. |

The component returns the shared `SourcesRow` element. It does not expose a custom return type or additional event callbacks.

### Accepted Story Shape

The selected fields have the following roles:

- `sources`: Source records containing a display `name` and optional `avatarUrl`.
- `sourceCount`: Preferred number of distinct publishers and people reporting the story. It is optional because some hosts or older records may omit it.
- `postCount`: Number of source posts available for fallback aggregation.
- `linkCount`: Number of source links available for fallback aggregation.

The source model describes distinct authors and publishers, while the post and link counts represent the fallback counting model. The component preserves that distinction by preferring `sourceCount` whenever it is defined.

## Normalization Rules

The adapter applies three normalization rules before delegation:

1. **Missing story** — `sources` becomes `[]` and `total` becomes `0`.
2. **Missing sources** — `story.sources` becomes `[]`, even when the story object exists.
3. **Missing aggregate count** — `total` becomes `sourceCount` when that value is not nullish; otherwise it becomes `postCount + linkCount`.

The nullish fallback is significant. A defined count of zero is preserved as zero rather than replaced by the post-and-link sum.

```mermaid
flowchart TD
    Start["Receive story and loading"] --> HasStory{{"Story provided?"}}
    HasStory -->|"No"| EmptySources["Use empty sources and total zero"]
    HasStory -->|"Yes"| ReadSources["Read sources or use empty list"]
    ReadSources --> HasCount{{"Source count defined?"}}
    HasCount -->|"Yes"| PreferredCount["Use source count"]
    HasCount -->|"No"| FallbackCount["Use post count plus link count"]
    EmptySources --> Delegate["Delegate to shared Sources Row"]
    PreferredCount --> Delegate
    FallbackCount --> Delegate
    Delegate --> Render["Render faces, names, and overflow"]
```

## Rendering Behavior

The component delegates all visual behavior to `SourcesRow` with these values:

```typescript
<SourcesRow
  sources={story?.sources ?? []}
  total={story ? (story.sourceCount ?? story.postCount + story.linkCount) : 0}
  loading={loading}
/>
```

The delegated shared component is responsible for:

- Displaying source avatars through an avatar stack.
- Naming the first available sources.
- Appending an overflow phrase such as `and N more` when the aggregate total exceeds the named sources.
- Showing a skeleton line while loading.
- Combining its own loading scope with the explicit `loading` property.

Security Story Sources Row therefore should not duplicate avatar sizing, truncation, overflow wording, or skeleton logic. Changes to those behaviors belong in the shared sources-row implementation rather than in this adapter.

## Data Flow

```mermaid
sequenceDiagram
    participant View as Security Story View
    participant Adapter as Security Story Sources Row
    participant Shared as Shared Sources Row
    participant UI as Avatar Stack and Text
    View->>Adapter: Provide source fields and loading state
    Adapter->>Adapter: Normalize sources and total
    Adapter->>Shared: Pass sources, total, and loading
    Shared->>UI: Render avatars, names, overflow, or skeleton
    UI-->>View: Display source attribution row
```

## Integration Contract

### Source Availability

Published stories are expected to have at least one source, but the adapter remains defensive. It can render safely while the story is absent or while a story has no source array. This makes it suitable for loading states and partial data without requiring callers to construct placeholder source objects.

### Count Semantics

The displayed total is not necessarily the length of `sources`. The source array may contain only the first pictured sources, while the total describes all distinct sources. Callers should provide the aggregate `sourceCount` when the backend has calculated it. If that field is unavailable, both `postCount` and `linkCount` must be present on the supplied story shape because the adapter adds them directly.

### Loading Semantics

`loading` is forwarded unchanged. The shared row may also be loading because of a surrounding loading scope, so the explicit property is an additional signal rather than the only loading source. Loading affects presentation; it does not alter the source or count normalization performed by the adapter.

## Dependency Relationships

The module has two direct code dependencies:

| Dependency | Role |
| --- | --- |
| `SecurityStorySummary` | Supplies the typed source-related contract through a `Pick`. |
| `SourcesRow` | Supplies the shared source-avatar, naming, overflow, and loading presentation. |

The component does not directly depend on networking, routing, hooks, stores, or security-story URL utilities. Any parent view that retrieves or composes story data remains outside this module's boundary.

## Usage Pattern

A caller should pass the smallest story projection that satisfies the component contract and optionally pass loading state.

```tsx
<SecurityStorySourcesRow
  story={{
    sources: story.sources,
    sourceCount: story.sourceCount,
    postCount: story.postCount,
    linkCount: story.linkCount,
  }}
  loading={isLoading}
/>
```

When the caller already has a compatible `SecurityStorySummary`, passing the selected fields directly is sufficient. The component does not require identifiers, titles, URLs, urgency, or other story metadata.

## Edge Cases

| Situation | Result |
| --- | --- |
| `story` is `undefined` | Empty source list and total zero are passed to the shared row. |
| `story.sources` is `undefined` or nullish | An empty source list is passed. |
| `sourceCount` is zero | Zero is preserved; the fallback is not used. |
| `sourceCount` is absent or nullish | `postCount + linkCount` is used. |
| `loading` is true | The shared row renders its loading treatment. |
| `sources.length` is less than the total | The shared row represents the remainder as overflow text. |

## Testing and Maintenance Guidance

Tests or review should focus on the adapter's observable contract rather than reproducing the internals of the shared row. At minimum, verify:

- A missing story produces no source records and a zero total.
- A supplied source list is forwarded unchanged.
- A defined `sourceCount`, including zero, wins over the fallback.
- A missing or nullish `sourceCount` uses `postCount + linkCount`.
- The `loading` property reaches the shared row.
- The component passes only the selected story fields and does not require unrelated story data.

When changing this module, preserve the distinction between the pictured source records and the aggregate source total. Altering that relationship can produce incorrect overflow counts even when the visible avatars and names appear correct.

## Architectural Summary

Security Story Sources Row is an adapter at the boundary between domain data and shared presentation. Its value is consistency: every security-story surface can use the same source-row rendering while retaining the security-story domain's preferred count and fallback rules. Data acquisition belongs to the parent view, source presentation belongs to `SourcesRow`, and this module owns only the typed projection and normalization between them.
