# Security Story Card List

The Security Story Card List module renders the reusable vertical list of security-story cards. It is the collection-level renderer used wherever an application surface presents multiple security stories, including the compact `digest` presentation used for recap or email-oriented lists.

The module is supplied by the OpenFrame Frontend Core package and is consumed by applications in this repository through that package. Its implementation is intentionally small: it combines loading-state coordination, placeholder-row generation, spacing rules, and delegation to the Security Story Card component.

## Source And Ownership

- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** `openframe-frontend-core/src/components/shared/security-story/security-story-card-list.tsx`
- **Source repository:** [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-card-list.tsx)
- **Runtime boundary:** Applications in this repository use the packaged component rather than defining a local copy.

## Responsibilities

The Security Story Card List has four primary responsibilities:

1. Accept an optional collection of `SecurityStorySummary` records.
2. Resolve loading from both the surrounding loading scope and the component's explicit `loading` prop.
3. Render exactly `skeletonRows` placeholder cards while loading.
4. Render one list item and one Security Story Card for each story when loading is complete.

It does not fetch stories, sort or filter records, choose a page size, or interpret story content. Those concerns belong to the owning page, data layer, or the Security Story Card component.

## Architecture Overview

```mermaid
flowchart LR
    Consumer["Security story surface"] --> CardList["Security Story Card List"]
    LoadingScope["Loading scope"] --> CardList
    StoryData["SecurityStorySummary[]"] --> CardList
    CardList --> LoadingDecision["Effective loading state"]
    CardList --> Rows["Story rows or skeleton rows"]
    Rows --> Card["Security Story Card"]
    CardList --> ClassNames["cn class-name composition"]
    LoadingDecision --> Card
```

The list is an orchestration component. It supplies each child card with the same effective loading state and presentation size, while the child card owns the visual representation of an individual story or its skeleton.

## Public API

### Security Story Card List Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `stories` | `SecurityStorySummary[]` | `[]` | Story summaries to display after loading completes. It is not required while loading. |
| `loading` | `boolean` | `false` when omitted | Explicitly marks the list as loading. |
| `skeletonRows` | `number` | No default | Number of skeleton cards to render while loading. The caller should provide the list page size or result limit. |
| `size` | `SecurityStoryCardSize` | `'default'` | Card presentation size. The `digest` value uses the compact recap layout. |
| `className` | `string` | No class | Additional classes applied to the outer list. |

The `skeletonRows` prop is required even when `stories` is available because the component must know the intended list shape before data is ready. The implementation does not clamp, validate, or otherwise transform this value.

## Rendering And State Model

The effective loading state is calculated as follows:

```text
Effective loading = loading scope is active OR loading prop is truthy
```

When the effective state is loading, the component creates an array with `skeletonRows` entries. Each entry is `undefined`, which is the signal passed to Security Story Card to render its loading representation. The supplied `stories` array is not used to determine the number of rows in this state.

When the effective state is not loading, the component maps the supplied stories array. Because `stories` defaults to an empty array, an absent collection produces an empty `ul` rather than an exception.

```mermaid
flowchart TD
    Start["Receive props"] --> Scope["Read loading scope"]
    Scope --> Combine["Combine scope state and loading prop"]
    Combine --> Loading{{"Effective loading?"}}
    Loading -->|"Yes"| Skeleton["Create skeletonRows undefined entries"]
    Loading -->|"No"| Stories["Use stories array"]
    Skeleton --> Map["Map rows to list items"]
    Stories --> Map
    Map --> Child["Render Security Story Card"]
    Child --> Finish["Return vertical unordered list"]
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Surface as Security story surface
    participant List as Security Story Card List
    participant Scope as Loading scope
    participant Card as Security Story Card
    Surface->>List: Provide stories, loading, skeletonRows, and size
    List->>Scope: Read shared loading state
    Scope-->>List: Return scope loading status
    List->>List: Resolve effective loading state
    alt Loading
        List->>Card: Render one loading card per skeleton row
    else Loaded
        List->>Card: Render one card per story
    end
    Card-->>Surface: Render card content or skeleton
```

## Layout Behavior

The root element is an unordered list with a flex-column layout. The gap between cards is the only list-level divider or separation mechanism; the component does not add borders between rows.

Spacing depends on the selected card size:

- `default` uses `var(--spacing-system-mf)`.
- `digest` uses `var(--spacing-system-sf)`.

The caller-provided `className` is combined with these base and size-specific classes through the shared `cn` utility. This allows a surface to add layout or positioning styles without replacing the component's required vertical-list behavior.

