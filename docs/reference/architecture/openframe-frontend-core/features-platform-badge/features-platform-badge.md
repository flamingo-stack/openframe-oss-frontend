# Features Platform Badge

The Features Platform Badge module provides a compact, reusable visual representation of a platform. It combines a platform mark, a platform-specific color treatment, and an optional display label. While platform data is unavailable, it preserves the badge footprint with a size-aware skeleton so surrounding layouts do not shift during loading.

The module is implemented by `PlatformBadge` in the shared OpenFrame frontend core library and is consumed at runtime by the frontend application.

Source implementation: [platform-badge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/platform-badge.tsx)

## Module Scope

The module contains one exported component and one internal skeleton component:

- `PlatformBadge` is the public component. It chooses between the loaded badge, a skeleton, and an empty result.
- `PlatformBadgeSkeleton` is an internal presentation helper used for explicit loading and loading-scope loading.

The component does not fetch platform data, manage platform state, or navigate. The caller supplies the platform record and controls the optional explicit loading state.

## Architecture Overview

`PlatformBadge` is a presentation boundary between application data and shared platform identity primitives. It translates a small platform record into a styled chip, delegates mark rendering to the icon-loading system, and delegates color selection to the platform identity system.

```mermaid
flowchart TD
    Consumer["Frontend Consumer"] --> Badge["PlatformBadge"]
    Badge --> Decision{{"Platform Available?"}}
    Decision -->|"No, loading"| Scope["Loading Scope or Explicit Loading"]
    Scope --> Skeleton["PlatformBadgeSkeleton"]
    Decision -->|"Yes"| Identity["getPlatformBrandClasses"]
    Decision -->|"Yes"| Mark["PlatformMark"]
    Identity --> Chip["Styled Badge Chip"]
    Mark --> Chip
    Skeleton --> Layout["Stable Loading Footprint"]
```

### Runtime Dependencies

| Dependency | Role in Features Platform Badge |
| --- | --- |
| `cn` | Merges conditional and caller-provided utility classes. |
| `getPlatformBrandClasses` | Resolves platform identity into accent text, soft background, and soft border classes. |
| `PlatformMark` | Resolves and renders the platform-specific icon. |
| `UnifiedSkeleton` | Renders the loading placeholder with the same general shape as the badge. |
| `useLoadingScope` | Detects a surrounding loading scope when no platform record has been supplied. |

The dependencies are imported from `@flamingo-stack/openframe-frontend-core`, which this application consumes as the pinned preview artifact recorded in the repository ecosystem metadata.

## Component API

`PlatformBadge` accepts the following properties:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `platform` | `{ id: string; name: string; display_name: string } \| null` | `undefined` | Platform data used to select the mark, colors, and label. |
| `size` | `'xs' \| 'sm' \| 'md'` | `'sm'` | Controls chip padding, icon dimensions, text styling, and skeleton dimensions. |
| `showLabel` | `boolean` | `true` | When true, renders `display_name`, falling back to `name` when the display name is empty. |
| `className` | `string` | `undefined` | Additional utility classes applied to either the loaded badge or its skeleton. |
| `loading` | `boolean` | `undefined` | Forces the skeleton regardless of whether a platform record is present. |

The platform object is intentionally small. The component uses `name` as the identity key for color and mark resolution, while `display_name` is the preferred human-readable label.

## Rendering States

The component has three observable outcomes, selected in this order:

1. **Loading:** If `loading` is true, the component renders `PlatformBadgeSkeleton`.
2. **Loading scope without a record:** If `useLoadingScope()` is true and `platform` is absent, the component also renders the skeleton. This supports pages that know their own platform through context while a record-specific platform is still being read.
3. **No platform and not loading:** If no platform is supplied outside a loading condition, the component returns `null` and renders nothing.
4. **Loaded:** If a platform is supplied, the component renders the styled badge, even when a loading scope is active.

This ordering prevents an absent platform from appearing as a blank chip while data is loading, but it does not hide a known platform merely because the surrounding page is still in a loading scope.

```mermaid
flowchart TD
    Start["Render PlatformBadge"] --> Explicit{{"Explicit loading?"}}
    Explicit -->|"Yes"| Skeleton["Render Skeleton"]
    Explicit -->|"No"| Scope{{"Loading scope and no platform?"}}
    Scope -->|"Yes"| Skeleton
    Scope -->|"No"| Present{{"Platform present?"}}
    Present -->|"No"| Empty["Render Nothing"]
    Present -->|"Yes"| Loaded["Render Platform Chip"]
```

## Loaded Badge Composition

The loaded state uses an inline-flex, rounded frame with a border. Its visual treatment is assembled from four sources:

- `PLATFORM_BADGE_FRAME_CLASS` establishes the common chip frame: inline layout, vertical alignment, rounded corners, and a border.
- `sizeClasses[size].container` controls the gap and horizontal and vertical padding.
- `getPlatformBrandClasses(platform.name)` supplies the soft accent background, soft accent border, and full-strength accent text classes.
- `PlatformMark` renders the icon using the platform name and receives the size-specific icon class.

The label is rendered only when `showLabel` is true. Its value is `platform.display_name || platform.name`, so a missing or empty display name does not produce an unlabeled chip when labels are enabled.

```mermaid
flowchart LR
    Record["Platform Record"] --> Name["platform.name"]
    Record --> Display["display_name or name"]
    Name --> Colors["Platform Brand Classes"]
    Name --> Icon["Platform Mark"]
    Colors --> Frame["Rounded Chip Frame"]
    Icon --> Frame
    Display --> Frame
    Size["size"] --> Frame
```

### Size Configuration

