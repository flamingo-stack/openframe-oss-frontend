# Features Platform Filter

The Features Platform Filter module provides a controlled, reusable button group for selecting a platform. It always exposes an **All Platforms** option and can render additional platform options from caller-provided configuration. The component reports selection changes through a callback rather than maintaining filter state internally.

The implementation is supplied by the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications in this repository. Its source is [platform-filter.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/platform-filter.tsx).

## Purpose And Scope

Features Platform Filter is a presentation and interaction component for platform-level filtering. It is responsible for:

- Rendering the canonical **All Platforms** choice.
- Rendering one button for each supplied platform configuration.
- Indicating the current selection with the accent button variant.
- Optionally displaying a small platform icon for each configured platform.
- Forwarding user selections to the parent through `onPlatformChange`.
- Applying a caller-provided class name and supported button size.

It does not fetch platform data, apply filtering to a collection, update a URL, or persist the selected value. Those responsibilities remain with the consuming feature.

## Architecture Overview

The module has one public component and one public props interface. The component composes a shared button primitive and the platform icon resolver. Platform metadata is passed in by the caller as an array of `PlatformConfig` values.

```mermaid
flowchart LR
    Caller["Consuming Feature"] --> Props["PlatformFilterComponentProps"]
    Props --> Filter["PlatformFilterComponent"]
    Filter --> All["All Platforms Button"]
    Filter --> Options["Configured Platform Buttons"]
    Filter --> Icons["Small Platform Icon Resolver"]
    Filter --> Button["Shared Button Primitive"]
    All --> Callback["onPlatformChange('all')"]
    Options --> Callback
```

### Component Responsibilities

| Component | Responsibility |
| --- | --- |
| `PlatformFilterComponent` | Renders the filter controls and translates button clicks into platform values. |
| `PlatformFilterComponentProps` | Defines the controlled value, callback, platform options, and visual configuration. |
| `PlatformConfig` | Supplies the value and display label for each platform option. |
| `getSmallPlatformIcon` | Resolves the optional icon associated with a platform value. |
| `Button` | Supplies the shared button behavior, variants, sizes, and optional leading icon slot. |

## Public API

### `PlatformFilterComponentProps`

The props interface is the component's integration contract.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `selectedPlatform` | `string` | Required | Current selected platform value. The special value `all` selects **All Platforms**. |
| `onPlatformChange` | `(platform: string) => void` | Required | Callback invoked after a filter button is activated. |
| `platforms` | `PlatformConfig[]` | `[]` at runtime | Platform options to render after **All Platforms**. Each option supplies a `value` and `label`. |
| `className` | `string` | `''` | Additional classes appended to the wrapping flex container. |
| `showIcons` | `boolean` | `true` | Determines whether configured platform buttons receive a small leading icon. |
| `size` | `'small-legacy' \| 'default'` | `'small-legacy'` | Button size passed to every rendered option, including **All Platforms**. |

The interface requires `platforms` at the type level even though the implementation also defaults a missing runtime value to an empty array. Consumers should provide an array explicitly when using strict TypeScript settings.

## Rendering Model

The component renders a wrapping `div` with flex-wrap behavior and a gap between controls. It then renders:

1. One **All Platforms** button.
2. One button for every entry in `platforms`, in array order.

Each configured platform button uses `platform.value` as its React key and `platform.label` as its visible label. The implementation applies the `text-h3` class to all buttons.

```mermaid
flowchart TD
    Start["Render Component"] --> Container["Create Wrapping Flex Container"]
    Container --> AllButton["Render All Platforms Button"]
    AllButton --> HasPlatforms{"Configured Platforms?"}
    HasPlatforms -->|"No"| Finish["Return Filter Controls"]
    HasPlatforms -->|"Yes"| Next["Read Next Platform Config"]
    Next --> PlatformButton["Render Platform Button"]
    PlatformButton --> More{"More Platforms?"}
    More -->|"Yes"| Next
    More -->|"No"| Finish
```

## Selection State And Event Flow

Features Platform Filter is controlled. The parent owns `selectedPlatform`, and the component derives each button's visual variant from that value:

- The **All Platforms** button is accented when `selectedPlatform === 'all'`.
- A configured platform button is accented when `selectedPlatform === platform.value`.
- All other buttons use the outline variant.

Clicking a button does not mutate local state. Instead, the component invokes `onPlatformChange` with either `all` or the selected platform's configured value. The parent should update its state and pass the new value back through `selectedPlatform`.

```mermaid
sequenceDiagram
    participant User
    participant Filter as "PlatformFilterComponent"
    participant Parent as "Consuming Feature"
    participant Data as "Filtered Data View"
    User->>Filter: Activate a platform button
    Filter->>Parent: onPlatformChange(platform value)
    Parent->>Parent: Update selectedPlatform
    Parent->>Filter: Re-render with selectedPlatform
    Parent->>Data: Apply platform selection
    Data-->>User: Display matching results
```

## Platform Option Semantics

The component treats platform values as opaque strings. It does not normalize, validate, sort, or deduplicate them.

Consumers should therefore ensure that:

