# Typography Ui

The Typography Ui module provides the shared text primitives for OpenFrame frontend interfaces. It centralizes Open Design System (ODS) type steps and text tones so paragraphs and inline text use the same visual vocabulary across cards, modals, drawers, pages, labels, counts, and dates.

The module exposes two React components, `P` and `Span`, plus shared class maps and the `typographyClass` helper. It also provides loading-state rendering through the unified skeleton components used by the frontend core library.

## Module Source

The implementation is maintained in the OpenFrame frontend core library and consumed by this application through the `@flamingo-stack/openframe-frontend-core` package.

[View the Typography Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/typography.tsx)

## Purpose And Design Principles

Typography Ui addresses three related concerns:

- **Consistent visual language:** ODS type steps and tones are selected by semantic props instead of repeated raw utility-class combinations.
- **Semantic markup:** `P` defaults to a paragraph and can render supported heading elements, while `Span` remains an inline element for text runs inside a line.
- **Loading parity:** Both components can replace their content with a type-aware skeleton while preserving valid HTML structure.

The module is deliberately small. It does not manage application state, fetch data, or format text. Consumers provide the content and select the semantic size, tone, and loading behavior.

## Architecture Overview

```mermaid
flowchart TD
    Consumer["Frontend Consumer"] --> PComponent["P Paragraph Primitive"]
    Consumer --> SpanComponent["Span Inline Primitive"]
    PComponent --> TypographyClass["typographyClass"]
    SpanComponent --> TypographyClass
    TypographyClass --> SizeMap["TYPOGRAPHY_SIZE_CLASS"]
    TypographyClass --> ToneMap["TYPOGRAPHY_TONE_CLASS"]
    PComponent --> LoadingBranch["Loading Branch"]
    SpanComponent --> LoadingBranch
    LoadingBranch --> Skeletons["Unified Skeleton Components"]
    TypographyClass --> CnUtility["Class Name Utility"]
```

At runtime, both public components follow the same styling path:

1. Apply defaults for tone and size.
2. Convert the semantic props to ODS classes with `typographyClass`.
3. Merge generated classes with the consumer's `className`.
4. Render either the supplied children or a span-based loading skeleton.

## Public API

### `P`

`P` renders a paragraph-like text element. Its default element is `p`, but the `as` prop can select `h1`, `h2`, or `h3` when the text has heading semantics.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `as` | `p \| h1 \| h2 \| h3` | `p` | Selects the semantic element rendered by the component. |
| `children` | `ReactNode` | — | Text or React content to render. |
| `tone` | `TypographyTone` | `primary` | Selects the ODS text color role. |
| `size` | `TypographySize` | `h6` | Selects the ODS type step. |
| `loading` | `boolean` | `false` | Replaces children with a loading skeleton when true. |
| `lines` | `number \| TextLinesByBreakpoint` | — | Controls skeleton length or responsive line counts. |
| `className` | `string` | — | Adds consumer-specific classes after the generated typography classes. |
| Other HTML attributes | `HTMLAttributes<HTMLElement>` | — | Passed to the selected element. |

The component's default `h6` size is intended for copy in cards, modals, and drawers. Body text can explicitly use `h4`, and record-specific titles can use the appropriate heading element through `as`.

### `Span`

`Span` renders an inline text run. It is intended for labels, counts, dates, and other content that belongs inside an existing line or paragraph.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | — | Text or React content to render. |
| `tone` | `TypographyTone` | `primary` | Selects the ODS text color role. |
| `size` | `TypographySize` | `h6` | Selects the ODS type step. |
| `loading` | `boolean` | `false` | Replaces children with a loading skeleton when true. |
| `lines` | `number \| TextLinesByBreakpoint` | — | Controls skeleton length or responsive line counts. |
| `className` | `string` | — | Adds consumer-specific classes after the generated typography classes. |
| Other HTML attributes | `HTMLAttributes<HTMLElement>` | — | Passed to the span element. |

`Span` does not provide an `as` prop. This keeps its inline semantics predictable and prevents a text run from unexpectedly becoming a block or heading.

### `typographyClass`

```typescript
function typographyClass(
  size: TypographySize = 'h6',
  tone: TypographyTone = 'primary',
): string
```