```mermaid
flowchart TD
    ListElement["ul flex column"] --> SizeCheck{{"size is digest?"}}
    SizeCheck -->|"Yes"| SmallGap["Apply compact spacing token"]
    SizeCheck -->|"No"| MediumGap["Apply default spacing token"]
    SmallGap --> Custom["Merge className"]
    MediumGap --> Custom
    Custom --> Items["Render li elements"]
```

## Row Identity And Loading Markers

Each row is rendered as an `li` with `data-loading-item`:

- Loaded rows use the story slug as their React key when a slug exists.
- Rows without a slug fall back to their array index.
- Skeleton rows have no story and therefore use their array index.

The `data-loading-item` attribute provides a stable DOM marker for loading-aware styling, testing, or surrounding UI behavior. The list itself does not attach event handlers or perform navigation; those behaviors remain with the card and its owning surface.

## Data And Type Dependencies

The module depends on three shared contracts or utilities:

| Dependency | Role |
| --- | --- |
| `SecurityStorySummary` | The summary record type accepted by `stories`. |
| `SecurityStoryCardSize` | The allowed card-size values, including `default` and `digest`. |
| `cn` | Combines the base list classes, size-specific gap class, and optional custom classes. |
| `useLoadingScope` | Supplies loading state inherited from an enclosing loading boundary. |
| `SecurityStoryCard` | Renders each story card or its loading skeleton. |

The list does not require the full security-story detail model. It receives summary records and forwards each record to the card renderer. This keeps collection layout independent from story-detail concerns such as evidence, fixes, history, or impact sections.

## Loading Scenarios

### Explicit Loading

A parent can set `loading` to `true` while a request is in progress. The list renders the requested number of skeleton rows even if an earlier `stories` value is still present.

### Inherited Loading

A parent can place the list inside a loading scope. `useLoadingScope` causes the list to render skeletons when the surrounding scope is active, without requiring every list instance to receive a separate loading prop.

### Combined Loading

If either source reports loading, the list is loading. The explicit prop cannot disable an active loading scope because the two values are combined with a logical OR.

### Loaded Empty State

When loading is false and `stories` is absent or empty, the list renders no rows. Empty-state messaging is outside this module and should be supplied by the owning surface.

## Presentation Modes

### Default Mode

The default mode is intended for the standard story-list presentation. It uses the default Security Story Card size and the larger `var(--spacing-system-mf)` gap.

### Digest Mode

The `digest` mode is intended for a compact recap, including an email's list of stories. It passes the mode to every child card and uses the smaller `var(--spacing-system-sf)` gap so the complete list remains compact.

The list does not change the story data or content for digest mode; it changes only the presentation contract and inter-card spacing.

## Process Flow For Maintainers

```mermaid
flowchart TD
    Input["Parent supplies props"] --> Defaults["Apply stories and size defaults"]
    Defaults --> ScopeRead["Read useLoadingScope"]
    ScopeRead --> Effective["Compute effective loading"]
    Effective --> RowsSelect{{"Loading?"}}
    RowsSelect -->|"Yes"| SkeletonRows["Allocate skeletonRows placeholders"]
    RowsSelect -->|"No"| StoryRows["Select stories"]
    SkeletonRows --> ListItems["Create li and loading card"]
    StoryRows --> ListItems
    ListItems --> Classes["Apply size gap and custom classes"]
    Classes --> Output["Return ul"]
```

## Extension Guidelines

When changing this module, preserve the following invariants:

- Keep the outer semantic list as `ul` with one `li` per rendered card.
- Preserve the loading-scope check so nested loading boundaries continue to work.
- Keep skeleton row count independent from the loaded story count.
- Forward the effective loading state and selected size to every Security Story Card.
- Retain stable story-based keys where a slug is available.
- Use the shared `cn` utility when adding or changing class composition.
- Keep empty-state presentation in the parent surface rather than introducing implicit content here.

Changes to `SecurityStorySummary`, `SecurityStoryCardSize`, or Security Story Card behavior should be reviewed together with this module because the list forwards those contracts directly.

## Operational Boundaries

The Security Story Card List is a presentational boundary. It does not own:

- API calls or subscriptions
- pagination or cursor management
- story filtering or ordering
- URL construction
- analytics events
- empty-state copy
- card-level actions
- security-story authorization decisions

These boundaries make the list safe to reuse across pages and recap surfaces, while allowing each consumer to control data acquisition and surrounding page behavior.
