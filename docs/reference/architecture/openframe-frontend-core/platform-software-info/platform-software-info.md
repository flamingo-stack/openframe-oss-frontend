# Platform Software Info

The Platform Software Info module provides a focused presentation component for software records. It renders a required software name, an optional version badge, and optional vendor metadata using the OpenFrame Design System visual tokens. The component is supplied by the `@flamingo-stack/openframe-frontend-core` package and is consumed by applications in the OpenFrame frontend ecosystem.

Source implementation: [SoftwareInfo.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/platform/SoftwareInfo.tsx).

## Purpose And Scope

Platform Software Info standardizes how software identity is displayed in lists, details, and other platform-oriented interfaces. It intentionally focuses on presentation rather than data retrieval, validation, state management, or user interaction.

The component supports these display concerns:

- A required software name as the primary visual label.
- An optional version rendered as a secondary badge beside the name.
- An optional vendor rendered below the name row.
- Optional caller-provided CSS classes merged with the component's base layout classes.
- Consistent spacing, typography, and color through ODS utility classes.

## Architecture Overview

Platform Software Info is a leaf-level React component. Its parent supplies already-prepared display values through `SoftwareInfoProps`; the component composes those values into a small two-level layout.

```mermaid
flowchart TD
    Consumer["OpenFrame Application"] --> Props["SoftwareInfoProps"]
    Props --> Component["SoftwareInfo"]
    Component --> Name["Software Name"]
    Component --> Version["Optional Version Badge"]
    Component --> Vendor["Optional Vendor Label"]
    Component --> Classes["ODS Classes And Caller Classes"]
```

The module has no child modules in the supplied module tree. Its only implementation dependency shown in the source is the shared `cn` utility, which combines the fixed layout classes with an optional caller class name.

## Component API

### SoftwareInfoProps

`SoftwareInfoProps` is the public input contract for `SoftwareInfo`.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Software name displayed as the primary heading-like value. |
| `vendor` | `string` | No | Vendor displayed beneath the name row when provided. |
| `version` | `string` | No | Version displayed in a compact badge beside the name when provided. |
| `className` | `string` | No | Additional CSS classes merged into the outer container. |

The component does not define defaults for `vendor`, `version`, or `className`. Their absence is represented by omitted markup or no additional class, respectively.

### SoftwareInfo

`SoftwareInfo` is a `React.FC<SoftwareInfoProps>` that returns a presentation-only layout:

- The outer container uses a vertical flex layout with a small gap.
- The name row uses horizontal flex alignment with a gap between the name and version.
- The name uses primary ODS text color and `text-h4` typography.
- The version, when present, uses a rounded surface badge with secondary ODS text and `text-h6` typography.
- The vendor, when present, uses secondary ODS text and `text-h6` typography.
- The exported React display name is set to `SoftwareInfo` for debugging and component inspection.

## Rendering Structure

The rendered structure is determined entirely by the presence of optional props.

```mermaid
flowchart TD
    Start["Render SoftwareInfo"] --> Outer["Create Outer Vertical Container"]
    Outer --> NameRow["Create Name Row"]
    NameRow --> RequiredName["Render name"]
    RequiredName --> HasVersion{"version provided?"}
    HasVersion -->|"Yes"| VersionBadge["Render Version Badge"]
    HasVersion -->|"No"| VendorCheck{"vendor provided?"}
    VersionBadge --> VendorCheck
    VendorCheck -->|"Yes"| VendorLabel["Render Vendor Label"]
    VendorCheck -->|"No"| Done["Complete Render"]
    VendorLabel --> Done
```

### Required Name

The `name` value is always rendered. It is placed in the first child row of the outer container and receives the primary text color and `text-h4` typography classes. Because the prop is typed as a required string, callers are expected to resolve missing or unknown names before rendering this component.

### Optional Version

When `version` is truthy, the component renders a sibling element beside the software name. The version element is styled as a compact rounded badge using:

- `rounded` for the badge shape.
- `bg-ods-bg-surface` for the surface color.
- `px-2 py-1` for horizontal and vertical padding.
- `text-ods-text-secondary` and `text-h6` for secondary styling.

When `version` is absent or otherwise falsy, no version element is emitted.

### Optional Vendor

When `vendor` is truthy, the component renders a second line below the name row. The vendor uses `text-ods-text-secondary text-h6`, visually establishing it as supporting metadata. When `vendor` is absent or otherwise falsy, the second line is omitted.

## Data And Control Flow

Platform Software Info does not fetch data or invoke callbacks. Its data flow is unidirectional: a consumer passes values to the component, and the component maps those values to conditional display elements.

```mermaid
sequenceDiagram
    participant Consumer as "Consumer"
    participant SoftwareInfo as "SoftwareInfo"
    participant Browser as "Rendered UI"
    Consumer->>SoftwareInfo: Provide name, vendor, version, className
    SoftwareInfo->>SoftwareInfo: Merge className with base classes
    SoftwareInfo->>SoftwareInfo: Render required name
    SoftwareInfo->>SoftwareInfo: Conditionally render version and vendor
    SoftwareInfo-->>Browser: Return React element tree
```

The component has no internal state, effects, event handlers, asynchronous operations, or external service calls. A prop change causes React to re-render the presentation with the new values.

## Styling And Layout

