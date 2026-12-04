# Ui Device Card Compact

The Ui Device Card Compact module provides a small React presentation component for displaying device identity in dense layouts such as table cells. It renders an optional device name and organization as a vertically stacked pair, applies the shared class-name composition utility, and stays visually empty when neither value contains usable content.

The implementation is supplied by the OpenFrame Frontend Core library consumed by this application. The documented source is [`device-card-compact.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/device-card-compact.tsx).

## Purpose and Scope

Ui Device Card Compact is intentionally presentational. It does not fetch device data, manage state, perform navigation, or invoke device actions. Its responsibility is to turn two optional display values into a compact, consistently styled block suitable for repeated use in tables and other constrained surfaces.

The module provides one public type:

- `DeviceCardCompactProps` — the component property contract. It extends React's `HTMLAttributes<HTMLDivElement>` and adds optional `deviceName` and `organization` values.

## Architecture Overview

The component sits at the boundary between device-oriented application data and the shared UI layer. A parent supplies already-resolved strings; the component filters placeholder values, composes the host element's classes, and emits the final stacked presentation.

```mermaid
flowchart TD
    Parent["Device table or parent view"] --> Props["DeviceCardCompactProps"]
    Props --> Filter["Placeholder filtering"]
    Filter --> Layout["Stacked compact layout"]
    Layout --> Name["Optional device name"]
    Layout --> Organization["Optional organization"]
    Props --> Classes["Shared cn utility"]
    Classes --> Layout
```

## Public API

### DeviceCardCompactProps

`DeviceCardCompactProps` extends `React.HTMLAttributes<HTMLDivElement>`. This allows callers to provide standard `div` attributes in addition to the component-specific values.

| Property | Type | Description |
| --- | --- | --- |
| `deviceName` | `string \| null \| undefined` | Optional device name. It is rendered only when it is truthy and is not `-` or the literal string `null`. |
| `organization` | `string \| null \| undefined` | Optional organization name. It is rendered only when it is truthy and is not `-` or the literal string `null`. |
| `className` | `string \| undefined` | Optional caller-provided classes. They are merged with the component's layout classes through `cn`. |
| Other `HTMLAttributes<HTMLDivElement>` | Varies | Standard `div` attributes are forwarded to the root element when content is rendered. |

The component does not define callbacks, controlled state, loading properties, action properties, or a navigation contract.

## Rendering Behavior

### Value Normalization

The implementation performs a narrow validity check rather than general text normalization:

1. A value must be truthy.
2. A value must not equal `-`.
3. A value must not equal the literal string `null`.

The comparison is exact. For example, whitespace-only strings are truthy and are not removed by this component. Callers that need stronger normalization should clean their data before passing it to Ui Device Card Compact.

### Empty State

When both `deviceName` and `organization` fail the validity check, the component returns an empty React fragment. In that case, it does not create a wrapper element and does not forward the supplied HTML attributes to the DOM.

This behavior is useful in table cells where an entirely blank result is preferable to an empty-height card. It also means that layout, testing, and accessibility behavior should not assume that a root `div` always exists.

### Populated State

When at least one value is valid, the component renders one root `div` with the following layout characteristics:

- A minimum height of 60 pixels.
- Vertical flex layout.
- Vertically centered content.
- A one-unit gap between lines.
- Vertical padding of two units.
- Caller classes merged with the defaults.

The device name is rendered first, followed by the organization. Each present value receives truncation styling and a `title` attribute containing the original value, allowing the full text to remain discoverable when visual space is limited.

```mermaid
flowchart TD
    Start["Receive props"] --> NameCheck{"Valid device name?"}
    Start --> OrgCheck{"Valid organization?"}
    NameCheck --> Decision{"At least one valid value?"}
    OrgCheck --> Decision
    Decision -->|"No"| Empty["Return empty fragment"]
    Decision -->|"Yes"| Root["Render compact root div"]
    Root --> NameLine["Render device name when valid"]
    Root --> OrgLine["Render organization when valid"]
```

## Component Interaction

Ui Device Card Compact has a small dependency surface:

- **React** provides the component model, fragment behavior, and HTML attribute types.
- **`cn` from the shared library utility** combines the default layout classes with an optional caller-supplied `className`.
- **The parent view** supplies device and organization text and may supply standard `div` attributes.

There is no runtime dependency on a device API, store, router, NATS connection, or GraphQL query in this file.

```mermaid
sequenceDiagram
    participant Parent as Parent View
    participant Card as Ui Device Card Compact
    participant Utility as Shared cn Utility
    Parent->>Card: Provide display values and HTML attributes
    Card->>Card: Check device name and organization
    alt Both values are unusable
        Card-->>Parent: Return empty fragment
    else At least one value is usable
        Card->>Utility: Merge default and caller classes
        Utility-->>Card: Return composed class string
        Card-->>Parent: Render stacked device content
    end
```

## Layout and Visual Contract

The component uses utility classes directly in its JSX. The default root layout is equivalent to a vertically centered, compact card cell. The two text lines use distinct semantic color roles:

- The device name uses the primary text role.
- The organization uses the secondary text role.
- Both lines use the `text-h6` text size and truncation behavior.

The root `className` is composed after destructuring the incoming properties. A caller can therefore add contextual styles without replacing the component's baseline layout contract. The final class precedence remains dependent on the shared `cn` utility's merge behavior.

## Data Flow

The component expects display-ready values. It does not derive a device name from an identifier, resolve organization metadata, or format status information.

```mermaid
flowchart LR
    Source["Resolved device record"] --> DeviceName["deviceName"]
    Source --> Organization["organization"]
    DeviceName --> Validate["Validity checks"]
    Organization --> Validate
    Validate --> Render["Conditional line rendering"]
    Render --> Display["Compact table-cell presentation"]
```

## Usage Guidance

Use Ui Device Card Compact when a surface needs only device identity and organization context in a narrow vertical footprint. It is particularly appropriate for table cells or list rows where a full device card would add unnecessary actions or metadata.

Before rendering, callers should consider the following:

- Pass human-readable display values rather than opaque device identifiers.
- Convert missing backend values to `null` or `undefined`, or use the component's supported placeholders when those values are already present.
- Normalize whitespace and other application-specific placeholders upstream if they should be treated as missing.
- Do not rely on the root element being present when both values may be absent.
- Use the forwarded `title` behavior for long values rather than duplicating a tooltip solely for basic full-text discovery.
- Add an accessible name or surrounding context at the parent level when the table or row needs semantics beyond the two visible text lines.

A conceptual integration looks like this:

```tsx
<DeviceCardCompact
  deviceName={device.name}
  organization={device.organizationName}
  className="additional-context-class"
  data-testid="device-identity"
/>
```

The exact import path should follow the consuming application's configured OpenFrame Frontend Core exports. The component source and property contract are documented in the linked library file above.

## Accessibility Considerations

The component exposes the displayed values through visible text and matching `title` attributes. Truncation therefore does not remove the full string from the element's title metadata. However, the component does not add an explicit role, label, keyboard interaction, or focus behavior.

Consumers should provide any additional semantics required by the containing table or interactive row. If the entire row is clickable, the parent should own the interactive semantics and ensure that the card remains a descriptive child rather than being treated as a separate control.

When the component returns an empty fragment, it contributes no accessible text. Parent views should account for that possibility when constructing row labels, summaries, or empty-cell behavior.

## Testing Considerations

Tests for Ui Device Card Compact should focus on observable rendering behavior:

1. A valid device name renders as the first line.
2. A valid organization renders as the second line.
3. Either line can render independently when the other value is missing.
4. `-` and the literal string `null` are treated as missing values.
5. When both values are missing, no root `div` is rendered.
6. Valid values receive `title` attributes with the original strings.
7. Standard `div` attributes are forwarded when the root exists.
8. Caller classes are combined with the default layout classes.

The component has no asynchronous behavior, internal state transitions, network effects, or timers that require integration-test infrastructure.

## Operational Boundaries

Ui Device Card Compact is a display primitive, not a device-management workflow. Device actions, status updates, permissions, data loading, error handling, and navigation belong to the consuming module. Keeping those concerns outside this component preserves predictable rendering and makes it safe to reuse in tables and other dense layouts.

## Source Reference

The implementation and the `DeviceCardCompactProps` definition are maintained in the OpenFrame Frontend Core library:

- [`device-card-compact.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/device-card-compact.tsx)