The helper returns the combined ODS size and tone classes for use on elements that must remain another tag, such as a definition term, definition value, or link. It is the styling counterpart to `P` and `Span` when a consumer needs custom markup.

### `TypographyProps` And `ParagraphProps`

`TypographyProps` extends standard HTML attributes for an element and adds the shared typography options. Its `children` property accepts `ReactNode` and is optional.

`ParagraphProps` extends `TypographyProps` and adds the constrained `as` prop used by `P`. The type intentionally omits the inherited `children` declaration before reintroducing it, keeping the public props compatible with React content.

## Typography Vocabulary

### Text Tones

`TYPOGRAPHY_TONE_CLASS` maps semantic tone names to ODS color classes.

| Tone | ODS class | Intended use |
| --- | --- | --- |
| `primary` | `text-ods-text-primary` | Main readable content. |
| `secondary` | `text-ods-text-secondary` | Supporting information. |
| `tertiary` | `text-ods-text-tertiary` | Lower-emphasis supporting content. |
| `muted` | `text-ods-text-muted` | De-emphasized or quiet text. |
| `accent` | `text-ods-accent` | Product or interaction emphasis. |
| `error` | `text-ods-error` | Error and failure messaging. |
| `warning` | `text-ods-warning` | Cautionary messaging. |
| `success` | `text-ods-success` | Successful or positive status. |
| `inherit` | Empty class | Inherits the surrounding element's color. |

The `inherit` option is useful when a text run is placed inside a line that already establishes its color. It intentionally contributes no class rather than overriding the parent style.

### Type Steps

`TYPOGRAPHY_SIZE_CLASS` maps semantic size names to ODS type classes.

| Size | ODS class | Intended use |
| --- | --- | --- |
| `h1` | `text-h1` | Largest display or page-level type step. |
| `h2` | `text-h2` | Prominent section-level type step. |
| `h3` | `text-h3` | Smaller section or record-heading type step. |
| `h4` | `text-h4` | Body text and larger copy. |
| `h5` | `text-h5` | Intermediate supporting type. |
| `h6` | `text-h6` | Default copy in cards, modals, and drawers. |
| `code` | `text-code` | Code-oriented text. |
| `badge` | `text-badge` | Badge or stamp text. |
| `inherit` | Empty class | Inherits the surrounding element's type step. |

The `badge` size receives a special loading treatment: its skeleton uses the `h6` skeleton type instead of a badge skeleton type.

## Rendering And Loading Behavior

```mermaid
flowchart TD
    Start["Receive Typography Props"] --> Resolve["Resolve Default Size And Tone"]
    Resolve --> Classes["Build ODS Classes"]
    Classes --> IsLoading{{"Loading Enabled?"}}
    IsLoading -->|"No"| Content["Render Children"]
    IsLoading -->|"Yes"| LineShape{{"Responsive Line Map?"}}
    LineShape -->|"Yes"| ResponsiveSkeleton["TextLinesByBreakpointSkeleton"]
    LineShape -->|"No"| CountShape{{"Explicit Line Count?"}}
    CountShape -->|"Yes"| CountedSkeleton["TextLineSkeleton With Full Width"]
    CountShape -->|"No"| DefaultSkeleton["TextLineSkeleton With Default Width"]
    ResponsiveSkeleton --> InlineSkeleton["Render Skeleton As Span"]
    CountedSkeleton --> InlineSkeleton
    DefaultSkeleton --> InlineSkeleton
    InlineSkeleton --> Output["Render Styled Element"]
    Content --> Output
```

The loading path is designed to preserve the surrounding markup contract:

- A responsive `lines` object uses `TextLinesByBreakpointSkeleton`.
- A numeric `lines` value uses `TextLineSkeleton` with `w-full`.
- When `lines` is omitted, the component uses a default skeleton width: `w-2/3` for normal sizes and `w-24` for `inherit`.
- Skeletons are rendered with `as="span"`, avoiding a block element inside a paragraph and preventing invalid HTML or hydration warnings.
- `badge` skeletons use the `h6` type so the loading shape remains compatible with the badge's text metrics.

