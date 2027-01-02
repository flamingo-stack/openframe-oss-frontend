# Title Content Block Ui

The Title Content Block Ui module provides a small, reusable React presentation component for displaying a labeled value or content block. It renders a title element above a content element, applies configurable spacing and class names, and allows callers to select the semantic element used for each part of the block.

The implementation is supplied by the OpenFrame Frontend Core library and is consumed by applications in this repository through that library. The module contains one public component and one public props interface.

## Module Scope

| Item | Description |
| --- | --- |
| Public component | `TitleContentBlock` |
| Public contract | `TitleContentBlockProps` |
| Runtime model | Client-side React component |
| Rendering model | Presentational composition with no local state or effects |
| Styling model | Tailwind-style utility classes supplied by defaults or callers |
| Source library | OpenFrame Frontend Core |

Source implementation: [title-content-block.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/title-content-block.tsx)

## Architectural Role

Title Content Block Ui sits at the leaf of the frontend component hierarchy. It does not fetch data, manage application state, perform navigation, or communicate with a backend. A parent component supplies the title and content, while the module standardizes their vertical arrangement and visual defaults.

```mermaid
flowchart TD
    ParentView["Parent View"] -->|"title and content"| TitleContentBlock["TitleContentBlock"]
    TitleContentBlock -->|"titleAs and title classes"| TitleElement["Title Element"]
    TitleContentBlock -->|"contentAs and content classes"| ContentElement["Content Element"]
    TitleContentBlock -->|"spacing and container classes"| Container["Layout Container"]
    Styling["Design System Utility Classes"] -->|"class names"| TitleContentBlock
```

### Responsibilities

Title Content Block Ui is responsible for:

- Rendering the supplied `title` string.
- Rendering arbitrary React `content`, including text, elements, fragments, or other renderable values.
- Selecting the element type for the title and content regions.
- Applying default typography, color, and vertical spacing classes.
- Allowing callers to extend or replace the default class names.

It deliberately does not:

- Transform or validate the title or content.
- Format numbers, dates, or domain values.
- Handle loading, error, or empty states.
- Coordinate interactions or emit callbacks.
- Resolve styling tokens beyond concatenating the supplied class names.

## Component Structure

The component produces one outer `div` containing two configurable child elements. The title is rendered first, followed by the content.

```mermaid
classDiagram
    class TitleContentBlockProps {
        +string title
        +ReactNode content
        +string titleColor
        +string titleClassName
        +string contentClassName
        +string containerClassName
        +TitleElement titleAs
        +ContentElement contentAs
        +Spacing spacing
    }

    class TitleContentBlock {
        +render(props: TitleContentBlockProps) ReactElement
    }

    TitleContentBlock ..> TitleContentBlockProps : accepts
```

The implementation uses a fixed spacing map:

| Spacing value | Container utility | Intended use |
| --- | --- | --- |
| `sm` | `space-y-1` | Compact metadata or dense summaries |
| `md` | `space-y-2` | Default presentation |
| `lg` | `space-y-4` | Prominent or widely separated blocks |

## Public API

### `TitleContentBlockProps`

`TitleContentBlockProps` defines the component's complete public input contract.

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `title` | `string` | Required | Text rendered in the title region |
| `content` | `React.ReactNode` | Required | Value or nested content rendered below the title |
| `titleColor` | `string` | `text-ods-text-secondary` | Color class appended to the title classes |
| `titleClassName` | `string` | `text-h5 tracking-[-0.28px]` | Typography and additional classes for the title |
| `contentClassName` | `string` | `text-h2 tracking-[-0.64px] text-ods-text-primary` | Typography and additional classes for the content |
| `containerClassName` | `string` | Empty string | Additional classes for the outer container |
| `titleAs` | `h1` through `h6` or `div` | `div` | Element used for the title |
| `contentAs` | `h1` through `h6`, `p`, or `div` | `h4` | Element used for the content |
| `spacing` | `sm`, `md`, or `lg` | `md` | Selects the vertical gap between title and content |

`content` is intentionally typed as `React.ReactNode`, so the component can display more than a plain string. Callers can provide formatted text, an icon-plus-label arrangement, a link, or another component without changing Title Content Block Ui.

## Rendering Flow

The component's render path is deterministic. Every prop is resolved through a default value where applicable, the selected spacing token is converted to a utility class, and the resulting class names are applied to the corresponding elements.

```mermaid
flowchart TD
    Input["Receive TitleContentBlockProps"] --> Defaults["Resolve Optional Defaults"]
    Defaults --> SpacingLookup["Look Up spacingMap"]
    SpacingLookup --> TitleClasses["Combine titleClassName and titleColor"]
    TitleClasses --> Outer["Render Outer Container"]
    SpacingLookup --> Outer
    Outer --> Title["Render Selected Title Element"]
    Outer --> Content["Render Selected Content Element"]
    Input --> Title
    Input --> Content
```

### Runtime Sequence

```mermaid
sequenceDiagram
    participant Parent as Parent View
    participant Block as TitleContentBlock
    participant React as React Renderer
    Parent->>Block: Provide title, content, and optional presentation props
    Block->>Block: Resolve defaults and spacing utility
    Block->>Block: Build title class string
    Block->>React: Return container with title and content children
    React-->>Parent: Display the composed block
```

## Styling Behavior

The component uses string composition rather than a class-merging utility:

