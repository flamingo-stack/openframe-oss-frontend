# Features Os Type Badge

The Features Os Type Badge module provides a small, reusable React presentation layer for operating-system values. It converts raw OS strings into a normalized icon and human-readable label, while supporting icon-only, label-only, loading, and inline accessory variants.

The module is implemented in the shared OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` package. The implementation source is [os-type-badge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/os-type-badge.tsx).

## Purpose and Scope

Features Os Type Badge has three related exports:

- `OSTypeBadge` renders an operating-system icon, label, or both.
- `OSTypeIcon` is a convenience wrapper that requests the icon-only presentation.
- `OSTypeLabel` is a convenience wrapper that requests the label-only presentation.

The module deliberately keeps OS interpretation outside the visual component. `normalizeOSType`, `getOSIcon`, and `getOSLabel` from the shared OS utilities perform recognition and presentation lookup. This lets callers provide values such as `windows`, `Darwin`, or version-bearing values without duplicating alias handling in each screen.

## Architecture Overview

Features Os Type Badge is a presentation boundary between application data and shared OS metadata. The application supplies an optional string; the badge asks the shared utility layer to normalize and describe it; the result is rendered with shared loading and class-name helpers.

```mermaid
flowchart LR
    App["OpenFrame web application"] --> Badge["Features Os Type Badge"]
    Badge --> OsUtils["Shared OS utilities"]
    OsUtils --> OsTypes["OS definitions and labels"]
    Badge --> Loading["Loading scope and skeletons"]
    Badge --> Styling["Shared class-name utility"]
```

### Package Boundary

The module is not implemented as application-local business logic. It is assembled from the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library. The frontend repository consumes that package at the generated pinned preview version `0.0.977`; the badge's source remains owned by the library repository.

```mermaid
flowchart TD
    Library["OpenFrame OSS Library"] --> Artifact["openframe-frontend-core package"]
    Artifact --> Consumer["OpenFrame OSS Frontend web app"]
    Consumer --> Surface["OS-aware UI surface"]
```

## Core Types and Exports

### `OSTypeBadgeProps`

`OSTypeBadgeProps` defines the configurable surface of the primary component:

| Property | Type | Default | Purpose |
|---|---|---:|---|
| `osType` | `string` | `undefined` | Raw, optionally aliased OS value to display. |
| `className` | `string` | `''` | Additional classes applied to the relevant rendered element. |
| `iconOnly` | `boolean` | `false` | Requests an icon without the text label. |
| `iconSize` | `string` | `w-4 h-4` | Classes controlling the icon dimensions. |
| `labelOnly` | `boolean` | `false` | Requests a label without an icon. |
| `iconColor` | `string` | `var(--color-text-secondary)` | Color passed to the OS icon in the combined presentation. |
| `rightIcon` | `React.ReactNode` | `null` | Optional content rendered after the label in the combined presentation. |

`iconOnly` and `labelOnly` are presentation modes. Callers should normally select one rather than relying on both simultaneously; the implementation checks icon-only first for recognized icons and then handles label-only rendering.

### `OSTypeLabel`

`OSTypeLabel` accepts `osType` and `className`, then delegates to `OSTypeBadge` with `labelOnly` enabled. It is useful when a table or compact row needs the normalized display text but not the visual OS glyph.

### `OSTypeIcon`

`OSTypeIcon` accepts `osType`, `size`, and `className`, then delegates to `OSTypeBadge` with `iconOnly` enabled. Its `size` property maps to the badge's `iconSize` property, making icon sizing explicit at the call site.

## Rendering and Data Flow

The rendering path is deterministic once the optional input and loading scope are known.

```mermaid
flowchart TD
    Start["Receive OSTypeBadge props"] --> LoadingCheck{"Loading scope and no OS value?"}
    LoadingCheck -->|"Yes"| ModeSkeleton["Render mode-specific skeleton"]
    LoadingCheck -->|"No"| ValueCheck{"OS value present?"}
    ValueCheck -->|"No"| EmptyMode["Render Unknown, or render nothing"]
    ValueCheck -->|"Yes"| Normalize["Normalize OS value"]
    Normalize --> KnownCheck{"Recognized OS?"}
    KnownCheck -->|"No and combined mode"| Hidden["Render nothing"]
    KnownCheck -->|"Yes, or label mode"| Resolve["Resolve label and icon"]
    Resolve --> Presentation{"Requested presentation mode"}
    Presentation -->|"Icon only"| Icon["Render OS icon"]
    Presentation -->|"Label only"| Label["Render OS label"]
    Presentation -->|"Combined"| Combined["Render icon, label, and optional right icon"]
