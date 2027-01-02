# Info Row Ui

The Info Row Ui module provides a compact, reusable presentation component for displaying one labeled value. It is implemented by the OpenFrame OSS Library and consumed at runtime by applications in the `apps/web` area of this repository through the `@flamingo-stack/openframe-frontend-core` artifact.

`InfoRow` renders a label and value on one horizontal line, separated by a flexible rule. An optional icon is placed immediately after the value. The component is intentionally presentational: it does not fetch data, manage state, perform formatting, or handle user interaction.

## Module Location and Ownership

The implementation is supplied by the OpenFrame OSS Library rather than being defined directly in this repository.

- **Component:** `InfoRow`
- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Pinned artifact:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Source file:** [`info-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/info-row.tsx)
- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)

The component is a leaf-level UI primitive. The module tree places it alongside related information-display primitives such as Info Card Row Ui, Info Card Ui, Info Hint Ui, and Info Section Ui. The available component code establishes the direct contract for Info Row Ui; it does not establish runtime dependencies on those neighboring modules.

## Purpose and Responsibilities

Info Row Ui is designed for detail views and compact summaries where a label must be visually connected to a value without requiring a table. Its responsibilities are limited to layout and presentation:

1. Render the supplied `label`.
2. Render a visual separator that expands to fill the space between the label and value.
3. Render the supplied `value`.
4. Optionally render an `icon` after the value.
5. Preserve a single-line layout by clipping overflowing text with an ellipsis.

The component deliberately leaves data acquisition, value formatting, accessibility semantics for the surrounding context, and click behavior to its caller.

## Architecture Overview

Info Row Ui has a single component and no local state or side effects. It receives already-prepared display data and produces a horizontal layout composed of three visual regions.

```mermaid
flowchart LR
    Consumer["Detail View or Summary"] -->|"label, value, optional icon"| InfoRow["InfoRow"]
    InfoRow --> Label["Label Region"]
    InfoRow --> Divider["Flexible Border Rule"]
    InfoRow --> Value["Value and Icon Region"]
```

The component is delivered as part of the OpenFrame OSS Library and is consumed by the frontend application through the pinned frontend-core artifact.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"npm dependency"| Library["OpenFrame OSS Library"]
    Library --> Artifact["openframe-frontend-core artifact"]
    Artifact --> InfoRow["InfoRow implementation"]
```

## Component Contract

The implementation defines the following input shape internally:

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `label` | `string` | Yes | Text rendered on the left side of the row. |
| `value` | `string` | Yes | Text rendered on the right side of the row. |
| `icon` | `ReactNode` | No | Optional content rendered immediately after the value. |

`label` and `value` are strings rather than arbitrary renderable nodes. Callers should therefore perform formatting, localization, fallback selection, and serialization before passing them to `InfoRow`. The optional `icon` accepts any React node, allowing the caller to supply an icon or another small value-adjacent visual.

### Contract Flow

```mermaid
flowchart TD
    Input["Prepared row data"] --> Required["Validate label and value"]
    Required --> Optional["Resolve optional icon"]
    Optional --> Render["Render InfoRow"]
    Render --> Output["Single-line information row"]
```

## Rendered Structure

The component returns a root `div` with a full-width, centered flex layout. Its children are:

1. **Label region:** a `div` that renders `label`.
2. **Separator:** a one-pixel-high flexible `div` with the `bg-ods-border` design token.
3. **Value region:** a `div` that renders `value` and then `icon` when an icon is provided.

```mermaid
flowchart TD
    Root["Full-width horizontal row"] --> LabelRegion["Label region"]
    Root --> Separator["Flexible separator"]
    Root --> ValueRegion["Value region"]
    ValueRegion --> ValueText["Value text"]
    ValueRegion --> OptionalIcon["Optional icon"]
```

The root uses `gap-2`, so the label, separator, and value region have consistent spacing. The value region uses `gap-1`, which keeps the value and optional icon visually grouped.

## Layout and Styling Behavior

The Tailwind-style classes in the implementation encode the component's visual behavior:

| Region | Relevant classes | Effect |
| --- | --- | --- |
| Root row | `flex w-full items-center gap-2` | Creates a full-width horizontal row with vertically centered children and consistent gaps. |
| Label | `overflow-hidden text-ellipsis whitespace-nowrap text-ods-text-primary text-h4` | Keeps the label on one line and truncates it when its allocated width is insufficient. |
| Separator | `h-px min-h-px min-w-px flex-1 bg-ods-border` | Renders a one-pixel border-colored rule that expands into available space. |
| Value region | `flex items-center gap-1 overflow-hidden text-ellipsis whitespace-nowrap text-ods-text-primary text-h4` | Groups the value and icon, aligns them vertically, and truncates overflowing content. |

Both text regions use the `text-ods-text-primary` color token and `text-h4` typography token. The separator uses the `bg-ods-border` token, keeping the component aligned with the OpenFrame design system rather than hard-coding colors.

### Width Allocation

The separator is the only flexible child because it has `flex-1`. The label and value regions are content-sized until constrained by the parent. When the available width is insufficient, the text regions can hide overflow and show an ellipsis, while the separator continues to occupy the remaining space.

```mermaid
flowchart LR
    Label["Label width"] -->|"gap-2"| Rule["flex-1 separator"]
    Rule -->|"gap-2"| Value["Value and icon width"]
    Constraint["Parent width constraint"] -.-> Label
    Constraint -.-> Value
```

## Rendering Flow

`InfoRow` is a pure function component. Its rendering path has no asynchronous work, subscriptions, event handlers, or conditional branches other than the normal React treatment of an omitted `icon`.

```mermaid
sequenceDiagram
    participant Parent as Consumer
    participant Row as InfoRow
    participant DOM as Rendered layout
    Parent->>Row: Provide label, value, and optional icon
    Row->>DOM: Create full-width flex row
    Row->>DOM: Render label region
    Row->>DOM: Render flexible separator
    Row->>DOM: Render value region and icon
    DOM-->>Parent: Display one information row
```

## Data Flow

The data flow is one-way and caller-driven. The component does not transform the label or value. Any formatting or transformation must happen before rendering.

```mermaid
flowchart TD
    Source["Application data"] --> Format["Caller formatting and localization"]
    Format --> Props["InfoRow props"]
    Props --> Render["InfoRow render"]
    Render --> LabelOutput["Displayed label"]
    Render --> ValueOutput["Displayed value"]
    Props --> IconOutput["Optional icon node"]
```

Because the component receives strings, it is suitable for already-normalized values such as names, statuses, identifiers, dates, or counts. The component itself does not define how those values should be produced or formatted.

## Usage Pattern

A caller supplies the required strings and may add an icon when the value benefits from a visual cue. The following example shows the component contract without assuming a particular icon library or application-specific data source.

```tsx
<InfoRow
  label="Status"
  value="Connected"
  icon={statusIcon}
/>
```

A value without an icon is equally valid:

```tsx
<InfoRow label="Region" value="North America" />
```

The parent should provide a width-constrained layout when predictable truncation is important. Since the root row is `w-full`, it expands to the width supplied by its containing block.

## Interaction and State Model

Info Row Ui has no internal state and no interaction handlers.

```mermaid
stateDiagram-v2
    state "Ready to render" as Ready
    state "Props supplied" as Supplied
    state "Layout displayed" as Displayed
    [*] --> Ready
    Ready --> Supplied: Parent renders component
    Supplied --> Displayed: React evaluates InfoRow
    Displayed --> Displayed: Parent changes props
```

A parent re-render with new props produces the updated label, value, or icon. Any interaction associated with the surrounding detail view must be implemented by the parent or by an interactive node supplied as the optional icon.

## Accessibility Considerations

The implementation uses generic `div` elements and does not add an explicit semantic role, label relationship, or interactive behavior. This makes the component neutral, but it also means the surrounding context is responsible for accessible semantics.

Recommended usage practices are:

- Place the row in a semantically appropriate parent, such as a details section.
- Keep `label` and `value` meaningful when read as plain text.
- Ensure an icon is decorative or has an accessible name according to the icon implementation.
- Do not use the row itself as a button or link unless the parent supplies appropriate interactive semantics.
- Avoid relying on color alone to communicate the meaning of the value or icon.

These practices follow from the component's actual implementation; Info Row Ui does not provide additional accessibility behavior itself.

## Overflow and Responsive Behavior

Both the label and value regions use `overflow-hidden`, `text-ellipsis`, and `whitespace-nowrap`. Consequently:

- Text remains on one line.
- Content that exceeds its available width is clipped.
- The browser can display an ellipsis for truncated text.
- The component does not wrap long labels or values onto additional lines.
- The optional icon is part of the value region and may be affected by that region's overflow constraints.

For responsive layouts, callers should choose a container width that leaves enough room for both text regions. If a full label or value is essential, the caller should provide an alternate presentation rather than relying on the row to wrap.

## Dependency Boundaries

The direct implementation dependencies visible in the source are intentionally small:

- React's `ReactNode` type describes the optional icon input.
- The OpenFrame design-system utility classes provide layout, typography, text color, and border color.
- React renders the component as a client component because the source begins with the `use client` directive.

The component does not visibly depend on data hooks, routing, NATS, network clients, stores, or application services. The repository's broader module tree contains those systems, but they are outside the direct responsibility of Info Row Ui.

## Testing and Maintenance Guidance

Tests or visual checks for Info Row Ui should focus on the contract and the layout guarantees:

1. A label and value are rendered when both required props are supplied.
2. The icon is omitted cleanly when `icon` is not provided.
3. The icon is rendered after the value when supplied.
4. The root layout spans its parent width and aligns its children horizontally.
5. The separator expands between the label and value regions.
6. Long text remains single-line and uses the configured overflow behavior.
7. The OpenFrame color and typography tokens remain present so the component follows the design system.

Avoid adding data fetching or formatting logic to this component. Such changes would broaden its responsibilities and make it less reusable across detail views.

## Summary

Info Row Ui is a small, reusable display primitive from the OpenFrame OSS Library. Its `InfoRow` component accepts a string label, a string value, and an optional React node, then renders them as a full-width horizontal row with a flexible border separator. It owns no state and performs no data work, making it appropriate for presenting preformatted facts inside larger detail or summary interfaces.