- The outer class string is the selected spacing utility followed by `containerClassName`.
- The title class string is `titleClassName` followed by `titleColor`.
- The content class string is exactly `contentClassName`.

Because classes are concatenated, callers should provide compatible utility classes. If a caller supplies conflicting utility classes, the final CSS behavior depends on the generated stylesheet and utility precedence. In particular, `titleColor` is appended after `titleClassName`, which allows the configured title color to act as the final color-related class in the generated class string.

The defaults use OpenFrame design-system typography and color classes:

- The title defaults to a smaller heading style with adjusted letter spacing and secondary text color.
- The content defaults to a larger value style with adjusted letter spacing and primary text color.
- The container defaults to medium vertical spacing.

The component does not add responsive behavior, truncation, overflow handling, or layout constraints. Those concerns belong to the parent or to the class names supplied by the caller.

## Semantic Element Selection

The `titleAs` and `contentAs` props separate visual presentation from document semantics. A caller can retain the same visual component while choosing elements appropriate to the surrounding document structure.

Typical choices include:

- Use `titleAs="h2"` when the block labels a section beneath a page heading.
- Use `titleAs="h3"` when the block is nested under an existing subsection.
- Use `contentAs="p"` when the value is prose rather than a heading-like value.
- Use `contentAs="div"` when the content contains multiple nodes or block-level composition.
- Use heading elements only when the content represents a real document heading, not merely because the default is visually prominent.

The defaults are `div` for the title and `h4` for the content. This preserves the component's existing presentation behavior but should be reviewed in contexts where heading hierarchy matters.

## Usage Pattern

The following example demonstrates the public contract without assuming a specific application route or page structure.

```tsx
<TitleContentBlock
  title="Open Tickets"
  content={42}
  titleAs="h3"
  contentAs="p"
  spacing="sm"
  containerClassName="rounded-md"
/>
```

Rich content can be passed directly through `content`:

```tsx
<TitleContentBlock
  title="Status"
  content={
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true">●</span>
      <span>Healthy</span>
    </span>
  }
/>
```

These examples illustrate composition only. The component does not interpret the value, attach behavior to it, or infer accessibility semantics for arbitrary child content.

## Data And Dependency Flow

Title Content Block Ui has no data-source dependency. Its only runtime inputs are the props supplied by its parent. The dependency on React is limited to the `React.ReactNode` type and JSX rendering. Styling depends on classes made available by the consuming application's design-system and utility CSS configuration.

```mermaid
flowchart LR
    ParentData["Parent Data"] --> ParentView["Parent View"]
    ParentView -->|"TitleContentBlockProps"| Component["TitleContentBlock"]
    ReactRuntime["React Runtime"] --> Component
    DesignTokens["OpenFrame Design Tokens"] --> UtilityStyles["Utility CSS"]
    UtilityStyles --> Component
    Component --> RenderedBlock["Rendered Title and Content Block"]
```

The component is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The implementation source belongs to the OpenFrame OSS Library rather than this application's local source tree.

## Interaction And State Model

Title Content Block Ui is stateless and non-interactive.

| Concern | Behavior |
| --- | --- |
| Local state | None |
| Effects | None |
| Events | None |
| Network requests | None |
| Context consumption | None shown by the implementation |
| Memoization | None |
| Conditional rendering | None; both title and content are rendered |

A parent may still place interactive elements inside `content`. Those interactions belong to the supplied child content and are not managed by Title Content Block Ui.

## Process Flow For Consumers

```mermaid
flowchart TD
    Consumer["Consumer Chooses Block"] --> SelectContent["Prepare Title and React Content"]
    SelectContent --> SelectSemantics["Choose titleAs and contentAs"]
    SelectSemantics --> SelectStyle["Choose Spacing and Class Overrides"]
    SelectStyle --> RenderBlock["Render TitleContentBlock"]
    RenderBlock --> ReviewSemantics["Review Heading Order and Labels"]
    ReviewSemantics --> Display["Display Composed Block"]
```

## Accessibility Considerations

The component provides element selection but does not independently guarantee accessible labeling or heading structure. Consumers should:

- Select heading levels that fit the surrounding page hierarchy.
- Use concise, meaningful title text.
- Prefer `contentAs="p"` for prose and avoid creating headings solely for visual sizing.
- Preserve readable contrast when overriding `titleColor` or other text classes.
- Add labels, descriptions, or relationships at the parent level when the content requires additional context.
- Ensure interactive descendants supplied through `content` are keyboard accessible.

The title is rendered as text from the required `title` string. The component does not expose an `id`, `aria-*` props, or a built-in association mechanism between the title and content.

## Maintenance Guidance

When modifying this module:

1. Keep the component presentation-focused; data loading and domain formatting belong outside it.
2. Preserve the spacing map's explicit `sm`, `md`, and `lg` contract unless a versioned API change is intended.
3. Update `TitleContentBlockProps` whenever supported element choices or styling inputs change.
4. Check heading semantics in consumers after changing defaults for `titleAs` or `contentAs`.
5. Verify that any new design-system class names are available to consuming applications.
6. Test both plain text and nested React content because the contract intentionally supports both.

## Summary

Title Content Block Ui is a compact composition primitive from OpenFrame Frontend Core. `TitleContentBlock` renders a title and a flexible React content value in a vertically spaced container. Its value comes from predictable defaults, configurable semantic elements, and class-name overrides, while its intentionally stateless design keeps data, behavior, and domain concerns in the parent component.
