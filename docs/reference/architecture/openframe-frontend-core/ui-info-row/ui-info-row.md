# Ui Info Row

The Ui Info Row module provides a compact presentation primitive for displaying a labeled value in a consistent, scan-friendly row. It is implemented by the `InfoRow` React component in the OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The component is intentionally presentational: callers provide the label, value, and an optional icon, while the component supplies the alignment, separator, truncation, and typography styles.

## Purpose

Ui Info Row is designed for detail views and summary panels where a series of metadata fields should share a predictable visual structure:

- A left-aligned label identifies the field.
- A flexible horizontal rule separates the label from the value.
- A right-aligned value communicates the field content.
- An optional icon can add status, provenance, or contextual meaning beside the value.
- Long labels and values remain on one line and are truncated rather than expanding the layout.

## Ownership and Source

Ui Info Row is not implemented in this repository directly. The runtime component comes from the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library.

- **Source file:** [`info-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/info-row.tsx)
- **Exported component:** `InfoRow`
- **Consuming application:** `apps/web`
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`

## Architecture Overview

Ui Info Row has a single rendering component and no local data, network, or state-management layer. The application supplies already-formatted display data, and the shared library turns that data into a styled row.

```mermaid
flowchart LR
    App["Web application"] --> Core["OpenFrame Frontend Core"]
    Core --> Info["InfoRow component"]
    Info --> Label["Label content"]
    Info --> Rule["Flexible separator"]
    Info --> Value["Value and optional icon"]
```

The dependency direction is therefore one-way: application code depends on the shared library component, while Ui Info Row does not fetch or transform application data.

## Component Contract

The component accepts the following inputs:

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `label` | `string` | Yes | Text shown on the left side of the row. |
| `value` | `string` | Yes | Text shown on the right side of the row. |
| `icon` | `ReactNode` | No | Optional content rendered immediately after the value. |

The props interface is used to type the component input. The interface itself is not exported from the source file, so consumers use the component's inferred call signature through the library export.

## Rendering Structure

The rendered structure consists of one full-width flex container with three logical regions:

1. **Label region:** uses `overflow-hidden`, `text-ellipsis`, and `whitespace-nowrap` to keep the label compact.
2. **Separator region:** uses a one-pixel-height flexible element that expands to fill available space.
3. **Value region:** uses the same overflow behavior as the label and groups the value with the optional icon.

```mermaid
flowchart TD
    Row["Full-width flex row"] --> Label["Label region"]
    Row --> Separator["Flexible border separator"]
    Row --> Value["Value region"]
    Value --> Text["Value text"]
    Value --> Icon["Optional icon"]
```

The component does not conditionally render a separate icon wrapper. When an icon is present, it is rendered directly after the value inside the value region.

## Layout and Styling Behavior

The component applies the following layout classes:

- `flex w-full items-center gap-2` on the outer row, which creates a full-width horizontal layout, vertically centers its children, and adds consistent spacing.
- `overflow-hidden text-ellipsis whitespace-nowrap` on both text regions, which prevents multiline expansion and enables ellipsis when content exceeds available width.
- `flex-1` on the separator, which makes the separator consume the remaining horizontal space.
- `h-px min-h-px min-w-px` on the separator, which preserves a one-pixel line even when the row is constrained.
- `flex items-center gap-1` on the value region, which aligns the value and optional icon and gives them a smaller internal gap.
- `text-ods-text-primary text-h4` on both text regions, which applies the shared OpenFrame Design System primary text color and heading-sized text style.
- `bg-ods-border` on the separator, which uses the shared border color token.

The visual relationship can be summarized as follows:

```mermaid
sequenceDiagram
    participant Parent as Parent view
    participant Info as InfoRow
    participant Layout as Flex layout
    participant Browser as Browser
    Parent->>Info: Provide label, value, and optional icon
    Info->>Layout: Create label, separator, and value regions
    Layout->>Browser: Apply sizing, alignment, and overflow styles
    Browser-->>Parent: Display a single metadata row
```

## Rendering Flow

Ui Info Row follows a short synchronous rendering path:

```mermaid
flowchart TD
    Start["Receive component props"] --> Read["Read label and value"]
    Read --> Build["Create full-width row"]
    Build --> Label["Render label"]
    Build --> Line["Render flexible separator"]
    Build --> Display["Render value"]
    Display --> HasIcon{{"Icon provided?"}}
    HasIcon -->|"Yes"| AddIcon["Render icon after value"]
    HasIcon -->|"No"| Finish["Complete row"]
    AddIcon --> Finish
```

There are no asynchronous operations, effects, callbacks, event handlers, or internal state transitions in the component. Re-rendering is driven by the parent supplying new prop values.

## Component Interaction

The component is intended to sit inside a parent detail or summary surface. The parent owns the meaning and formatting of the data; Ui Info Row owns only the visual arrangement.

```mermaid
flowchart LR
    Source["Parent data model"] --> Format["Parent formatting logic"]
    Format --> Props["InfoRow props"]
    Props --> Render["InfoRow render"]
    Render --> Surface["Detail or summary surface"]
```

Typical parent responsibilities include:

- Choosing a human-readable label.
- Formatting dates, counts, identifiers, or status text before passing them as `value`.
- Selecting whether an icon is meaningful for the field.
- Grouping multiple rows inside a larger panel or section.

Typical Ui Info Row responsibilities include:

- Keeping the label and value on one line.
- Allocating unused space to the separator.
- Applying shared typography and color tokens.
- Keeping the optional icon aligned with the value.

## Usage Pattern

A consumer passes plain text for the label and value and may provide any renderable React node as the icon.

```tsx
import { InfoRow } from '@flamingo-stack/openframe-frontend-core';

export function DeviceSummary() {
  return (
    <section>
      <InfoRow label="Status" value="Online" />
      <InfoRow label="Last seen" value="Today at 10:30" icon={<span aria-hidden="true">●</span>} />
    </section>
  );
}
```

The example shows the component contract rather than prescribing a particular parent container. The surrounding surface determines row spacing and section semantics.

## Overflow and Responsive Behavior

The row is designed to remain compact when horizontal space is limited:

- Labels do not wrap.
- Values do not wrap.
- The separator shrinks as the text regions require space.
- Text that cannot fit is clipped with an ellipsis.
- The icon participates in the value region and may be affected by the region's overflow boundary when the combined content is too wide.

Because the component does not define responsive breakpoints, responsive behavior comes from its flex sizing and the parent container's available width.

## Accessibility Considerations

Ui Info Row does not add a semantic label-value structure such as a description list, nor does it generate accessible names or announcements. Consumers should choose an appropriate semantic parent or wrapper when the information represents structured metadata.

When supplying an icon:

- Use a decorative icon with an appropriate hidden or presentation treatment when it repeats the value's meaning.
- Provide an accessible label through the icon implementation when the icon conveys information not present in the text.
- Avoid relying on color alone to communicate status.

The component itself does not make the optional icon interactive. Interactive behavior should be supplied by a suitable surrounding control rather than added implicitly to the row.

## Data and State Boundaries

Ui Info Row is a pure presentation component at the application boundary:

| Concern | Owner |
| --- | --- |
| Data retrieval | Parent feature or page |
| Data transformation | Parent feature or page |
| Text formatting | Parent feature or page |
| Row layout | Ui Info Row |
| Typography and color tokens | OpenFrame Design System classes |
| Icon meaning and accessibility | Icon provider and parent feature |
| Loading and error states | Parent feature or surrounding UI |

This separation keeps the component reusable across detail views without coupling it to a specific domain model or API.

## Testing and Maintenance Guidance

When changing Ui Info Row, verify the following behavior:

- Required label and value content is rendered.
- The separator remains between the two content regions.
- The optional icon appears after the value when provided.
- Long labels and values remain single-line and use ellipsis behavior.
- The row occupies the available width.
- Design System text and border tokens remain intact.
- The component remains free of data-fetching and stateful behavior unless that responsibility is intentionally being redesigned.

Changes to the shared source file should be evaluated as library changes because this repository consumes the component through the OpenFrame Frontend Core artifact. Any update to its prop contract or visual tokens can affect multiple applications and feature surfaces.

## Summary

Ui Info Row is a small, reusable metadata presentation primitive. Its `InfoRow` component accepts a required label and value plus an optional icon, then renders them as a full-width flex row separated by a flexible border line. The component has no data or state responsibilities, making it suitable for repeated use in detail and summary interfaces while leaving domain-specific formatting and semantics to its consumers.
