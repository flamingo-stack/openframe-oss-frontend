# Card Ui

The Card Ui module provides reusable React card primitives for the OpenFrame frontend. It defines a bordered surface with three visual variants, optional accent treatment, composable header and content sections, and a specialized horizontal card for category-oriented layouts.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications built from this repository. The source of truth is [`card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/card.tsx) in the OpenFrame OSS Library.

## Module Scope

Card Ui contains the following exported components and types:

- `Card`: the primary surface primitive.
- `CardHeader`: a padded, vertically arranged header region.
- `CardTitle`: a heading-styled title region.
- `CardDescription`: muted supporting text.
- `CardContent`: the main body region.
- `CardFooter`: an aligned action or metadata region.
- `CardHorizontal`: a compact icon, title, and description row.
- `CardProps`: the public prop contract for `Card`.
- `CardVariant`: the union of supported card variants: `default`, `panel`, and `fact`.

The module does not fetch data, manage application state, or perform navigation. It is a presentation layer that receives content through React children or explicit `CardHorizontal` properties.

## Architecture Overview

The module is intentionally small. `Card` owns the surface-level behavior and visual variant selection, while the section components provide a consistent composition pattern. All class-name composition is delegated to the shared `cn` utility from the same frontend-core artifact.

```mermaid
flowchart TD
    Consumer["Feature or Page Consumer"] --> Card["Card"]
    Consumer --> CardHorizontal["CardHorizontal"]
    Card --> Variant["Variant Class Map"]
    Card --> ClassNames["cn Utility"]
    Card --> Sections["CardHeader, CardTitle, CardDescription, CardContent, CardFooter"]
    Variant --> Surface["Bordered Card Surface"]
    ClassNames --> Surface
    CardHorizontal --> HorizontalSurface["Horizontal Category Surface"]
```

### Component Relationships

`Card` is the root surface. The section components are independent `div` wrappers and can be composed inside a `Card` in any order that suits the content. They do not require a React context or a particular parent component.

```mermaid
flowchart LR
    Root["Card"] --> Header["CardHeader"]
    Header --> Title["CardTitle"]
    Header --> Description["CardDescription"]
    Root --> Content["CardContent"]
    Root --> Footer["CardFooter"]
    Root --> Custom["Custom Children"]
```

## Card Surface

### `Card`

`Card` is implemented with `forwardRef` and renders a `div` by default. The `as` prop can replace the rendered element with another `ElementType`, which allows the card to represent a list item or an aside when the surrounding semantics require it.

It accepts all standard `HTMLAttributes<HTMLDivElement>` in addition to the module-specific properties:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `CardVariant` | `default` | Selects the card surface style. |
| `accent` | `boolean` | `false` | Changes the border to the accent token. |
| `as` | `ElementType` | `div` | Selects the element used for the root surface. |
| `className` | `string` | — | Adds or overrides utility classes through `cn`. |
| `children` | `ReactNode` | — | Supplies the card contents. |
| `ref` | `Ref<HTMLDivElement>` | — | References the rendered root element. |

The implementation always adds a border and chooses its color explicitly:

- `accent={false}` uses `border-ods-border`.
- `accent={true}` uses `border-ods-accent`.

This explicit border color is important for ODS surfaces because an unqualified CSS border can resolve to `currentColor`, producing an unintended light outline when the card text is light.

### Visual Variants

| Variant | Surface treatment | Intended use |
| --- | --- | --- |
| `default` | Large radius, `bg-card`, card foreground text, and a small shadow | A raised card that is visually prominent as a standalone surface. |
| `panel` | Small radius, `bg-ods-card`, and primary ODS text without a shadow | A flat page-section frame such as a call-to-action band, booking fold, or quote tile. |
| `fact` | Overflow clipping, large radius, `bg-ods-card`, and primary ODS text | A non-interactive fact, source, step, or other compact statement. |

The source documentation distinguishes record-opening cards from these static surfaces: a card that opens a record belongs to a separate `ContentCardFrame` concern and is not implemented here.

## Composition Primitives

The section components share a consistent implementation pattern: they forward a `HTMLDivElement` ref, merge an optional `className` with defaults through `cn`, and spread the remaining HTML attributes onto the rendered `div`.

### `CardHeader`

`CardHeader` creates a vertical flex layout with compact spacing and full padding:

- `flex flex-col`
- `space-y-1.5`
- `p-6`

Use it for a title, description, or other introductory content near the top of a `Card`.

### `CardTitle`

`CardTitle` applies the `text-h2` typography utility. It is implemented as a `div`, so consumers should choose an appropriate semantic heading strategy when document structure requires an actual heading element.

### `CardDescription`

`CardDescription` applies muted supporting text styling through `text-muted-foreground text-h6`. It is suitable for explanatory copy below a title or beside other card metadata.

### `CardContent`

`CardContent` provides horizontal and vertical padding with the top padding removed:

- `p-6`
- `pt-0`

This allows the header to establish the top spacing while the content follows it without an additional gap at the card boundary.

### `CardFooter`

`CardFooter` creates an aligned row with `flex items-center p-6 pt-0`. It is intended for actions, status information, or metadata that belongs at the bottom of the card.

## Horizontal Card

### `CardHorizontal`

`CardHorizontal` is a separate, fixed-purpose component for homepage category sections. It does not use the `Card` root or the card variant map. Instead, it renders a full-width horizontal row with an icon followed by title and description text.

Its props are:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `icon` | `ReactNode` | required | Icon or visual mark rendered in a fixed-size slot. |
| `title` | `string` | required | Primary label. |
| `description` | `string` | required | Supporting label. |
| `className` | `string` | `''` | Additional classes for the root row. |
| `borderLeft` | `boolean` | `true` | Adds the left ODS border when enabled. |

The root layout includes the following behavior:

- `flex`, `min-h-[80px]`, and `w-full` establish a full-width minimum-height row.
- `flex-row items-center` aligns the icon and text horizontally.
- `gap-3` and responsive `content-md:gap-4` control spacing.
- `p-4` and responsive `content-md:p-6` control padding.
- `bg-ods-card` supplies the card surface.
- `borderLeft={true}` adds `border-l border-ods-border`.
- The icon wrapper uses `h-5 w-5 flex-shrink-0`.
- The text wrapper uses `flex min-w-0 flex-col`, allowing long text to shrink within the row.
- The title uses primary text styling and the description uses secondary text styling, both with `text-h6`.

### Horizontal Card Rendering Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Horizontal as CardHorizontal
    participant Merge as cn Utility
    participant DOM as Horizontal Row
    Consumer->>Horizontal: Provide icon, title, description, and options
    Horizontal->>Merge: Combine base, responsive, border, and custom classes
    Merge-->>Horizontal: Return final class string
    Horizontal->>DOM: Render row with icon and text regions
```

## Styling and Class Resolution

The module uses utility-class composition rather than inline style objects. The `cn` utility combines defaults and consumer-provided classes in a single class string.

For `Card`, the class order is conceptually:

1. Base border declaration.
2. Accent or standard ODS border token.
3. Variant-specific surface classes.
4. Consumer-provided `className`.

Because `className` is applied last, consumers can extend or override the default presentation where the utility-class merger supports that behavior. The same pattern is used by the section components and `CardHorizontal`.

```mermaid
flowchart TD
    Props["Card Props"] --> Border["Border Class"]
    Props --> Accent["Accent Selection"]
    Props --> Variant["Variant Selection"]
    Props --> Custom["Custom className"]
    Border --> Merge["cn Utility"]
    Accent --> Merge
    Variant --> Merge
    Custom --> Merge
    Merge --> Render["Rendered Element"]
```

## Data and Interaction Flow

Card Ui is data-agnostic. Its data flow is one-way from a consumer into props and children. The module does not transform domain objects, subscribe to services, or emit custom events.

```mermaid
flowchart LR
    DataOwner["Feature Data or Static Copy"] --> Consumer["Parent Component"]
    Consumer --> CardProps["Card Props and Children"]
    CardProps --> Presentation["Card Ui Presentation"]
    Presentation --> Browser["Rendered DOM"]
    Browser --> NativeEvents["Native DOM Events"]
    NativeEvents --> Consumer
```

Native attributes supplied by the consumer are spread onto the relevant rendered element. Consequently, event handlers, accessibility attributes, identifiers, and test hooks remain the responsibility of the consuming component.

## Usage Pattern

A standard composed card can be assembled from the exported primitives:

```tsx
<Card variant="panel" accent>
  <CardHeader>
    <CardTitle>Service health</CardTitle>
    <CardDescription>Current status for the selected service.</CardDescription>
  </CardHeader>
  <CardContent>
    <StatusSummary />
  </CardContent>
  <CardFooter>
    <LastUpdated />
  </CardFooter>
</Card>
```

A horizontal category row uses its explicit content props:

```tsx
<CardHorizontal
  icon={<CategoryIcon />}
  title="Device management"
  description="Monitor and manage connected devices"
  borderLeft={false}
/>
```

These examples describe the public composition model. `StatusSummary`, `LastUpdated`, and `CategoryIcon` are consumer-owned components and are not part of Card Ui.

## Accessibility and Semantics

Card Ui provides structural and visual primitives but does not impose interactive semantics. Consumers should:

- Use `as` when the surface has a more appropriate structural element, such as a list item or aside.
- Supply meaningful heading semantics when a card title participates in the page outline, because `CardTitle` itself renders a `div`.
- Add labels, roles, keyboard behavior, and focus treatment when a card is made interactive.
- Preserve readable contrast when overriding surface or text classes.
- Provide accessible names or meaningful alternative content for icons when an icon conveys information rather than decoration.
- Avoid turning the static `fact` variant into an interactive control without adding the required keyboard and focus behavior.

## Runtime and Dependency Boundaries

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Package["openframe-frontend-core Artifact"]
    Package --> CardModule["Card Ui Module"]
    CardModule --> React["React forwardRef and Element Types"]
    CardModule --> Cn["Shared cn Utility"]
    CardModule --> Ods["ODS and Tailwind Class Tokens"]
    CardModule --> Output["React DOM Elements"]
```

The module's runtime responsibilities stop at rendering. React supplies component and ref behavior, the shared `cn` utility resolves class strings, and the consuming application's styling environment supplies the referenced ODS and utility-class tokens.

## Maintenance Guidance

When extending Card Ui:

1. Keep surface variants focused on visual and layout differences. Domain behavior belongs in consuming modules.
2. Add new variant names to `CARD_VARIANT_CLASS` and `CardVariant` through the inferred map rather than maintaining a separate duplicated union.
3. Preserve explicit ODS border tokens for every surface variant.
4. Keep section primitives composable and compatible with standard `HTMLAttributes<HTMLDivElement>`.
5. Consider semantic and interactive requirements before adding behavior to a presentational primitive.
6. Keep `CardHorizontal` separate from the general-purpose `Card` API unless their layout and responsibility boundaries genuinely converge.

## Source Reference

- [Card Ui implementation in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/card.tsx)
