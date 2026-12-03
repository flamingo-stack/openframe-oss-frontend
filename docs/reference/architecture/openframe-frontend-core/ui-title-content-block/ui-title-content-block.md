# Ui Title Content Block

The Ui Title Content Block module provides a small, reusable React presentation component for rendering a labeled value or content block. It keeps the title and content visually grouped while allowing callers to control semantic elements, spacing, colors, and CSS classes.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by OpenFrame OSS Frontend. Its implementation is a client component and does not fetch data, manage state, perform navigation, or call an API.

## Module Scope

The module contains two public exports:

- `TitleContentBlock`: the rendered React component.
- `TitleContentBlockProps`: the TypeScript contract for configuring the component.

The implementation is defined in the OpenFrame OSS Library repository at [`title-content-block.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/title-content-block.tsx).

## Architecture Overview

Ui Title Content Block is a leaf-level UI primitive. A consuming page supplies a title and a React node for the content. The component maps the requested spacing preset to utility classes, chooses the requested HTML element for each region, and renders the result inside a configurable container.

```mermaid
flowchart LR
    Consumer["Consuming page or feature"] --> Props["TitleContentBlockProps"]
    Props --> Component["TitleContentBlock"]
    Component --> Spacing["Spacing preset"]
    Component --> Title["Title element"]
    Component --> Content["Content element"]
    Spacing --> Container["Configured container"]
    Title --> Container
    Content --> Container
```

The component has no child modules in the provided module tree. It is part of the shared UI layer in `openframe-frontend-core`, rather than an application-specific feature.

## Public API

### Title Content Block

`TitleContentBlock` accepts a title string and content node, then renders them as two sibling elements inside a wrapper.

```typescript
TitleContentBlock(props: TitleContentBlockProps): React.JSX.Element
```

The component applies defaults for presentation and semantics, but every default can be overridden through props where the API allows it.

### Title Content Block Props

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `title` | `string` | Required | Text displayed in the title region. |
| `content` | `React.ReactNode` | Required | Value or composed content displayed below the title. |
| `titleColor` | `string` | `text-ods-text-secondary` | Adds a color utility class to the title. |
| `titleClassName` | `string` | `text-h5 tracking-[-0.28px]` | Controls title typography and additional title classes. |
| `contentClassName` | `string` | `text-h2 tracking-[-0.64px] text-ods-text-primary` | Controls content typography and additional content classes. |
| `containerClassName` | `string` | Empty string | Adds classes to the outer wrapper. |
| `titleAs` | `h1`, `h2`, `h3`, `h4`, `h5`, `h6`, or `div` | `div` | Selects the element used for the title. |
| `contentAs` | `h1`, `h2`, `h3`, `h4`, `h5`, `h6`, `p`, or `div` | `h4` | Selects the element used for the content. |
| `spacing` | `sm`, `md`, or `lg` | `md` | Selects the vertical gap between title and content. |

`titleColor`, `titleClassName`, `contentClassName`, and `containerClassName` are passed as class-name strings. The component does not validate or transform those strings.

## Rendering Model

The rendered structure is intentionally simple:

1. Create an outer `div` with the selected spacing class and any `containerClassName` value.
2. Combine `titleClassName` and `titleColor` for the title element.
3. Render `title` using the element selected by `titleAs`.
4. Render `content` using the element selected by `contentAs` and the supplied `contentClassName`.

```mermaid
sequenceDiagram
    participant Caller as Consumer
    participant Block as TitleContentBlock
    participant React as React renderer
    Caller->>Block: Provide title, content, and optional props
    Block->>Block: Resolve defaults and spacing class
    Block->>React: Render wrapper, title element, and content element
    React-->>Caller: Display grouped title and content
```

The component does not clone, serialize, or otherwise modify the `content` node. As a result, callers can provide plain text, formatted React content, or another supported React node.

## Spacing Behavior

The `spacing` prop is converted through a fixed mapping:

| Spacing value | Applied class | Effect |
| --- | --- | --- |
| `sm` | `space-y-1` | Compact vertical spacing. |
| `md` | `space-y-2` | Default vertical spacing. |
| `lg` | `space-y-4` | Expanded vertical spacing. |

The spacing class is applied to the outer wrapper. The component does not add independent margins to the title or content elements.

## Semantic Element Selection

The component separates visual styling from document semantics:

- `titleAs` controls the title element and defaults to `div`.
- `contentAs` controls the content element and defaults to `h4`.

This allows a consuming page to select heading levels appropriate to its document outline without requiring a different component for each context. The defaults are presentation-oriented and do not guarantee a heading hierarchy; callers should choose heading elements deliberately when the block represents a document section.

```mermaid
flowchart TD
    Input["Title and content props"] --> TitleChoice{"Title element selected?"}
    TitleChoice -->|"titleAs provided"| CustomTitle["Use requested title element"]
    TitleChoice -->|"titleAs omitted"| DefaultTitle["Use div"]
    Input --> ContentChoice{"Content element selected?"}
    ContentChoice -->|"contentAs provided"| CustomContent["Use requested content element"]
    ContentChoice -->|"contentAs omitted"| DefaultContent["Use h4"]
    CustomTitle --> Output["Rendered content block"]
    DefaultTitle --> Output
    CustomContent --> Output
    DefaultContent --> Output
```

## Styling and Theming

The default styles use OpenFrame Design System utility classes:

- The title defaults to secondary text coloring and `text-h5` typography.
- The content defaults to primary text coloring and `text-h2` typography.
- Both default typography definitions include negative tracking values.

The component does not import a separate stylesheet or use inline style objects. Styling is therefore controlled by the class strings supplied by the caller and by the utility classes available in the consuming application.

When overriding styles, preserve sufficient contrast between the title and content. `titleColor` is appended after `titleClassName`, so a conflicting text-color utility supplied through `titleClassName` may be affected by CSS utility ordering.

## Data Flow and Runtime Boundaries

Ui Title Content Block is a pure rendering boundary. Data preparation belongs to the caller, while layout and element selection belong to the component.

```mermaid
flowchart TD
    Source["Caller-owned data"] --> TitleValue["title string"]
    Source --> ContentValue["content React node"]
    Options["Caller-owned presentation options"] --> Classes["Class names"]
    Options --> Elements["Element choices"]
    Options --> Gap["Spacing choice"]
    TitleValue --> Block["TitleContentBlock"]
    ContentValue --> Block
    Classes --> Block
    Elements --> Block
    Gap --> Block
    Block --> Markup["Rendered grouped markup"]
```

The module has no network, storage, authentication, event, or state-management boundary. It should be treated as deterministic for a given set of props.

## Usage Pattern

A typical use supplies a short label and a value, while selecting semantics appropriate to the surrounding page:

```tsx
import { TitleContentBlock } from '@flamingo-stack/openframe-frontend-core';

export function AccountSummary() {
  return (
    <TitleContentBlock
      title="Plan"
      content="Professional"
      titleAs="h3"
      contentAs="p"
      spacing="sm"
    />
  );
}
```

The example uses only the documented public props. A consumer can also provide a richer `content` node when a value needs additional presentation.

## Operational Characteristics

### Rendering

The component renders synchronously from props. It does not contain effects, memoization, asynchronous work, or conditional loading states.

### Client Boundary

The source file begins with the `use client` directive. This marks the module as a client component for frameworks that support server and client component boundaries. Consumers should follow the boundary rules of their application when importing it into server-rendered or client-rendered trees.

### Accessibility and Semantics

The component does not generate labels, ARIA attributes, IDs, or relationships between the title and content. Accessibility and document structure depend on the selected elements and the supplied content. Use meaningful text, choose heading levels that fit the surrounding outline, and add any required labeling relationship at the consuming component when the content needs one.

### Styling Safety

Class names are interpolated directly into the rendered `className` values. Pass trusted, application-controlled class strings rather than user-provided values.

## Maintenance Guidance

When changing this module:

1. Keep `TitleContentBlockProps` synchronized with the component defaults and element-selection logic.
2. Preserve the spacing mapping unless the design system intentionally changes its spacing contract.
3. Consider document semantics separately from visual appearance when changing default elements.
4. Verify that class-name overrides remain compatible with the consuming application’s utility CSS setup.
5. Update callers and tests when adding a new spacing option, element type, or styling contract.

## Dependency and Ownership Context

OpenFrame OSS Frontend consumes this component from the `@flamingo-stack/openframe-frontend-core` artifact published by the OpenFrame OSS Library. The dependency is pinned through the package preview URL recorded for this application’s ecosystem:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The component source and its public API are owned by the OpenFrame OSS Library repository; this application consumes the library rather than defining a local implementation.
