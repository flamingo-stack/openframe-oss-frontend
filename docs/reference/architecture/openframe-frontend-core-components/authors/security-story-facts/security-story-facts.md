# Security Story Facts

The Security Story Facts module renders a compact, accessible list of technical facts for a security story. It presents each fact as a label and value pair, supports values containing links or other React content, and provides a skeleton representation while the surrounding loading scope or the component itself is loading.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package and is used by the frontend application through the shared security-story component set. The source implementation is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-facts.tsx).

## Purpose And Scope

Security Story Facts is a presentation component rather than a data-access component. It does not fetch, transform, or persist security-story data. Callers provide an ordered array of facts, and the component formats that array as a definition list.

The component is intended for technical detail sections such as:

- The “Details for your IT person” area of a security story.
- A CVE detail page where identifiers, versions, or affected products are displayed.
- Other story views that need a two-column label-and-value presentation on wider content areas.

The module has two public TypeScript exports:

| Export | Kind | Responsibility |
| --- | --- | --- |
| `SecurityStoryFact` | Interface | Describes one label, one rendered value, and optional code-style presentation. |
| `SecurityStoryFacts` | Function component | Renders facts or loading skeleton rows. |

## Architecture Overview

Security Story Facts sits at the boundary between story data supplied by a page and shared presentation primitives supplied by the frontend library.

```mermaid
flowchart TD
    StoryPage["Security Story Page"] --> Facts["Security Story Facts"]
    StoryPage --> FactData["Ordered Security Story Facts"]
    FactData --> Facts
    Facts --> DefinitionList["Definition List"]
    Facts --> LoadingScope["Loading Scope"]
    LoadingScope --> LoadingDecision{{"Loading active?"}}
    LoadingDecision -->|"Yes"| Skeleton["Text Line Skeleton Rows"]
    LoadingDecision -->|"No"| FactRows["Label and Value Rows"]
    DefinitionList --> FactRows
```

The page decides what facts exist and in what order. Security Story Facts decides only how those facts are laid out and how loading is represented.

## Component Structure

### Security Story Fact

`SecurityStoryFact` is the input model for one row:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `label` | `string` | Yes | The human-readable name shown in the term cell. |
| `value` | `ReactNode` | Yes | The rendered fact value. It can be plain text, a link, or another React-renderable value. |
| `code` | `boolean` | No | Enables code-oriented typography and anywhere-wrapping for identifiers such as CVE IDs or versions. |

Using `ReactNode` deliberately keeps the component neutral about value presentation. A caller can supply linked evidence or formatted content without requiring Security Story Facts to know the value’s domain.

### Security Story Facts

The component accepts the following props:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `facts` | `SecurityStoryFact[]` | `[]` | Facts to render when the component is not loading. |
| `loading` | `boolean` | `undefined` | Explicitly marks the component as loading when true. |
| `skeletonRows` | `number` | `0` | Number of placeholder rows to render while loading. |

Loading is active when either `useLoadingScope()` returns true or the explicit `loading` prop is truthy. Because the component uses logical OR semantics, an explicit false value cannot override an active loading scope.

## Rendering Behavior

### Loaded State

In the loaded state, the component renders a definition list containing one row for every item in `facts`:

1. The fact label is rendered as a definition term.
2. The fact value is rendered as the corresponding definition description.
3. The row receives the shared border, spacing, and responsive grid classes.
4. The `code` flag selects code-style typography and enables wrapping at arbitrary points.
5. Non-code values use normal heading-sized text with word breaking.

The component preserves the caller’s fact order. Repeated labels are supported; rows are keyed with both the array position and label so two facts with the same label remain distinct.

### Loading State

When loading is active, `facts` is ignored and the component renders a definition list with `skeletonRows` placeholder rows. Each placeholder row contains:

- A half-width `TextLineSkeleton` for the label position.
- A full-width `TextLineSkeleton` for the value position.
- The same row layout class used by loaded content.
- A `data-loading-item` marker for loading-aware styling or inspection.

If loading is active and `skeletonRows` is zero or negative, the array construction produces no placeholder rows. The component still returns the loading list container.

### Empty State

When loading is inactive and `facts` is omitted or empty, the component renders an empty definition list. It does not provide an empty-state message, fallback row, or error state. The containing page is responsible for deciding whether an empty facts section should be hidden or accompanied by explanatory content.

## Layout And Styling

Each row uses a responsive grid:

- On narrow content widths, the label and value are stacked vertically.
- At the `content-md` breakpoint, the row becomes two columns.
- The first column can consume one flexible fraction and the second can consume two, giving longer values more room.
- Small vertical spacing separates the label and value on narrow layouts.
- A larger gap separates columns on wider layouts.
- Rows have a bottom border except for the final row.
- Vertical padding is driven by design-system spacing tokens.

The value container uses `min-w-0` so long content can shrink inside the grid. Code values additionally use anywhere-wrapping, which is important for long identifiers, hashes, and version strings that do not contain natural word boundaries.

The component combines conditional classes with the shared `cn` utility. This keeps the base value styling stable while switching between code and non-code variants.

## Data And Rendering Flow

```mermaid
flowchart LR
    Caller["Calling Page"] -->|"facts, loading, skeletonRows"| Component["Security Story Facts"]
    Component --> Scope["useLoadingScope"]
    Scope --> LoadingCheck{{"Scope or prop is loading?"}}
    LoadingCheck -->|"Yes"| RowCount["Create skeletonRows entries"]
    RowCount --> SkeletonRows["Render label and value skeletons"]
    LoadingCheck -->|"No"| FactArray["Read facts array"]
    FactArray --> MapRows["Map each fact with index"]
    MapRows --> Label["Render label"]
    MapRows --> ValueCheck{{"code enabled?"}}
    ValueCheck -->|"Yes"| CodeValue["Code typography and anywhere wrapping"]
    ValueCheck -->|"No"| TextValue["Text typography and word wrapping"]
```