| Size | Icon | Container treatment | Skeleton with label | Skeleton icon only |
| --- | --- | --- | --- | --- |
| `xs` | `h-3 w-3` | Smallest gap and padding | `w-20` | Width based on a 0.75rem icon plus padding and border |
| `sm` | `h-4 w-4` | Default compact chip spacing | `w-24` | Width based on a 1rem icon plus padding and border |
| `md` | `h-5 w-5` | Largest supported chip spacing | `w-28` | Width based on a 1.25rem icon plus padding and border |

All loaded labels use the `text-h6` class, and the badge text uses `font-body font-medium` in addition to the size-specific text class.

## Loading Behavior

The loading implementation is designed to avoid layout movement:

- The skeleton uses `UnifiedSkeleton` with `as="span"` and an inline-block presentation.
- The skeleton is rounded to match the badge's pill shape.
- Its height is calculated from the larger of the icon or label line height, plus vertical padding and the border.
- When `showLabel` is true, the skeleton uses a fixed representative width for the selected size.
- When `showLabel` is false, the skeleton uses an icon-only width calculated from the selected icon size and the chip's horizontal padding.
- `className` is forwarded to the skeleton, allowing callers to position or extend the loading placeholder consistently with the loaded badge.

`UnifiedSkeleton` marks the placeholder as hidden from assistive technology by default. The surrounding loading region is responsible for communicating loading status when one is present, rather than each decorative skeleton announcing itself independently.

### Loading Scope Semantics

`useLoadingScope()` returns a boolean from the shared loading-scope context. `PlatformBadge` uses it only when the `platform` prop is absent:

- A known `platform` is rendered immediately, including inside a loading scope.
- An absent `platform` inside a loading scope is treated as pending data and renders a skeleton.
- An absent `platform` outside a loading scope is treated as “not applicable” and renders nothing unless `loading` is explicitly set.

This distinction lets a page show its known platform identity while related records are still loading, without displaying an empty or misleading badge for records whose platform is not yet known.

## Data And Styling Flow

No network request or transformation layer exists inside this module. The data flow is local and synchronous after the component receives its props.

```mermaid
sequenceDiagram
    participant Consumer as Frontend Consumer
    participant Badge as PlatformBadge
    participant Scope as Loading Scope
    participant Brand as Platform Identity
    participant Icons as Icon Loading
    participant Skeleton as Unified Skeleton
    Consumer->>Badge: Provide platform, size, and loading props
    Badge->>Scope: Read loading-scope state
    alt Loading or missing platform in scope
        Badge->>Skeleton: Render size-aware placeholder
        Skeleton-->>Consumer: Return stable loading footprint
    else Platform is available
        Badge->>Brand: Resolve classes from platform name
        Badge->>Icons: Resolve mark from platform name
        Brand-->>Badge: Return accent classes
        Icons-->>Badge: Return platform mark
        Badge-->>Consumer: Return styled chip and optional label
    end
```

## Usage Guidance

Use the component when a platform identity should be recognizable in a compact row, card, table, or detail surface. Recommended practices include:

- Pass a stable platform `name` that is understood by the shared platform identity and icon registries.
- Pass `loading={true}` when the caller explicitly knows that platform data is pending but cannot use a loading scope.
- Keep `showLabel={false}` for dense layouts where the mark alone is sufficient and the surrounding context already names the platform.
- Keep the same `size` and `showLabel` values between loaded and loading states so the skeleton represents the final badge shape accurately.
- Allow the component to return `null` when the record genuinely has no platform; do not manufacture a placeholder platform object.

## Accessibility And Interaction

`PlatformBadge` is a non-interactive `div`; it does not expose button, link, or selection behavior. Consumers should provide surrounding context if the platform identity is meaningful to the user but the visual mark or abbreviated label is insufficient.

The platform mark receives the size-specific icon class and the platform name. The label is visible text when enabled. The loading placeholder is decorative by default through `UnifiedSkeleton`, so loading announcements should be supplied by the page-level loading region rather than by duplicating announcements on the badge.

## Error And Edge-Case Behavior

- **`platform` is `null` or omitted:** The component renders a skeleton only during explicit loading or an active loading scope; otherwise it renders nothing.
- **`display_name` is empty:** The component falls back to `name` when labels are enabled.
- **Unknown platform name:** Brand-class and icon resolution are delegated to shared registries. This module does not define a local fallback map or catch registry errors.
- **Unsupported size:** The public TypeScript type limits callers to `xs`, `sm`, and `md`; normal TypeScript consumers therefore cannot pass an unsupported size without bypassing type checking.
- **Custom classes:** `cn` merges caller classes with module classes. The final appearance follows the utility-class merge behavior used by the shared frontend core library.

## Maintenance Notes

When changing this module, preserve the relationship between the loaded badge and its skeleton:

1. Update both the loaded size classes and skeleton size classes when changing icon size or padding.
2. Keep platform color selection centralized in `getPlatformBrandClasses` rather than adding a second platform-to-color map.
3. Keep icon selection centralized in `PlatformMark` so platform marks remain consistent across the application.
4. Retain the loading-scope rule that a known platform wins over contextual loading.
5. Preserve the empty-result behavior for genuinely platform-less records.

The module is deliberately small because platform identity, icon loading, utility-class merging, and loading accessibility are shared concerns. Changes to those behaviors should be made in their shared dependencies when the behavior is intended to apply beyond the Features Platform Badge module.

## Summary

Features Platform Badge is a focused presentation component for platform identity. It renders a responsive platform mark and optional label with brand-derived styling, returns no UI when a platform is not applicable, and supplies a size-matched skeleton while platform information is pending. Its behavior is deterministic from props and loading context, with all platform-specific identity knowledge delegated to shared frontend-core services.
