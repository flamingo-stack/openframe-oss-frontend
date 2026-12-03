# Features Os Type Badge Group

The Features Os Type Badge Group module provides a compact, reusable presentation layer for displaying the operating-system support associated with scripts and other multi-platform records. It accepts OS type strings, renders one icon-only badge per visible platform, and optionally replaces excess badges with a `+N more` summary.

The module is implemented in the shared OpenFrame Frontend Core artifact and is consumed by this repository's web application. Its source implementation is available in [`os-type-badge-group.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/os-type-badge-group.tsx).

## Purpose and Scope

Features Os Type Badge Group solves a focused UI problem: represent a collection of supported operating systems without displaying a text label for every item. The group is intended for dense surfaces such as script rows, cards, and table cells where platform recognition is more useful than verbose text.

The component is deliberately presentational:

- It does not fetch operating-system data.
- It does not mutate the supplied array.
- It delegates individual platform recognition and icon rendering to `OSTypeBadge`.
- It delegates loading-context detection to `useLoadingScope`.
- It does not expose click handlers, navigation, or selection state.

## Architecture Overview

Features Os Type Badge Group is a thin composition layer around shared presentation and loading primitives. The group owns layout, truncation, and empty-state behavior; the individual badge owns the mapping from an OS string to its icon and label semantics.

```mermaid
flowchart LR
    Consumer["Script or multi-OS surface"] --> Group["OSTypeBadgeGroup"]
    Group --> Loading["useLoadingScope"]
    Group --> Skeleton["MediaSkeleton.Icon"]
    Group --> Badge["OSTypeBadge"]
    Badge --> Types["OS type definitions and aliases"]
    Group --> Classes["cn class merger"]
```

### Core Component

`OSTypeBadgeGroupProps` is the module's public contract. The implementation exports the `OSTypeBadgeGroup` component as the runtime renderer, while the documented core component identity is `OSTypeBadgeGroupProps`.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `osTypes` | `string[]` | Required | OS type values to render. The underlying badge supports case-insensitive values and aliases. |
| `className` | `string` | `''` | Additional classes applied to the group container. |
| `iconSize` | `string` | `'w-5 h-5'` | CSS class controlling each badge icon and the loading placeholder size. |
| `maxDisplay` | `number` | Undefined | Maximum number of badges shown before the remaining values are summarized. |
| `loading` | `boolean` | Undefined | Explicitly requests the loading presentation. |

The group-specific default icon size is `w-5 h-5`, which differs from the individual `OSTypeBadge` prop's documented default of `w-4 h-4`. The group passes its chosen size to every child badge.

## Rendering Behavior

The render path is ordered so that loading takes precedence over all data states.

```mermaid
flowchart TD
    Start["Render group"] --> LoadingCheck{"Loading scope or loading prop?"}
    LoadingCheck -->|"Yes"| Placeholder["Render one icon skeleton"]
    LoadingCheck -->|"No"| EmptyCheck{"OS type array empty?"}
    EmptyCheck -->|"Yes"| Nothing["Render nothing"]
    EmptyCheck -->|"No"| LimitCheck{"maxDisplay exceeds available values?"}
    LimitCheck -->|"No"| AllBadges["Render all OS badges"]
    LimitCheck -->|"Yes"| LimitedBadges["Render first maxDisplay badges"]
    LimitedBadges --> More["Render +N more summary"]
```

### Loading State

When `useLoadingScope()` is truthy or the `loading` prop is enabled, the component renders a flex container containing one `MediaSkeleton.Icon`. The skeleton uses `iconSize`, allowing the placeholder to occupy approximately the same space as a platform icon.

The loading state intentionally renders one placeholder rather than one placeholder per expected OS. The implementation treats the platform list as read data and avoids implying that the exact number of platforms is known while data is loading.

### Empty State

If `osTypes` is missing or has no entries, the component returns `null`. No empty wrapper is emitted, so parent layouts do not receive an empty gap from this module.

The declared prop type is `string[]`, but the runtime guard still protects the renderer from a falsy value. A caller should nevertheless pass an array to remain within the public contract.

### Normal State

For each visible OS type, the group renders `OSTypeBadge` with:

- `iconOnly` enabled, so labels are omitted from the visible badge.
- `iconSize` forwarded from the group.
- A key made from the OS value and its array index.

The outer container uses `flex flex-wrap items-center gap-2`, merged with `className` through `cn`. This gives the badges a horizontal layout while allowing them to wrap when the available width is insufficient.

### Display Limit

When `maxDisplay` is truthy and the input contains more entries than that limit, the component slices the input to the first `maxDisplay` values. It then renders a secondary text summary containing the number of hidden entries, for example `+2 more`.

The summary is not rendered when all entries fit. Because the condition is truthiness-based, a value of `0` behaves like no limit rather than hiding every badge. Consumers should use a positive integer when limiting output.

## Data and Dependency Model

```mermaid
flowchart TD
    Input["OS type strings"] --> BadgeGroup["OSTypeBadgeGroup"]
    BadgeGroup --> Normalize["OSTypeBadge resolves case and aliases"]
    Normalize --> Definition["OSTypeDefinition"]
    Definition --> Icon["Platform icon"]
    Definition --> Label["Platform label"]
    BadgeGroup --> Layout["Flex wrapping and spacing"]
    BadgeGroup --> Overflow["Hidden-count summary"]
```

The related OS type definitions in OpenFrame Frontend Core establish the conceptual data model:

