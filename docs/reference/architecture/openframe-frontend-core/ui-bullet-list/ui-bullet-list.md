# Ui Bullet List

The Ui Bullet List module provides a small, reusable React presentation component for rendering a vertical list of text items with configurable bullet icons, colors, sizing, spacing, and CSS classes. It is implemented in the shared OpenFrame frontend library and is available to this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module contains no data fetching, state management, navigation, persistence, or event handling. Its responsibility is to normalize caller-provided item data and render each item in a consistent layout.

## Module Location And Ownership

- **Library:** OpenFrame OSS Library
- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Pinned dependency:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- **Source file:** [`bullet-list.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/bullet-list.tsx)
- **Local module role:** Shared UI primitive consumed by applications in this repository

The source file is owned by the OpenFrame OSS Library rather than by the application repository. Changes to the implementation should therefore be made in that library and then adopted here through the dependency versioning workflow.

## Purpose And Responsibilities

Ui Bullet List is designed for short, ordered-by-presentation collections of text such as benefits, explanatory points, requirements, or other supporting content. It provides:

- A single rendering path for string-only and object-based items.
- A default OpenFrame bullet glyph supplied by the shared icon library.
- Optional replacement of the default bullet with a caller-provided React component.
- Consistent item alignment and vertical spacing.
- Class-name escape hatches for container, item, and text styling.
- Stable item keys when callers provide item identifiers.

It intentionally does not provide:

- Ordered numbering or semantic list elements.
- Item-level click, selection, or editing behavior.
- Markdown parsing, rich text, links, or nested content handling.
- Automatic truncation, overflow handling, or localization.
- Validation or transformation of item text beyond input-shape normalization.

## Architecture Overview

The module is a leaf-level presentation component. Callers provide data and optional visual configuration, `BulletList` normalizes the data, and the component renders a repeated item row. The default icon is imported from the shared icon implementation in the same library.

```mermaid
flowchart LR
    Caller["Application Caller"] -->|"items and display options"| BulletList["BulletList"]
    BulletList --> Normalize["Normalize Items"]
    Normalize --> Rows["Render Item Rows"]
    Rows --> Icon["Bullet Icon"]
    Rows --> Text["Text Paragraph"]
    Icon --> DefaultIcon["Shape Circle Dash Classic Icon"]
    Caller -.->|"optional custom component"| Icon
```

### Component Relationships

- `BulletListProps` defines the public configuration contract.
- `BulletListItem` defines the object form of an item, consisting of display text and an optional identifier.
- `BulletList` is the only rendering component in the module.
- `ShapeCircleDashClassicIcon` is the default bullet renderer and can be replaced through `bulletIcon`.

## Public Components And Types

### Bullet List Item

`BulletListItem` is the object representation of a bullet item:

| Field | Type | Required | Description |
|---|---|---:|---|
| `text` | `string` | Yes | Text rendered in the item paragraph. |
| `id` | `string` | No | Identifier used as the React rendering key when present. |

The component also accepts plain strings. A string item is treated as an object with the same text and no identifier.

### Bullet List Props

`BulletListProps` exposes the following options:

| Prop | Type | Default | Description |
|---|---|---|---|
| `items` | `string[] \| BulletListItem[]` | None | Items to render. This is the only required prop. |
| `bulletColor` | `string` | `var(--color-text-primary)` | Color passed to the selected bullet icon. |
| `bulletIcon` | `React.ComponentType<{ size?: number; color?: string; className?: string }>` | `ShapeCircleDashClassicIcon` | Icon component used for each bullet. |
| `bulletSize` | `number` | `16` | Size passed to the selected bullet icon. |
| `textClassName` | `string` | `text-h4 text-ods-text-primary` | Classes applied to each item paragraph. |
| `itemClassName` | `string` | `flex items-start gap-3` | Classes applied to each item row. |
| `containerClassName` | `string` | Empty string | Additional classes applied to the outer container. |
| `spacing` | `'sm' \| 'md' \| 'lg'` | `'md'` | Vertical spacing between rendered rows. |

The icon component type allows an optional `className`, although the current `BulletList` implementation supplies only `size` and `color` when rendering the icon. Custom icons should therefore work correctly when those two props are supported.

## Rendering And Data Flow

The implementation follows a short, deterministic pipeline:

1. The caller supplies an array of strings or `BulletListItem` objects.
2. `BulletList` maps every entry into the normalized `{ text, id }` shape.
3. The selected spacing token is resolved through `spacingMap`.
4. The component renders one row for each normalized item.
5. Each row renders the selected icon followed by a paragraph containing the item text.
6. React uses `item.id` when available; otherwise it uses the item index.

```mermaid
flowchart TD
    Input["Items Input"] --> Check["Check Item Shape"]
    Check -->|"string"| StringItem["Create Text Item"]
    Check -->|"BulletListItem"| ObjectItem["Keep Text And Id"]
    StringItem --> Normalized["Normalized Items"]
    ObjectItem --> Normalized
    Normalized --> Spacing["Resolve Spacing Class"]
    Spacing --> Map["Map Items To Rows"]
    Map --> Key["Use Id Or Index Key"]
    Key --> RenderIcon["Render Bullet Icon"]
    Key --> RenderText["Render Item Text"]
```

## Layout And Styling

Each item is rendered as a flex row with start alignment and a default gap between the bullet and text. The icon wrapper receives `mt-1` and `flex-shrink-0`, which keeps the bullet aligned near the top of multi-line text and prevents it from compressing when the row becomes narrow.

The outer container receives a spacing class from the following map:

| Spacing | Generated class | Effect |
|---|---|---|
| `sm` | `space-y-2` | Compact vertical rhythm. |
| `md` | `space-y-3` | Default vertical rhythm. |
| `lg` | `space-y-4` | More separation between items. |

Caller-provided classes are appended rather than replacing the generated spacing class for the container. By contrast, `itemClassName` and `textClassName` replace their respective defaults, so callers that customize those props should include any desired base layout or typography classes themselves.

## Component Interaction

Ui Bullet List has no child component owned by this module. Its only external rendering dependency is the default icon component. A custom icon can be supplied when the default glyph does not match the surrounding design.

```mermaid
sequenceDiagram
    participant Caller as Application Caller
    participant List as BulletList
    participant Icon as Bullet Icon
    participant View as Rendered View
    Caller->>List: Provide items and optional props
    List->>List: Normalize string and object items
    List->>List: Resolve spacing and class names
    loop For each normalized item
        List->>Icon: Pass size and color
        Icon-->>List: Return bullet element
        List->>View: Add icon and text row
    end
    List-->>Caller: Rendered bullet list
```

## Usage Patterns

### String Items

Use strings when the list does not need stable item identifiers:

```tsx
<BulletList
  items={['Remote monitoring', 'Automated updates', 'Technician assistance']}
/>
```

### Identified Items

Use `BulletListItem` objects when the caller has identifiers that should be used as React keys:

```tsx
<BulletList
  items={[
    { id: 'monitoring', text: 'Remote monitoring' },
    { id: 'updates', text: 'Automated updates' },
  ]}
/>
```

Stable identifiers are preferable when the list can be reordered or when items can be inserted or removed. If an item has no `id`, the implementation falls back to its array index.

### Custom Presentation

The component can be adapted to a surrounding design system without changing its data model:

```tsx
<BulletList
  items={['First point', 'Second point']}
  spacing="lg"
  bulletColor="var(--color-accent)"
  bulletSize={20}
  textClassName="text-body text-ods-text-primary"
  itemClassName="flex items-start gap-4"
  containerClassName="rounded-lg bg-ods-surface p-4"
/>
```

A custom icon should accept the optional `size` and `color` properties:

```tsx
function CustomBullet({ size = 16, color }: { size?: number; color?: string }) {
  return <span style={{ color, fontSize: size }} aria-hidden="true">●</span>;
}

<BulletList items={['Custom visual marker']} bulletIcon={CustomBullet} />
```

## Accessibility Considerations

The current implementation renders a `div` container, `div` rows, a bullet icon, and `p` elements. It does not add list semantics such as `ul` and `li`, generated accessible labels, or interactive behavior.

When using the component:

- Keep item text understandable without relying on the decorative icon.
- Treat the bullet icon as visual decoration unless a custom icon intentionally conveys information.
- Do not use Ui Bullet List as a substitute for an interactive list or a navigational menu.
- If semantic list behavior is required, provide or build a component with appropriate list markup rather than assuming this component supplies it.
- Ensure custom color choices retain sufficient text and icon contrast against the surrounding surface.

## Runtime Behavior And Boundaries

Ui Bullet List is synchronous and stateless:

- Rendering cost is proportional to the number of items because the component normalizes and maps the array once per render.
- There are no effects, subscriptions, timers, requests, or browser-only APIs in the component body.
- Empty `items` produce an empty container with the selected container classes and no rows.
- Empty item text is rendered as an empty paragraph; the module does not reject or hide it.
- Duplicate or missing identifiers are not validated. React key behavior therefore remains the caller's responsibility when supplying `id` values.
- The component is marked `'use client'`, so consumers should treat it as a client-side React component even though its own logic does not use state or effects.

## Dependency And Delivery Context

The application repository consumes the shared frontend library as an npm dependency. Ui Bullet List is therefore delivered as part of that library artifact rather than as a separately published package.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] -->|"pinned npm artifact"| Library["OpenFrame OSS Library"]
    Library --> Component["Ui Bullet List"]
    Component --> Icon["Shared Icon Module"]
```

The implementation source and its owning repository are documented in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/bullet-list.tsx). No application-local source file for this module was provided in the module tree.

## Testing And Maintenance Guidance

When changing Ui Bullet List, verify at least the following behaviors:

- A string array renders one row per string.
- An object array renders text and uses supplied identifiers as keys.
- Mixed input is either intentionally supported or rejected consistently if the public type is tightened.
- `sm`, `md`, and `lg` resolve to the expected vertical spacing classes.
- Default and custom bullet icons receive the configured size and color.
- Custom container, row, and text classes are applied at the documented levels.
- Empty input renders without errors.
- Long text wraps without shrinking or misaligning the bullet.
- Custom icons remain visually decorative or provide an appropriate accessible treatment.

Because the source belongs to the OpenFrame OSS Library, implementation changes should also be checked against that library's component tests and release process before updating the dependency consumed by this repository.

## Summary

Ui Bullet List is a focused shared UI primitive for presenting configurable text bullets. Its core design is deliberately simple: normalize input, resolve spacing, render a bullet icon, and render text. The component is most appropriate for static informational content where the application does not need list semantics, interaction, or rich content inside individual entries.
