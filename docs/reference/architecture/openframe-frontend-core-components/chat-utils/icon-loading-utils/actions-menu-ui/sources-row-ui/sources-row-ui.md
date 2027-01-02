# Sources Row Ui

Sources Row Ui is a small presentation component from the OpenFrame Frontend Core library. It renders a compact, consistent summary of content sources: an avatar stack for source imagery followed by up to two source names and an optional count of additional sources. The component is used for source attribution in surfaces such as story cards and live pages.

The implementation is published by the OpenFrame OSS Library and consumed here through the `@flamingo-stack/openframe-frontend-core` artifact. The canonical implementation is [`sources-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/sources-row.tsx).

## Module Position

Sources Row Ui is a child module of the OpenFrame Frontend Core Components module. It has one documented core component, `SourcesRow`, and relies on shared data-sync types, loading primitives, avatar presentation, loading-scope state, and typography from the same frontend component library.

```mermaid
flowchart TD
    Consumer["Story Card or Live Page"] --> SourcesRow["SourcesRow"]
    SourcesRow --> SourceData["PicturedSource Data"]
    SourcesRow --> AvatarStack["AvatarStack"]
    SourcesRow --> LoadingScope["useLoadingScope"]
    SourcesRow --> Skeleton["TextLineSkeleton"]
    SourcesRow --> Typography["Span"]
```

## Purpose And Responsibilities

The Sources Row Ui component has a deliberately narrow responsibility:

- Accept the sources to picture and name, plus the total source count.
- Display source imagery through the shared `AvatarStack` component.
- Display no more than two source names.
- Append `and N more` when the total exceeds the number of named sources.
- Coordinate explicit loading state with the ambient loading scope.
- Render a skeleton instead of source text while loading.
- Preserve compact layouts by applying minimum-width and truncation styles.

It does not fetch sources, resolve source identities, group sources, or decide which sources should be passed in. Those concerns belong to the consuming feature and its data preparation layer.

## Component API

### SourcesRow

`SourcesRow` is a client-side React component with the following props:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `sources` | `readonly PicturedSource[]` | Yes | The source records used for avatar images and names. The order determines both visual order and naming order. |
| `total` | `number` | Yes | The complete number of sources represented by the row. It may be greater than the length of `sources`. |
| `ringClassName` | `string` | No | Additional class name passed to `AvatarStack` for the rings between avatar faces. It is useful when the row is displayed outside a card. |
| `loading` | `boolean` | No | Explicitly marks the row as loading. It is combined with the ambient loading scope. |

The component imports `PicturedSource` and `SOURCES_ROW_FACES` from the library's data-sync types. `SOURCES_ROW_FACES` controls the maximum number of faces shown by the avatar stack; the row itself names at most two sources through the local `SOURCES_NAMED` constant.

## Rendering Model

The component derives two display values before rendering:

1. `named` is created by taking the first two source records and mapping them to their `name` values.
2. `more` is calculated as `max(total - named.length, 0)` so the displayed remainder never becomes negative.

The avatar stack receives all supplied `sources`, while `total` and the shared face limit determine how many faces and the overflow indicator are shown. The text row intentionally uses the same first sources for naming, keeping imagery and text ordered consistently.

```mermaid
flowchart LR
    Input["sources and total"] --> Named["Take first two names"]
    Input --> Faces["Pass sources to AvatarStack"]
    Named --> Count["Calculate total minus named count"]
    Faces --> Visuals["Avatar faces and overflow circle"]
    Count --> Text["Names and optional and N more"]
    Visuals --> Row["Compact source row"]
    Text --> Row
```

## Layout And Visual Composition

The root element uses a horizontal flex layout with the following behavior:

- `items-center` vertically aligns avatars and text.
- `min-w-0` allows the text child to shrink inside constrained cards or columns.
- A system spacing token separates the avatar stack from the label.

The non-loading label uses `Span` with a secondary tone and `truncate`. Consequently, long source names remain on one line and are visually clipped rather than expanding the parent layout. `AvatarStack` is configured with `size="xs"` and the accessible label `Sources`.

```mermaid
flowchart TD
    Row["Sources Row Container"] --> Faces["Extra Small AvatarStack"]
    Row --> Label["Secondary Truncated Span"]
    Faces --> Pictures["Source Pictures"]
    Faces --> Overflow["Optional Overflow Count"]
    Label --> Names["Up to Two Names"]
    Label --> Remainder["Optional and N more"]
```

## Loading Behavior

Loading is enabled when either source is loading:

```text
loading = ambient loading scope OR explicit loading prop
```

The ambient value comes from `useLoadingScope()`. This lets a parent loading boundary control the row without requiring every consumer to pass a prop. An explicit `loading` prop remains available for local or standalone loading states.

When loading is true:

- `AvatarStack` receives `loading={true}` and is responsible for its avatar loading presentation.
- The source label is replaced with `TextLineSkeleton`.
- The skeleton uses the `h6` type and a fixed `w-40` width to provide a stable text placeholder.
- Source names and the remainder text are not rendered.

When loading is false, the actual names and remainder count are rendered.

```mermaid
flowchart TD
    Start["Render SourcesRow"] --> Ambient["Read useLoadingScope"]
    Ambient --> Combine["Combine ambient and explicit loading"]
    Combine --> Decision{{"Loading?"}}
    Decision -->|"Yes"| LoadingView["Loading AvatarStack and TextLineSkeleton"]
    Decision -->|"No"| ReadyView["AvatarStack and source label"]
```

## Source Count Semantics

The component distinguishes between the source records supplied for display and the total number of sources available:

- `sources` can be a partial list, such as the records selected for the first visible faces.
- `total` represents every source associated with the row.
- The named count is capped at two, even when more source records are supplied.
- The remainder is based on `total`, not on the number of avatar faces rendered.
- A non-positive remainder is omitted entirely.

Examples:

| `sources.length` | `total` | Text result |
| ---: | ---: | --- |
| 0 | 0 | Empty source text beside the avatar stack |
| 1 | 1 | The first source name |
| 2 | 2 | The first and second source names, comma-separated |
| 2 | 5 | The first two names followed by `and 3 more` |
| 4 | 5 | Only the first two names followed by `and 3 more` |

The implementation clamps the remainder with `Math.max`, protecting the label from negative values when the input list is longer than `total` or when inconsistent data is received.

## Component Interaction

`SourcesRow` coordinates existing primitives rather than implementing avatar, typography, or loading behavior itself.

| Dependency | Role In Sources Row Ui |
| --- | --- |
| `PicturedSource` | Defines the source records accepted by the row and avatar stack. |
| `SOURCES_ROW_FACES` | Supplies the shared maximum face count for source rows. |
| `AvatarStack` | Renders source pictures, face overlap, overflow indication, accessible labeling, and avatar loading state. |
| `useLoadingScope` | Provides loading state inherited from a parent scope. |
| `TextLineSkeleton` | Supplies the placeholder for the source label during loading. |
| `Span` | Applies the secondary text treatment and truncation behavior. |

This separation keeps source-row policy local while preserving the visual language of the shared component library.

## End-To-End Display Flow

```mermaid
sequenceDiagram
    participant Parent as "Parent Surface"
    participant Row as "SourcesRow"
    participant Scope as "Loading Scope"
    participant Stack as "AvatarStack"
    participant Text as "Span or TextLineSkeleton"
    Parent->>Row: "Pass sources, total, and optional loading"
    Row->>Scope: "Read ambient loading state"
    Scope-->>Row: "Return loading status"
    Row->>Row: "Select two names and calculate remainder"
    Row->>Stack: "Pass sources, total, face limit, and loading"
    alt "Loading"
        Row->>Text: "Render TextLineSkeleton"
    else "Ready"
        Row->>Text: "Render names and optional remainder"
    end
    Stack-->>Parent: "Render source faces"
    Text-->>Parent: "Render source label or placeholder"
```

## Usage Pattern

A consumer supplies the records it wants pictured and named, along with the authoritative total. The row does not require a separate formatting callback.

```tsx
<SourcesRow
  sources={picturedSources}
  total={sourceTotal}
  ringClassName="ring-card"
  loading={isLoading}
/>
```

The exact `PicturedSource` construction and the source-selection policy are owned by the consuming feature. Keep those decisions outside `SourcesRow` so the component remains reusable across cards, pages, and other attribution surfaces.

## Accessibility And Responsive Behavior

The component delegates source-image accessibility to `AvatarStack`, which receives the group label `Sources`. The text label provides a readable representation of the first sources and the total remainder for users who can see the row.

For narrow containers, `min-w-0` on the row and text span, together with `truncate`, prevents source attribution from forcing horizontal overflow. Consumers should place the component in a container that provides an appropriate width and should avoid relying on the truncated text as the only way to access full source details.

## Maintenance Guidance

When changing this component:

- Preserve the distinction between the visible `sources` list and the authoritative `total`.
- Keep the naming limit aligned with the intended compact-row design unless the product requirement changes.
- Pass loading through to both the avatar and text presentations so the row does not expose partially loaded content.
- Retain `min-w-0` and truncation behavior unless the parent layout contract changes.
- Prefer shared `AvatarStack`, typography, and skeleton primitives over local replacements.
- Update the source library implementation and its consumers together when changing the `PicturedSource` contract or the shared face-count constant.

## Summary

Sources Row Ui provides a compact source-attribution pattern for OpenFrame surfaces. `SourcesRow` combines a shared avatar stack with a bounded name label, computes a safe remainder count from the total source count, and supports both explicit and scoped loading states. Its single-purpose design makes it a presentation boundary: data preparation remains with callers, while consistent source imagery, naming, overflow, loading, and responsive behavior remain centralized in the component.