- `OSTypeValues` defines the canonical values `WINDOWS`, `MACOS`, and `LINUX`.
- `osLabels` provides the display labels `Windows`, `macOS`, and `Linux`.
- `OSTypeDefinition` associates an OS identifier and value with a label, icon, platform identifier, and aliases.

The group does not use those definitions directly in its own file. Instead, `OSTypeBadge` performs the individual OS interpretation, which keeps alias handling and icon selection centralized.

## Component Interaction

```mermaid
sequenceDiagram
    participant View as Consumer view
    participant Group as OSTypeBadgeGroup
    participant Scope as Loading scope
    participant Badge as OSTypeBadge

    View->>Group: Provide osTypes and display options
    Group->>Scope: Read loading context
    Scope-->>Group: Loading or ready
    alt Loading
        Group-->>View: Render one sized icon skeleton
    else Ready with no values
        Group-->>View: Render null
    else Ready with values
        loop Each visible OS type
            Group->>Badge: Render icon-only badge and iconSize
            Badge-->>Group: Render normalized platform icon
        end
        Group-->>View: Render flex group and optional +N summary
    end
```

## Usage Pattern

The module is appropriate when a caller has a list of platform values and wants icon-only output. The following example shows the supported shape without assuming a particular page or route:

```tsx
import { OSTypeBadgeGroup } from '@flamingo-stack/openframe-frontend-core';

export function SupportedPlatforms({ platforms }: { platforms: string[] }) {
  return (
    <OSTypeBadgeGroup
      osTypes={platforms}
      iconSize="w-4 h-4"
      maxDisplay={3}
      className="text-secondary"
    />
  );
}
```

A minimal invocation uses the group defaults:

```tsx
<OSTypeBadgeGroup osTypes={['windows', 'darwin', 'linux']} />
```

Aliases such as `darwin` and values such as `macos` are intended to be resolved by `OSTypeBadge`; callers do not need to normalize those strings before passing them to the group.

## Layout and Styling Contract

The group has three styling layers:

1. The container establishes a wrapping flex row with centered alignment and a two-unit gap.
2. `iconSize` is forwarded to every `OSTypeBadge` and to the loading skeleton.
3. `className` is merged onto the container, allowing a consuming surface to add spacing, color, or responsive behavior.

The `+N more` text uses `text-ods-text-secondary text-h6`, making it visually subordinate to the platform icons while remaining readable. The group itself does not define colors for individual OS icons; those remain the responsibility of `OSTypeBadge` and its shared platform configuration.

## Accessibility Considerations

The group has no interactive behavior and therefore does not add keyboard interaction or focus management. Individual badge semantics come from `OSTypeBadge`.

During loading, `MediaSkeleton.Icon` supplies the visual placeholder. Loading-context behavior should be tested with the application's loading-scope provider so that the component does not expose stale platform content while its surrounding surface is loading. The module does not add a visible text label for the overflow count beyond the rendered `+N more` text.

When platform identity must be conveyed to assistive technology independently of an icon, consumers should verify the accessible output of `OSTypeBadge` in the version of OpenFrame Frontend Core they use. The group intentionally requests `iconOnly`, so it should not be treated as a replacement for a separately labeled field.

## Edge Cases and Expected Outcomes

| Input or condition | Result |
| --- | --- |
| `loading` is `true` | One icon skeleton is rendered, regardless of `osTypes`. |
| Loading scope is active | Same loading result as explicit `loading`. |
| `osTypes` is an empty array | `null`; no container is rendered. |
| `osTypes` is falsy at runtime | `null` because of the defensive guard. |
| `maxDisplay` is absent | All OS values are rendered. |
| `maxDisplay` is larger than the list | All OS values are rendered and no summary appears. |
| `maxDisplay` is `0` | Treated as unset because the implementation checks truthiness. |
| More values than `maxDisplay` | The first values are rendered and the remainder appears as `+N more`. |
| Duplicate OS values | Each array entry is rendered; the key combines its value with its index. |
| Unrecognized OS value | Resolution and fallback behavior are delegated to `OSTypeBadge`. |

## Maintenance Guidance

Changes to this module should preserve the separation of responsibilities:

- Keep list slicing and overflow presentation in `OSTypeBadgeGroup`.
- Keep OS alias resolution, labels, and icon selection in `OSTypeBadge` and the shared OS type model.
- Keep loading placeholders aligned with the selected `iconSize`.
- Preserve the `null` empty state unless a consuming layout explicitly requires a placeholder.
- If the public prop contract changes, update both the interface documentation and the loading, truncation, and edge-case behavior described here.

The component is part of the `@flamingo-stack/openframe-frontend-core` dependency consumed by OpenFrame OSS Frontend. Its pinned package source is the OpenFrame OSS Library artifact version recorded for this repository; the implementation source link above is the authoritative reference for this module's current behavior.

## Related Source Components

The following source components are directly involved in the module's behavior:

- [`OSTypeBadgeProps`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/os-type-badge.tsx) defines the child badge inputs used by the group.
- [`OSTypeDefinition`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/os/types.ts) describes canonical OS metadata, icons, platform identifiers, and aliases.
- [`OSTypeValues` and `osLabels`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/types/os/types.ts) provide canonical values and human-readable labels.
- [`LoadingStatus`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/loading-scope.tsx) is part of the shared loading-scope family used by the loading infrastructure; the group itself reads loading state through `useLoadingScope`.
