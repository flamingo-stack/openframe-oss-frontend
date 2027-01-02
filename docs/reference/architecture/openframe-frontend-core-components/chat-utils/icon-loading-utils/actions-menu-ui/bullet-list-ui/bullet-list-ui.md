# Bullet List Ui

The Bullet List Ui module provides a small, reusable React presentation component for rendering vertically spaced text items with configurable bullet visuals, typography, spacing, and CSS classes. It is supplied by the OpenFrame Frontend Core library and consumed by applications in the OpenFrame frontend ecosystem.

The module is intentionally presentational: callers provide the complete item collection and styling options, while the component normalizes supported item shapes and renders each item in order.

## Module Overview

Bullet List Ui exposes one rendering component and two TypeScript interfaces:

- `BulletList` renders the list container and its items.
- `BulletListItem` describes an item with display text and an optional stable identifier.
- `BulletListProps` describes the component configuration.

The implementation is a client component. It uses the generated `ShapeCircleDashClassicIcon` as its default bullet icon, but callers can provide any compatible React component.

## Package And Source

Bullet List Ui is implemented in the OpenFrame Frontend Core library:

[View the Bullet List Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/bullet-list.tsx)

The consuming frontend depends on the pinned `@flamingo-stack/openframe-frontend-core` package identified in the repository ecosystem metadata. The component itself does not make network requests, manage application state, or depend on backend services.

## Architecture Overview

Bullet List Ui has a narrow rendering boundary. Application code supplies data and optional presentation overrides. The component converts string items into the structured item shape, selects defaults, and produces one container with one row per item.

```mermaid
flowchart LR
    App["Application View"] --> Props["BulletListProps"]
    Props --> Normalize["Item Normalization"]
    Normalize --> Render["BulletList Rendering"]
    Render --> Container["Spaced Container"]
    Render --> Rows["Item Rows"]
    Rows --> Icon["Bullet Icon"]
    Rows --> Text["Text Paragraph"]
    Icon --> DefaultIcon["Shape Circle Dash Classic Icon"]
```

### Component Boundaries

| Boundary | Responsibility |
| --- | --- |
| Application view | Chooses the item data and presentation overrides. |
| `BulletList` | Applies defaults, normalizes item values, and maps items to rows. |
| `BulletListItem` | Provides optional identity and the text displayed by a row. |
| Bullet icon component | Receives size and color values and renders the visual marker. |
| CSS class values | Control spacing, row layout, text styling, and caller-provided container styling. |

## Public API

### `BulletList`

`BulletList` accepts a `BulletListProps` object and returns a React element containing the configured list. It renders items in the same order as the input array.

```typescript
function BulletList(props: BulletListProps): React.ReactElement
```

### `BulletListItem`

`BulletListItem` is the structured item form:

```typescript
interface BulletListItem {
  text: string;
  id?: string;
}
```

- `text` is required and is rendered as the row paragraph content.
- `id` is optional and is used as the React row key when present.

### `BulletListProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `string[] \| BulletListItem[]` | Required | Items to render. Each string is converted to an item with that string as `text`. |
| `bulletColor` | `string` | `var(--color-text-primary)` | Color passed to the bullet icon. |
| `bulletIcon` | `React.ComponentType<{ size?: number; color?: string; className?: string }>` | `ShapeCircleDashClassicIcon` | Component used to render each bullet. |
| `bulletSize` | `number` | `16` | Size passed to the bullet icon. |
| `textClassName` | `string` | `text-h4 text-ods-text-primary` | CSS classes applied to each item paragraph. |
| `itemClassName` | `string` | `flex items-start gap-3` | CSS classes applied to each item row. |
| `containerClassName` | `string` | Empty string | Additional CSS classes applied to the outer container. |
| `spacing` | `'sm' \| 'md' \| 'lg'` | `'md'` | Vertical spacing between rows. |

## Rendering Behavior

### Input Normalization

The component accepts either plain strings or structured objects. During rendering, it maps each value as follows:

- A string becomes `{ text: string, id: undefined }`.
- A `BulletListItem` object is used as supplied.

This allows simple lists to use the short string form while callers that need stable keys can use structured items.

### Container Spacing

The `spacing` prop maps to utility classes:

| Value | Applied class | Effect |
| --- | --- | --- |
| `sm` | `space-y-2` | Compact vertical spacing. |
| `md` | `space-y-3` | Default vertical spacing. |
| `lg` | `space-y-4` | Expanded vertical spacing. |

The selected spacing class is concatenated with `containerClassName` on the outer `div`. An empty item collection still produces the outer container, but no item rows.

### Item Layout

Each item is rendered as a row with the following structure:

1. An item wrapper using `itemClassName`.
2. A bullet wrapper with `mt-1 flex-shrink-0`.
3. The selected bullet icon, receiving `bulletSize` and `bulletColor`.
4. A paragraph containing the item text and using `textClassName`.

The default row classes align the bullet and text at the start of the row and add a gap between them.

## Data And Render Flow

```mermaid
flowchart TD
    Input["Items Array"] --> IsString{{"String Item?"}}
    IsString -->|"Yes"| StringItem["Create Item With Text"]
    IsString -->|"No"| ObjectItem["Use Bullet List Item"]
    StringItem --> Key["Choose Item Key"]
    ObjectItem --> Key
    Key --> Row["Render Item Row"]
    Row --> Marker["Render Bullet Icon"]
    Row --> Paragraph["Render Item Text"]
```