No network or mutation step is present in this flow. All content is already available to the caller when the loaded branch is rendered.

## Component Interaction

```mermaid
sequenceDiagram
    participant Page as Calling Page
    participant Facts as Security Story Facts
    participant Scope as Loading Scope
    participant Skeleton as Text Line Skeleton
    Page->>Facts: Provide facts or loading props
    Facts->>Scope: Read loading state
    Scope-->>Facts: Return scoped loading state
    alt Loading is active
        Facts->>Skeleton: Render skeletonRows placeholders
        Skeleton-->>Facts: Render label and value placeholders
        Facts-->>Page: Return loading definition list
    else Loading is inactive
        Facts->>Facts: Map facts into rows
        Facts-->>Page: Return labels and values
    end
```

The sequence highlights that loading scope is read during rendering. Security Story Facts does not initiate loading and does not subscribe to a data source itself; it reacts to the state exposed by the shared loading infrastructure.

## Accessibility And Semantics

The output uses native definition-list semantics:

- The outer `dl` groups the fact collection.
- Each label is a `dt` term.
- Each corresponding value is a `dd` description.

This structure communicates the label-to-value relationship to assistive technologies more accurately than a visually styled set of generic containers. Callers should therefore provide concise, meaningful labels and ensure that custom `ReactNode` values remain keyboard accessible when they contain interactive content.

The loading branch retains the `dl` and row structure, while skeletons provide visual placeholders. The component itself does not add an ARIA busy state, loading announcement, or live region; a parent loading boundary should provide those behaviors if the page requires them.

## Integration Guidance

### Supplying Plain Values

Use a plain string when no special formatting or navigation is needed. Set `code` when the value is an identifier or version that benefits from code typography.

```tsx
const facts = [
  { label: 'Identifier', value: 'CVE-2025-0001', code: true },
  { label: 'Severity', value: 'High' },
];

<SecurityStoryFacts facts={facts} />;
```

### Supplying Rich Values

Use a React node when the value needs a link or another supported presentation. The module will render that node in the value cell without converting it to a string.

```tsx
const facts = [
  {
    label: 'Advisory',
    value: <a href="https://example.com/advisory">Read the advisory</a>,
  },
];

<SecurityStoryFacts facts={facts} />;
```

The example URL is illustrative only; production callers should provide a verified destination from their story data.

### Rendering During Data Fetching

Provide a row estimate while the surrounding page is loading so the layout reserves space comparable to the eventual facts. The explicit `loading` prop is useful when the page does not use a loading scope.

```tsx
<SecurityStoryFacts loading={isLoading} skeletonRows={facts.length || 4} />
```

When a loading scope is already active, the component will remain in its loading branch even if `loading` is false.

## Dependencies And Ownership

The module is implemented in the OpenFrame OSS Library and consumed by this repository’s web application through the frontend-core artifact. Its direct implementation dependencies are:

| Dependency | Role |
| --- | --- |
| `ReactNode` | Types rich fact values. |
| `cn` | Combines base and conditional CSS classes. |
| `TextLineSkeleton` | Draws label and value placeholders during loading. |
| `useLoadingScope` | Supplies inherited loading state from the shared loading context. |

The broader frontend artifact is pinned by this repository to the prerelease package version `@flamingo-stack/openframe-frontend-core@0.0.1124`. The component’s source of truth remains the library file linked above; this document describes the behavior exposed to the application.

## Error And Boundary Behavior

Security Story Facts does not validate fact objects at runtime. Callers should ensure that:

- Every fact has a meaningful string label.
- Values are valid React nodes.
- `skeletonRows` reflects a sensible non-negative row count.
- Links embedded in values are safe and verified before rendering.

The component has no error fallback and does not catch rendering errors from custom value nodes. Errors in those nodes are handled by the application’s normal React error-boundary strategy.

## Testing Considerations

Tests for this module should cover the observable states and semantics rather than internal class-string details alone:

1. A loaded list renders one `dt` and one `dd` for each supplied fact.
2. Fact order is preserved.
3. Repeated labels produce separate rows.
4. A code fact receives code-oriented value styling.
5. A rich value such as a link is rendered as supplied.
6. Explicit loading renders the requested number of skeleton rows and does not render fact values.
7. An active loading scope renders skeletons even when the explicit loading prop is absent or false.
8. Empty facts render an empty definition list without an invented message.
9. The final loaded row has no bottom border, while preceding rows do.
10. Long code-like values remain wrappable within the value column.

## Design Constraints And Extension Points

The component intentionally keeps data and layout concerns separate. Changes should preserve the following contracts:

- Keep `SecurityStoryFact.value` as a `ReactNode` unless all callers can be migrated, because rich values are part of the component’s purpose.
- Preserve definition-list semantics when changing markup or styling.
- Keep loading controlled by both the inherited scope and explicit prop unless the broader loading contract changes.
- Preserve duplicate-label support; labels alone are not unique identifiers.
- Keep long technical identifiers from forcing horizontal overflow.
- Prefer shared design-system tokens and primitives over component-specific loading or spacing implementations.

Potential extensions, if required by a future product surface, include an explicit empty-state slot, an accessibility status prop for loading announcements, or a configurable row layout. None of those behaviors are currently part of the module’s public contract.

## Source Reference

- [Security Story Facts source in the OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-facts.tsx)
