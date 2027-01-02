# Device Card Compact Ui

The Device Card Compact Ui module provides a deliberately small device summary for dense layouts such as table cells. It renders an optional device name and organization as a vertically stacked pair, applies the shared class-name composition utility, and omits itself entirely when neither value contains usable data.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is used at runtime by the web application in this repository. Its implementation is defined in [`device-card-compact.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/device-card-compact.tsx).

## Purpose and Scope

Device Card Compact Ui is intended for a compact, read-only presentation of two related values:

- `deviceName`, shown as the primary value.
- `organization`, shown as the secondary value.

It is not a full device management card. It does not fetch device data, manage selection, expose action buttons, calculate device status, or navigate to a device detail view. Callers provide the already-resolved display values and may use the component's standard `div` attributes for layout and interaction concerns owned by the surrounding view.

## Architecture Overview

The module has one public props interface and one rendering function. The rendering function performs input normalization, chooses between an empty and populated render path, and composes the final container classes.

```mermaid
flowchart TD
    Caller["Table Cell or Dense Layout"] --> Props["DeviceCardCompactProps"]
    Props --> Normalize["Validate Display Values"]
    Normalize --> Decision{{"Any Usable Value?"}}
    Decision -->|"No"| Empty["Render Empty Fragment"]
    Decision -->|"Yes"| Container["Render Stacked Container"]
    Container --> Name["Primary Device Name"]
    Container --> Org["Secondary Organization"]
    Container --> Classes["Compose Classes with cn"]
```

## Public API

### Device Card Compact Props

`DeviceCardCompactProps` extends `React.HTMLAttributes<HTMLDivElement>`. This gives callers the normal attributes supported by the root `div`, including attributes such as `id`, `role`, `aria-*` values, event handlers, and an additional `className`.

| Property | Type | Required | Behavior |
| --- | --- | --- | --- |
| `deviceName` | `string \| null` | No | Primary line. Values `-` and `null` are treated as missing. |
| `organization` | `string \| null` | No | Secondary line. Values `-` and `null` are treated as missing. |
| `className` | `string` | No | Appended through the shared `cn` utility to customize the root container. |
| Other `HTMLAttributes<HTMLDivElement>` | Varies | No | Forwarded to the root container only when the component renders its populated path. |

The interface does not define a custom callback or stateful API. All output is derived from the two display values and the inherited `div` attributes.

## Rendering Behavior

### Value Validation

The implementation uses truthiness together with explicit sentinel checks. A value is considered usable when it is truthy and is not exactly one of the following strings:

- `-`
- `null`

The checks are applied independently to the device name and organization. Consequently, one valid value is enough to render the card.

The component does not trim whitespace or normalize casing. A whitespace-only string is truthy and is therefore rendered as supplied. Likewise, the sentinel checks are exact and case-sensitive.

### Empty State

When both values are missing or rejected, the component returns an empty fragment. No wrapper element, forwarded attribute, spacing, or minimum height is emitted. This is useful when a table cell should remain visually empty rather than show a placeholder card.

### Populated State

When at least one value is usable, the component renders a `div` with the following base layout classes:

- `flex`: establishes a flex layout.
- `min-h-[60px]`: reserves a compact minimum vertical height.
- `flex-col`: stacks the two possible values vertically.
- `justify-center`: vertically centers the stack within the minimum height.
- `gap-1`: adds a small gap between visible lines.
- `py-2`: adds vertical padding.

The caller's `className` is composed with these classes through `cn`, allowing contextual styling while retaining the component's compact layout contract unless the caller deliberately overrides it.

## Data Flow

```mermaid
flowchart LR
    DeviceRecord["Resolved Device Record"] --> DeviceValue["deviceName"]
    DeviceRecord --> OrganizationValue["organization"]
    DeviceValue --> NameCheck["Truthiness and Sentinel Check"]
    OrganizationValue --> OrgCheck["Truthiness and Sentinel Check"]
    NameCheck --> NameLine["Primary Truncated Line"]
    OrgCheck --> OrgLine["Secondary Truncated Line"]
    NameCheck --> RenderGate["Render Gate"]
    OrgCheck --> RenderGate
    RenderGate -->|"No usable values"| NoMarkup["Empty Fragment"]
    RenderGate -->|"At least one usable value"| Card["Compact Device Summary"]
```

The component is therefore presentation-only. Data loading, record selection, fallback policy, and device-to-organization mapping must happen before the component is called.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Parent View
    participant Card as DeviceCardCompact
    participant Utility as cn Utility
    Parent->>Card: Provide deviceName, organization, and div attributes
    Card->>Card: Evaluate each value independently
    alt Both values are missing
        Card-->>Parent: Return empty fragment
    else At least one value is usable
        Card->>Utility: Compose base classes with className
        Utility-->>Card: Return merged class string
        Card-->>Parent: Render stacked summary
    end
```

No child component is created for either text line. The name and organization are rendered directly as `span` elements, so there is no additional component lifecycle or event boundary inside the card.

## Visual Structure

The populated output has this logical structure:

```text
DeviceCardCompact root div
├── Device name span, when deviceName is usable
└── Organization span, when organization is usable
```

The device name uses the primary text token and the organization uses the secondary text token. Both lines use the `text-h6` typography class and `truncate` behavior. The full value is also assigned to the corresponding element's `title`, allowing the browser's native tooltip to expose content that is visually clipped.

## Process Flow

```mermaid
flowchart TD
    Start["Receive Props"] --> CheckName{{"Valid Device Name?"}}
    Start --> CheckOrg{{"Valid Organization?"}}
    CheckName --> NamePresent["Include Name Line"]
    CheckName --> NameAbsent["Omit Name Line"]
    CheckOrg --> OrgPresent["Include Organization Line"]
    CheckOrg --> OrgAbsent["Omit Organization Line"]
    NamePresent --> Combine["Evaluate Combined Output"]
    NameAbsent --> Combine
    OrgPresent --> Combine
    OrgAbsent --> Combine
    Combine --> AnyValue{{"At Least One Line?"}}
    AnyValue -->|"No"| EmptyResult["Return Empty Fragment"]
    AnyValue -->|"Yes"| RootResult["Render Root Container"]
```

## Usage Pattern

A caller can provide only the values that are available. The component handles each line independently.

```tsx
<DeviceCardCompact
  deviceName={device.name}
  organization={device.organizationName}
  className="w-full"
  data-testid="device-summary"
/>
```

The root attributes in this example are forwarded only when at least one display value is usable. If both values are absent or equal to a rejected sentinel, the `data-testid` and `className` do not produce markup because the component returns the empty fragment path.

## Layout and Styling Contract

The component's styling contract is intentionally narrow:

1. The root is a vertically centered, padded flex container.
2. The minimum height is 60 pixels through `min-h-[60px]`.
3. Visible values are separated by a small gap.
4. Long values are truncated rather than allowed to expand the cell.
5. The device name is visually primary.
6. The organization is visually secondary.

Because the root accepts `HTMLAttributes<HTMLDivElement>`, a parent may add layout classes or semantic attributes. Any override should preserve enough width for the `truncate` utility to have an effect; truncation requires a constrained layout context.

## Accessibility and Interaction Considerations

The component has no interactive behavior and does not add a custom accessible name or role. Its accessibility characteristics come from the surrounding table or layout and from the text it renders.

- The visible device name and organization remain ordinary text, which supports normal text selection and assistive technology reading.
- The `title` attribute exposes the complete value when CSS truncation clips the visible text.
- Callers that make the surrounding card interactive must supply the appropriate semantics and keyboard behavior on the parent or choose an interactive wrapper.
- Callers should avoid adding interactive roles to the non-interactive root without also providing the required keyboard and state behavior.
- If a table column needs a meaningful announcement when both values are absent, the parent should provide that context because this component emits no fallback text.

## Edge Cases

| Input | Result |
| --- | --- |
| Both props omitted | Empty fragment |
| Both props are `null` | Empty fragment |
| Both props are `-` | Empty fragment |
| Both props are the string `null` | Empty fragment |
| Valid `deviceName`, missing `organization` | One primary line |
| Missing `deviceName`, valid `organization` | One secondary-styled line |
| Both props valid | Two stacked lines |
| Empty string | Treated as missing because it is falsy |
| Whitespace-only string | Rendered because it is truthy and does not match a sentinel |
| Other non-string runtime value | Outside the declared TypeScript contract; callers should provide strings or `null` |

## Dependencies and Boundaries

The module has one direct implementation dependency:

- `cn` from `../../utils/cn`, used to combine the fixed layout classes with the caller-provided `className`.

React supplies the type used by `DeviceCardCompactProps` and the JSX rendering model. The component does not depend on device hooks, NATS transport, organization APIs, or application state. Those concerns belong to the consuming feature and are intentionally outside this module's boundary.

At the package level, the component is part of `@flamingo-stack/openframe-frontend-core`. The frontend application consumes that library artifact rather than defining the component locally.

## Maintenance Guidance

When changing this module, preserve the following invariants unless the intended API contract changes:

- Keep the sentinel behavior explicit so placeholder values do not appear as real data.
- Keep the empty fragment behavior for records with no displayable values.
- Preserve independent rendering of the two fields.
- Retain truncation and the `title` attribute for long values.
- Treat inherited `div` attributes consistently with the populated render path.
- Keep device name and organization visually distinct through their primary and secondary text classes.

Changes to the prop shape, sentinel policy, layout height, or empty-state behavior can affect table alignment and consumers that rely on the component producing no markup for incomplete device records.

## Source Reference

The implementation and public props interface are maintained in the OpenFrame OSS Library:

- [`device-card-compact.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/device-card-compact.tsx)
