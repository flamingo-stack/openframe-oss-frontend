# Ui Card Horizontal

The Ui Card Horizontal module provides a compact, reusable horizontal card for presenting an icon, a title, and a description in a single row. It is implemented by the OpenFrame frontend core library and is consumed by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

The module contains one documented component, `CardHorizontal`. It is presentational: it does not fetch data, manage state, handle navigation, or emit callbacks. Consumers provide the content and may optionally override the outer class list or remove the default left border.

## Module Scope

| Item | Value |
| --- | --- |
| Display name | Ui Card Horizontal |
| Component | `CardHorizontal` |
| Library | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/components/ui/card.tsx` |
| Source repository | [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/card.tsx) |
| Runtime role | Presentational React component |
| Client boundary | The source file is marked as a client module |

## Purpose And Responsibilities

`CardHorizontal` standardizes a small information tile used in horizontal category or section layouts. Its responsibilities are deliberately narrow:

- Arrange the icon and text in a horizontal flex row.
- Render a fixed minimum height and full available width.
- Apply the OpenFrame Design System card surface and text tokens.
- Display the title and description as left-aligned text.
- Preserve the icon's space when the row becomes narrow.
- Optionally add a left border through the `borderLeft` prop.
- Allow a consumer-provided class list to extend or override the default styling through `className`.

It does not define a card link, button behavior, hover behavior, loading state, truncation policy, or responsive content changes.

## Architecture Overview

The component is defined in the shared OpenFrame frontend core library rather than in the application repository. The application supplies content through props, while the component owns the visual arrangement and tokenized classes.

```mermaid
flowchart LR
    App["Web Application"] --> Package["OpenFrame Frontend Core"]
    Package --> Card["CardHorizontal"]
    Card --> Surface["ODS Card Surface"]
    Card --> Text["Title And Description"]
    Card --> Icon["Icon Slot"]
```

### Dependency Boundaries

`CardHorizontal` has one direct implementation dependency visible in the supplied source: the shared `cn` utility imported from the library's utility layer. The utility combines the component's default class names with the optional `className` value. No API client, store, router, context provider, or external service is used by this component.

```mermaid
flowchart TD
    Props["CardHorizontal Props"] --> Merge["cn Class Merge"]
    Defaults["Default Layout Classes"] --> Merge
    Border["Conditional Border Class"] --> Merge
    Merge --> Root["Rendered Root Surface"]
    Props --> Content["Icon Title Description"]
    Content --> Root
```

## Component API

### CardHorizontal

`CardHorizontal` accepts the following props:

| Prop | Type | Default | Required | Description |
| --- | --- | --- | --- | --- |
| `icon` | `ReactNode` | None | Yes | Content rendered in the leading icon slot. |
| `title` | `string` | None | Yes | Primary text rendered above the description. |
| `description` | `string` | None | Yes | Secondary text rendered below the title. |
| `className` | `string` | `''` | No | Additional classes passed to the root element through `cn`. |
| `borderLeft` | `boolean` | `true` | No | Adds the left border class when true. |

The component's props are declared as a local `CardHorizontalProps` interface. The supplied source does not expose that interface as a public export, so consumers should treat the component signature as the supported API.

## Rendered Structure

The component renders one root `div` containing two children:

1. An icon wrapper with fixed `h-5 w-5` dimensions and `flex-shrink-0`.
2. A text column with `min-w-0`, containing the title and description spans.

```mermaid
flowchart TD
    Root["Root Div"] --> IconWrap["Icon Wrapper"]
    Root --> TextColumn["Text Column"]
    IconWrap --> IconValue["icon ReactNode"]
    TextColumn --> Title["title String"]
    TextColumn --> Description["description String"]
```

The root element uses the following default layout and presentation classes:

- `flex min-h-[80px] w-full flex-row items-center`
- `gap-3 p-4` at the base content size
- `content-md:gap-4 content-md:p-6` at the medium content breakpoint
- `bg-ods-card` for the card surface
- `border-l border-ods-border` when `borderLeft` is enabled

The title uses `text-left text-ods-text-primary text-h6` and a small bottom margin. The description uses `text-left text-ods-text-secondary text-h6`.

## Rendering Flow

Rendering is synchronous and deterministic. There is no asynchronous work or state transition inside the component.

```mermaid
sequenceDiagram
    participant Consumer
    participant CardHorizontal
    participant ClassUtility
    participant Browser
    Consumer->>CardHorizontal: Provide icon title description
    CardHorizontal->>ClassUtility: Merge defaults border option and className
    ClassUtility-->>CardHorizontal: Resolved class string
    CardHorizontal-->>Browser: Render root row and content