- Every `platform.value` is stable and unique within the supplied array.
- `platform.label` is suitable for direct display.
- The value used for the all-platform state is exactly `all`.
- The parent uses the same platform value when applying its data filter.
- Platform configurations are available before rendering if the filter should show options immediately.

Because the component preserves array order, the caller controls the order in which platform buttons appear.

## Icon Behavior

When `showIcons` is `true`, each configured platform button receives the result of `getSmallPlatformIcon(platform.value)` through the button's leading icon slot. The **All Platforms** button does not receive a platform icon.

When `showIcons` is `false`, configured platform buttons receive no leading icon. This setting changes presentation only; it does not change selection values or callback behavior.

## Styling And Layout

The outer container uses a wrapping flex layout with centered alignment and a fixed gap between controls. This allows platform options to move to additional lines when the available width is limited.

The optional `className` is appended to the container's default classes, allowing a consuming feature to add layout or spacing behavior without replacing the component's base layout.

All buttons receive the `text-h3` class. The `size` prop is passed uniformly to the all-platform button and every configured platform button, so mixed button sizes are not produced by this component.

## Typical Integration Pattern

A consuming feature should keep the selected value in its own state, pass platform configuration into the component, and use the callback to update that state and refresh or derive the displayed data.

```tsx
const [selectedPlatform, setSelectedPlatform] = useState('all');

<PlatformFilterComponent
  selectedPlatform={selectedPlatform}
  onPlatformChange={setSelectedPlatform}
  platforms={platforms}
  showIcons
  size="default"
/>
```

The example demonstrates the state ownership contract. The actual data-fetching or client-side filtering strategy belongs to the consuming feature and is not implemented by Features Platform Filter.

## Interaction Invariants

The following behaviors are stable parts of the module contract:

1. **All Platforms is always rendered.** It is present even when `platforms` is empty.
2. **Selection is externally controlled.** The component does not store the active selection.
3. **The all-platform sentinel is fixed.** Clicking the first button emits `all`.
4. **Configured values are emitted unchanged.** Clicking a platform emits its `value` string.
5. **Only one visual selection is expected.** The parent should provide a value that matches either `all` or one configured platform value.
6. **The option list is data-driven.** Adding or removing entries in `platforms` changes the rendered buttons without changing the component implementation.

## Accessibility And Interaction Notes

Each control is rendered as a button with `type="button"`, so activating a filter does not submit an enclosing form. The visible platform label is used as the button content, while the shared button primitive supplies the underlying interaction and focus behavior.

The component does not expose a separate loading, disabled, or error prop. If those states are required, the consuming feature must provide them through a surrounding UI or use an alternate control appropriate to that feature.

## Failure Modes And Edge Cases

| Situation | Result |
| --- | --- |
| `platforms` is empty | Only **All Platforms** is rendered. |
| `selectedPlatform` is not `all` and matches no option | All buttons render in the outline variant. |
| Duplicate platform values are supplied | React keys and visual selection may be ambiguous; callers should provide unique values. |
| A platform value has no recognized icon | The icon resolver determines the fallback behavior; selection still works because icons are optional presentation. |
| The callback does not update parent state | The clicked option emits its value, but the active accent state does not change on the next render. |
| The list changes while rendered | The component follows the latest `platforms` array and preserves the current selected value supplied by the parent. |

## Data And Dependency Flow

No network or persistence boundary exists inside this module. Data enters as props, presentation is composed from shared UI and platform utilities, and user intent exits through the callback.

```mermaid
flowchart TD
    Config["Platform Configurations"] --> Props["Component Props"]
    Selected["Parent Selection State"] --> Props
    Props --> Render["Render Filter Buttons"]
    Render --> Icon["Resolve Optional Platform Icon"]
    Render --> View["Visible Button Group"]
    View --> Event["User Activation"]
    Event --> Callback["Emit Platform Value"]
    Callback --> State["Parent Updates Selection"]
    State --> Selected
```

## Testing Considerations

Tests for an integration using Features Platform Filter should verify the controlled behavior rather than internal state. Useful cases include:

- **All Platforms rendering:** the all-platform control is present with an empty platform list.
- **Option rendering:** every supplied platform label appears once and follows input order.
- **Selected styling:** `all` accents the all-platform control, while a configured value accents its matching control.
- **Callback values:** activating the all-platform control emits `all`; activating a configured option emits its exact `value`.
- **Icon toggle:** icons are requested for configured options when `showIcons` is enabled and omitted when disabled.
- **Size propagation:** the selected size is applied consistently to all controls.
- **Controlled update:** changing the parent-provided `selectedPlatform` changes the highlighted control without requiring remounting.

## Maintenance Guidance

When extending this module, preserve the separation between presentation and filtering logic. New behavior should generally be expressed through props or the existing callback rather than by introducing internal selection state.

Changes to platform values should be coordinated with the parent data-filtering logic and the platform configuration source. Changes to icon behavior should remain compatible with values that do not have a dedicated icon. Changes to button variants, sizes, or layout should account for both the all-platform control and dynamically rendered platform options.

## Source Reference

- [Features Platform Filter source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/platform-filter.tsx) — shared implementation of `PlatformFilterComponent` and `PlatformFilterComponentProps`.