```

### Input Normalization

`normalizeOSType` lowercases and trims the input before checking the configured OS definitions. It first checks exact aliases and word-boundary matches, which prevents a short alias from incorrectly matching a different operating system. It then performs a partial-match fallback for values that contain version strings, such as a macOS value with a release number.

This behavior makes the badge tolerant of values originating from different device platforms or inventory sources. Unknown values are not converted into a guessed OS definition.

### Label and Icon Resolution

After normalization, `getOSLabel` resolves a known OS identifier through the shared label map. If normalization fails, it returns the original input as a fallback label. `getOSIcon` returns the icon associated with the normalized definition or `undefined` when no definition is available.

The combined badge only renders after a successful normalization. This protects the icon-and-label presentation from displaying an unsupported value as if it were a known operating system. Label-only mode is more permissive and can display the utility's fallback text.

## Presentation Modes

### Combined Badge

The default mode renders a flex container with a small gap, the OS icon when one is available, the resolved label, and optional `rightIcon` content. The icon receives `iconSize` and `iconColor`; the surrounding container receives the default text styling and caller-supplied classes.

This mode is appropriate for device rows, details panels, and other contexts where the icon provides quick recognition while the label preserves clarity.

### Icon-Only Mode

When `iconOnly` is enabled and the OS is recognized, the component returns the resolved icon directly. The icon receives the requested size, a secondary text color class, and the caller's classes.

If the value is missing or unrecognized, no icon is fabricated. This makes icon-only mode suitable for dense tables where an absent icon should not imply a platform.

### Label-Only Mode

When `labelOnly` is enabled, the component returns a span containing the resolved label. A missing value is displayed as `Unknown`, and an unrecognized non-empty value is preserved by `getOSLabel` rather than silently discarded.

This mode is useful for accessible text, narrow layouts, filters, or interfaces where OS identity is useful but an icon would add visual noise.

## Loading Behavior

The component uses `useLoadingScope` to distinguish an absent value that is still being loaded from an absent value that is genuinely unavailable. When the loading scope is active and `osType` is missing, it renders a layout-preserving skeleton:

- Icon-only mode renders `UnifiedSkeleton` at `iconSize`.
- Label-only mode renders `TextLineSkeleton` as a span with an approximate label width.
- Combined mode renders an icon skeleton and a text-line skeleton inside the same flex arrangement as the loaded badge.

The skeleton helpers are supplied by the shared loading system. `UnifiedSkeleton` is decorative by default, while `TextLineSkeleton` reserves text-shaped space. This prevents a device list or detail view from shifting when the OS value arrives.

Outside a loading scope, a missing value is handled as data rather than loading state. Label-only mode shows `Unknown`; the other modes render nothing. Consumers should therefore establish the loading scope around the surrounding region when data is expected asynchronously.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as "UI view"
    participant Badge as "OSTypeBadge"
    participant Scope as "Loading scope"
    participant Utils as "OS utilities"
    participant Output as "Rendered badge"
    View->>Badge: Provide osType and presentation props
    Badge->>Scope: Read loading state
    alt Value is still loading
        Scope-->>Badge: Loading and no osType
        Badge-->>Output: Render matching skeleton geometry
    else Value is available
        Badge->>Utils: Normalize OS value
        Utils-->>Badge: OS identifier or no match
        Badge->>Utils: Resolve label and icon
        Utils-->>Badge: Label and optional icon component
        Badge-->>Output: Render selected presentation
    end
```

## Styling and Accessibility Considerations

The module uses `cn` to merge default and caller-provided classes. This keeps visual concerns composable without requiring a separate style API. Icon dimensions are class-driven, so applications can select sizes that fit their table or card layout.

The component is informational rather than interactive. It does not create links, buttons, event handlers, or network requests. `rightIcon` is rendered as supplied and should remain decorative or independently accessible according to the caller's intent.

Loading skeletons are hidden from assistive technology by the shared skeleton primitives unless an explicit loading label is supplied by a higher-level loading container. The actual OS label is rendered as text in label and combined modes, so consumers do not need to derive accessible names from the icon.

## Operational Characteristics

- **Inputs:** An optional OS string and visual presentation options.
- **Outputs:** React elements for a combined badge, icon, label, or loading placeholder.
- **State:** No local state and no persistent state.
- **I/O:** No direct API, storage, or event-bus access.
- **Normalization:** Case-insensitive, whitespace-tolerant, alias-aware, with version-string fallback matching.
- **Unknown handling:** No icon is rendered for an unknown combined or icon-only value; label-only mode preserves a useful text fallback.
- **Dependency ownership:** OS definitions, labels, icons, skeleton primitives, loading scope, and class merging are provided by OpenFrame Frontend Core.

## Usage Guidance

Use the primary component when a screen needs control over icon, label, size, color, or trailing content. Prefer the wrapper exports when the intent is unambiguously icon-only or label-only.

```tsx
<OSTypeBadge osType="windows" />
<OSTypeIcon osType="Darwin" size="w-5 h-5" />
<OSTypeLabel osType="Ubuntu" />
```

For asynchronous device data, place the badge within the surrounding loading scope and pass the eventual OS value unchanged. Avoid normalizing the value in each caller; doing so can create inconsistent alias behavior and duplicate the rules already centralized in the shared OS utilities.

## Related Shared Components

The module directly composes these verified OpenFrame Frontend Core components and utilities:

- [`normalizeOSType`, `getOSIcon`, and `getOSLabel`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/os-utils.ts) provide OS recognition and display metadata.
- [`UnifiedSkeleton` and `TextLineSkeleton`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/loading/unified-skeleton.tsx) provide layout-preserving loading placeholders.
- [`useLoadingScope`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/loading-scope.tsx) identifies whether missing OS data represents an active loading state.
- [`getOSPlatformId` and `getOSTypeDefinition`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/os-utils.ts) are related OS utility APIs for callers that need structured platform metadata rather than this module's rendered output.