```

The effective render process is:

1. Destructure the props and apply `className = ''` and `borderLeft = true` defaults.
2. Build the root class list with `cn`.
3. Add `border-l border-ods-border` only when `borderLeft` is true.
4. Render the icon inside a non-growing wrapper.
5. Render the title and description in a minimum-width text column.

## Layout And Responsive Behavior

The card always occupies the available width because the root uses `w-full`. Its minimum height is `80px`, and its content is vertically centered.

At the base content size, the component uses a smaller gap and padding. At the `content-md` breakpoint, it increases both values:

| Content Size | Gap | Padding |
| --- | --- | --- |
| Base | `gap-3` | `p-4` |
| `content-md` and wider | `gap-4` | `p-6` |

The text column uses `min-w-0`, allowing its contents to participate in flexbox shrinking. The supplied implementation does not add explicit line clamping, ellipsis, or overflow handling; any such behavior must be supplied by a consumer through content or additional classes.

## Border Behavior

The left border is enabled by default. This creates a visual separation when several horizontal cards are placed adjacent to one another or when the card is used as a section item.

Set `borderLeft` to `false` when the surrounding layout already supplies the separator or when a standalone surface should not have a left edge. The component does not change any other border or surface classes when this option is disabled.

## Usage Example

The following example shows the supported prop shape. The icon can be any renderable React node; the component does not require a particular icon library.

```tsx
import { CardHorizontal } from '@flamingo-stack/openframe-frontend-core';

export function CategoryTile() {
  return (
    <CardHorizontal
      icon={<span aria-hidden="true">●</span>}
      title="Device Health"
      description="Review device status and recent activity"
    />
  );
}
```

A consumer can remove the default left border and provide additional layout classes:

```tsx
<CardHorizontal
  icon={<span aria-hidden="true">●</span>}
  title="Knowledge Base"
  description="Browse support articles"
  borderLeft={false}
  className="rounded-md"
/>
```

The examples illustrate the API only. The component itself does not attach click behavior to the card or to the icon.

## Accessibility Considerations

The component provides a visual wrapper but does not define an interactive or semantic role. Consumers are responsible for accessibility decisions that depend on the use case:

- If the card is informational, provide meaningful visible `title` and `description` values.
- If the icon is decorative, mark it as hidden from assistive technology or use an icon implementation with an appropriate decorative configuration.
- If the card must be actionable, wrap or compose it with an accessible link or button pattern rather than relying on the `div` itself.
- If the icon conveys information not present in the text, provide an accessible label through the icon node or accompanying content.

Because the title and description are rendered as `span` elements, the component does not create heading semantics or a landmark by itself.

## Theming And Styling

The component uses OpenFrame Design System token classes rather than hard-coded surface colors:

- `bg-ods-card` controls the card surface.
- `text-ods-text-primary` controls the title color.
- `text-ods-text-secondary` controls the description color.
- `border-ods-border` controls the optional left border color.

The `className` prop is merged after the component's default classes. Consumers can therefore add layout classes or override styles according to the application's Tailwind and token configuration. Any override should preserve readable contrast and the component's compact horizontal layout.

## Data Flow And State Model

The module has no internal state, effects, event handlers, or data transformations. Values flow directly from props to rendered nodes.

```mermaid
flowchart LR
    Input["Consumer Data"] --> Props["icon title description"]
    Options["className borderLeft"] --> Props
    Props --> Layout["Horizontal Layout"]
    Layout --> Output["Rendered Card"]
```

This makes the component suitable for lists and section grids where the parent owns the collection, ordering, data loading, and interaction policy.

## Testing And Maintenance Guidance

When changing `CardHorizontal`, verify the following behavior:

- The icon remains in a fixed-size, non-shrinking slot.
- The title appears before the description in the text column.
- The default left border is present.
- `borderLeft={false}` removes only the optional left-border classes.
- Custom `className` values are accepted and merged.
- The base and `content-md` spacing classes remain intentional.
- Long content does not unexpectedly break the surrounding flex layout.
- Any interactive composition adds an accessible link or button semantics outside this presentational component.

The canonical implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/card.tsx).