### Key Selection

React row keys use `item.id || index`:

- A truthy `id` is preferred.
- When `id` is absent or an empty string, the zero-based array index is used.

For lists whose order or membership changes, callers should provide stable, non-empty identifiers where possible. The component does not generate identifiers or validate duplicates.

## Bullet Icon Contract

The `bulletIcon` prop accepts a React component with this input shape:

```typescript
type BulletIcon = React.ComponentType<{
  size?: number;
  color?: string;
  className?: string;
}>;
```

`BulletList` supplies only `size` and `color`. The `className` capability is part of the accepted component type, but the component does not pass a class name to the icon. A custom icon should therefore render correctly when it receives these values and should tolerate the optional props defined by the contract.

The default icon is `ShapeCircleDashClassicIcon`, imported from the generated icon set in the same library. Replacing it changes the visual marker without changing item layout or text behavior.

## Usage Examples

### String Items

Use the string form for a list where text is the only item data required:

```tsx
import { BulletList } from '@flamingo-stack/openframe-frontend-core';

export function Benefits() {
  return (
    <BulletList
      items={[
        'Centralize technician workflows',
        'Keep client context available during support',
        'Reduce repetitive operational steps',
      ]}
    />
  );
}
```

### Structured Items

Use structured items when stable keys are available:

```tsx
import { BulletList } from '@flamingo-stack/openframe-frontend-core';

const items = [
  { id: 'workflow', text: 'Centralize technician workflows' },
  { id: 'context', text: 'Keep client context available during support' },
];

export function StableBenefits() {
  return <BulletList items={items} spacing="lg" />;
}
```

### Custom Presentation

Override the marker, size, color, and CSS classes when the surrounding design requires a different presentation:

```tsx
import { BulletList } from '@flamingo-stack/openframe-frontend-core';
import { CheckIcon } from './CheckIcon';

export function CheckedList() {
  return (
    <BulletList
      items={['Configured', 'Connected', 'Ready']}
      bulletIcon={CheckIcon}
      bulletColor="var(--color-success)"
      bulletSize={18}
      textClassName="text-body text-ods-text-primary"
      itemClassName="flex items-start gap-2"
      containerClassName="rounded-lg"
      spacing="sm"
    />
  );
}
```

## Interaction And State

Bullet List Ui has no event handlers, internal state, effects, asynchronous operations, or persistence. It is recalculated from its props whenever its parent renders it. Changes to `items` change the rendered rows; changes to styling props change the corresponding classes or icon inputs.

The component does not add links, buttons, selection behavior, loading states, or empty-state copy. Those behaviors belong to the containing view if required.

## Accessibility Considerations

The implementation renders a generic outer `div`, row `div` elements, an icon, and paragraph elements. It does not add an ordered-list or unordered-list semantic element, ARIA attributes, labels, or interactive keyboard behavior. If semantic list structure or additional accessibility metadata is required, the containing application should provide that context or use a suitable wrapper and verify the resulting document structure.

Custom bullet icons should remain decorative or otherwise communicate their purpose appropriately for the surrounding context. Bullet List Ui does not automatically mark icons as decorative because the icon component controls its own rendered output.

## Styling And Theming

The defaults use OpenFrame design-system class and token names:

- `var(--color-text-primary)` for the default icon color.
- `text-h4 text-ods-text-primary` for default item text.
- Tailwind-style utility classes for row alignment and vertical spacing.

Callers can replace or extend these values through the class-name props. The component does not merge classes through a dedicated class-name utility, resolve responsive variants, or enforce a theme beyond its defaults.

## Operational Constraints

- `items` must be an array; the component does not provide a fallback for missing data.
- Item text is rendered as text content, not interpreted as Markdown or HTML.
- Empty strings are accepted and produce a row with an empty paragraph.
- Duplicate or empty identifiers are not checked.
- The bullet icon must be compatible with the component type accepted by `bulletIcon`.
- Layout and visual correctness depend on the CSS classes and design tokens being available in the consuming application.

## Testing Guidance

Tests for Bullet List Ui should focus on observable rendering behavior:

- Plain strings render one row per input item.
- Structured items render their `text` values in input order.
- The configured spacing class is applied for `sm`, `md`, and `lg`.
- Custom class names reach the container, rows, and paragraphs.
- The custom icon receives the configured size and color.
- Structured item identifiers are used as row keys when present.
- An empty array renders no rows without throwing.

Because the module has no state or side effects, it does not require integration with network mocks, stores, timers, or browser event simulation for its core behavior.

## Relationship To The Frontend

Bullet List Ui is one of the reusable UI modules assembled by `@flamingo-stack/openframe-frontend-core`. The frontend application supplies the content and context, while this module standardizes a repeated bullet-list presentation. It is independent of the repository's NATS, chat, hooks, and domain-specific modules at runtime; those systems may render a view that uses Bullet List Ui, but the component itself only consumes props and the shared icon implementation.

## Summary

Bullet List Ui is a lightweight, configurable text-list renderer. Its main design choices are a dual string-or-object input API, a replaceable icon component, explicit spacing presets, and caller-controlled CSS classes. It should be used when a view needs consistent bullet rows without list-specific state or interaction logic.