The loading branch still applies the requested size and tone classes to the outer `P` or `Span`, so the component's layout and color context remain stable while content is unavailable.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as "View Component"
    participant Primitive as "P or Span"
    participant Mapper as "typographyClass"
    participant Skeleton as "Unified Skeleton"
    View->>Primitive: "Provide children, size, tone, and loading"
    Primitive->>Mapper: "Map semantic props to ODS classes"
    Mapper-->>Primitive: "Return merged size and tone classes"
    alt "Content is available"
        Primitive-->>View: "Render children in semantic element"
    else "Content is loading"
        Primitive->>Skeleton: "Create span-based loading shape"
        Skeleton-->>Primitive: "Return skeleton markup"
        Primitive-->>View: "Render styled element with skeleton"
    end
```

## Usage Patterns

### Standard Paragraph

```tsx
import { P } from '@flamingo-stack/openframe-frontend-core';

<P>Updates are synchronized with the connected service.</P>
```

### Semantic Heading

```tsx
import { P } from '@flamingo-stack/openframe-frontend-core';

<P as="h2" size="h3">Device details</P>
```

The `as` value should reflect the document structure, while `size` controls the visual type step. These concerns remain separate so a heading can use a smaller or larger ODS size when the surrounding layout requires it.

### Inline Text Run

```tsx
import { Span } from '@flamingo-stack/openframe-frontend-core';

<P>
  Last synced <Span tone="secondary" size="h6">5 minutes ago</Span>
</P>
```

`Span` is appropriate when the text belongs inside another line and should not introduce a new block-level element.

### Loading Content

```tsx
import { P } from '@flamingo-stack/openframe-frontend-core';

<P loading lines={2} tone="secondary" />
```

For responsive content, provide a `TextLinesByBreakpoint` value so the skeleton can reflect the expected line count at each width.

### Styling A Non-Paragraph Element

```tsx
import { typographyClass } from '@flamingo-stack/openframe-frontend-core';

<dd className={typographyClass('h6', 'secondary')}>Managed device</dd>
```

Use `typographyClass` when a semantic element must remain a `dd`, link, table cell, or another tag not supported by `P` or `Span`.

## Dependency Boundaries

```mermaid
flowchart LR
    App["OpenFrame Application"] --> FrontendCore["OpenFrame Frontend Core"]
    FrontendCore --> Typography["Typography Ui"]
    Typography --> Cn["Class Name Composition Utility"]
    Typography --> UnifiedSkeleton["Unified Skeleton Components"]
    Typography --> OdsStyles["ODS Typography And Color Classes"]
```

The module depends on three internal capabilities of the frontend core library:

- The class-name composition utility merges generated classes with optional consumer classes.
- Unified skeleton components provide responsive and fixed-line loading shapes.
- ODS styles define the actual visual meaning of the `text-h*`, `text-code`, `text-badge`, and `text-ods-*` classes.

Typography Ui does not own those style definitions or skeleton internals. Changes to their contracts can affect this module's rendering and should be reviewed together with the source implementation.

## Accessibility And Markup Guidance

- Use `P` for paragraph content and `Span` for inline content.
- Use `P` with `as="h1"`, `as="h2"`, or `as="h3"` only when the content is genuinely a heading in the document outline.
- Prefer semantic size and tone props over manually composing ODS classes. This keeps visual decisions discoverable and consistent.
- Do not place block-level markup inside a paragraph. The loading implementation specifically renders skeletons as spans to preserve valid structure.
- Use `tone="inherit"` only when the parent already establishes the intended color.
- Keep status meaning in the content and semantics, not only in color. The `error`, `warning`, and `success` tones provide visual support but should not be the sole accessibility signal.

## Maintenance Notes

When changing this module, preserve the following invariants:

1. `P` and `Span` should continue to share the same size and tone maps.
2. Default rendering should remain `h6` and `primary` unless the design system changes those defaults intentionally.
3. Skeletons should remain span-based when rendered inside paragraph content.
4. `typographyClass` should remain usable independently of the React components.
5. New tone or size values should be added to the corresponding map and type together so the prop types and runtime mapping cannot diverge.
6. Changes to ODS class names should be coordinated with the frontend core style definitions.

## Summary

Typography Ui is the presentation boundary for reusable OpenFrame text. `P` provides semantic paragraph and heading rendering, `Span` provides inline text runs, and `typographyClass` supports equivalent styling on custom semantic elements. Shared tone and size maps enforce the ODS vocabulary, while the loading branch preserves valid markup and predictable layout during asynchronous rendering.