The outer element is assigned `flex flex-col gap-1`, producing a vertical stack with consistent spacing between the name row and the optional vendor line. The caller's `className` is merged onto this same element through `cn`, allowing a consuming feature to add layout or positioning behavior without changing the component implementation.

The component uses semantic ODS class names rather than hard-coded color values:

| UI Element | Classes | Visual Role |
| --- | --- | --- |
| Outer container | `flex flex-col gap-1` plus optional caller classes | Vertical grouping and extensibility. |
| Name row | `flex items-center gap-2` | Aligns name and version horizontally. |
| Name | `text-ods-text-primary text-h4` | Primary software identity. |
| Version | `rounded bg-ods-bg-surface px-2 py-1 text-ods-text-secondary text-h6` | Compact secondary metadata badge. |
| Vendor | `text-ods-text-secondary text-h6` | Supporting manufacturer or publisher information. |

The component's source imports `cn` from the shared utility path `../../utils/cn`. That utility is responsible for composing class names; it does not alter the component's data or rendering conditions.

## Component Interaction Model

The component interacts with its environment only through props and the shared class-name utility. There are no context requirements or provider dependencies shown in the implementation.

```mermaid
flowchart LR
    Data["Prepared Software Data"] --> Inputs["name, vendor, version"]
    Layout["Caller Layout"] --> ClassName["className"]
    Inputs --> SoftwareInfo["SoftwareInfo"]
    ClassName --> SoftwareInfo
    SoftwareInfo --> View["Software Identity View"]
    Utility["Shared cn Utility"] --> SoftwareInfo
```

This makes Platform Software Info suitable for reuse in software tables, device detail panels, inventory views, and forms where software identity needs a consistent visual treatment. The component itself does not prescribe which feature owns the software data.

## Usage Examples

The source documentation demonstrates a full software identity and a name-only identity:

```tsx
import { SoftwareInfo } from '@flamingo-stack/openframe-frontend-core';

export function SoftwareCell() {
  return <SoftwareInfo name="Visual Studio Code" vendor="Microsoft" version="1.86.0" />;
}

export function SoftwareNameOnly() {
  return <SoftwareInfo name="Chrome" />;
}
```

A caller can also add layout-specific classes:

```tsx
<SoftwareInfo
  name="Chrome"
  vendor="Google"
  version="120"
  className="min-w-0"
/>
```

The exact package export path should follow the consuming application's package configuration. The component implementation and props contract are defined in the linked source file.

## Conditional Rendering Behavior

The following table describes the resulting visible content:

| `name` | `version` | `vendor` | Result |
| --- | --- | --- | --- |
| Provided | Provided | Provided | Name and version appear on the first row; vendor appears below. |
| Provided | Missing | Provided | Name appears alone on the first row; vendor appears below. |
| Provided | Provided | Missing | Name and version appear on the first row; no vendor row is rendered. |
| Provided | Missing | Missing | Only the required name is rendered. |

The implementation checks optional values using JavaScript truthiness. Empty strings therefore behave like missing values for `version` and `vendor`.

## Accessibility And Semantics

The component uses generic `div` elements for layout and does not add an explicit heading level, label relationship, link, button behavior, or ARIA attributes. Consumers embedding it in a larger interface should provide the surrounding semantic context appropriate to the screen, such as a table cell label, detail-section heading, or accessible link when the software identity is actionable.

Because the version is rendered as a visual badge rather than an interactive control, it does not introduce keyboard or focus behavior. Vendor text is supplementary metadata and is not independently interactive.

## Error Handling And Boundaries

Platform Software Info has no explicit error handling. It assumes that:

- `name` is a usable display string.
- Optional values are already formatted for presentation.
- The consuming application has loaded the ODS styles represented by the utility classes.
- The shared `cn` utility is available from the package's internal utility path.

Data fetching, normalization, localization, truncation, and fallback decisions belong to the consuming feature or its data layer.

## Testing Considerations

Tests for consumers or for the shared component should verify the observable contract rather than implementation details:

1. A supplied `name` is visible.
2. A supplied `version` is rendered beside the name.
3. An omitted or empty `version` produces no version badge.
4. A supplied `vendor` is rendered below the name row.
5. An omitted or empty `vendor` produces no vendor row.
6. A supplied `className` reaches the outer container together with the base layout classes.
7. The component remains presentation-only and does not require network calls or providers.

## Operational And Dependency Context

In this repository, Platform Software Info is part of the `@flamingo-stack/openframe-frontend-core` upstream dependency, pinned through the package preview URL recorded for the frontend application. The component is therefore library-provided code assembled into the application at build time rather than a locally implemented feature module.

At runtime, it contributes only client-side React markup and styling classes. It has no direct NATS, API, GraphQL, authentication, storage, or deployment integration. Any software records displayed by the component are supplied by higher-level application modules.

## Maintenance Guidance

When changing Platform Software Info:

- Preserve the required `name` contract unless all consumers are migrated together.
- Keep optional metadata conditional so sparse software records remain compact.
- Prefer ODS tokens and typography classes over hard-coded visual values.
- Preserve the `className` extension point for feature-specific layout needs.
- Keep data retrieval and business rules outside this leaf component.
- Update consumer tests when changing the visible ordering or conditional behavior.

The authoritative implementation remains the linked `SoftwareInfo.tsx` source in the OpenFrame OSS Library repository.
