# Icon Rendering

The Icon Rendering module provides the brand-aware icon lookup and rendering helpers used by OpenFrame frontend applications. It exposes two complementary APIs:

- `getIconComponent`, which returns a reusable icon component for a name.
- `getDynamicIcon`, which returns a sized React element with optional classes and brand colors.

The implementation lives in the OpenFrame OSS Library and is consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` artifact. The source of truth for the documented implementation is [`icon-registry.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/icon-registry.ts).

## Purpose And Scope

Icon Rendering centralizes the final step of turning an incoming icon name into a React-renderable icon. It is intentionally a thin rendering layer. The registry and reference-resolution logic decide which brand icon a name represents, while this module handles:

- Selecting the brand variant of an icon reference.
- Converting an icon reference into a component or element.
- Applying standard size presets.
- Applying a small set of social-brand color overrides.
- Providing visible fallbacks when a name is missing or unknown.
- Normalizing PascalCase and kebab-case names before registry lookups.

The module does not define the complete icon catalog. Icon identity is delegated to the icon-reference and icon-loading utilities imported by `icon-registry.ts`.

## Module Position

Icon Rendering is a child of the icon registry utilities within the frontend component library. Its direct consumers are expected to use the exported functions rather than access the registry internals directly.

```mermaid
flowchart TD
    App["OpenFrame application"] --> Registry["Icon Registry Utilities"]
    Registry --> Rendering["Icon Rendering"]
    Rendering --> Refs["Icon References"]
    Rendering --> Loading["Icon Loading"]
    Rendering --> React["React element or component"]
```

The module is part of the library artifact consumed by this application rather than a locally defined application module:

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Artifact["openframe-frontend-core artifact"]
    Artifact --> Source["icon-registry.ts"]
    Source --> Helpers["getIconComponent and getDynamicIcon"]
```

## Architecture Overview

The implementation has four logical layers:

1. **Input normalization** — accepts nullable names and normalizes recognized naming forms.
2. **Reference resolution** — asks `iconRefFor` for the brand variant of the name.
3. **Icon materialization** — uses `iconOf` or `NamedIcon` to turn the reference into renderable output.
4. **Presentation policy** — applies size classes, caller classes, social colors, and fallbacks.

```mermaid
flowchart TD
    Input["Icon name"] --> Normalize["normalizeIconKey"]
    Normalize --> Resolve["iconRefFor with brand variant"]
    Resolve --> Found{{"Reference found?"}}
    Found -->|"Yes"| Materialize["Materialize icon"]
    Found -->|"No"| Unknown["Use fallback policy"]
    Materialize --> Styled["Apply size and optional color"]
    Unknown --> Globe["Use Globe fallback"]
    Styled --> Output["React output"]
    Globe --> Output
```

## Public API

### `getIconComponent`

```typescript
function getIconComponent(iconName: string | null | undefined): IconComponent
```

Returns the brand variant of the requested icon as an `IconComponent`.

Behavior:

- Calls `iconRefFor(iconName, { variant: 'brand' })`.
- Converts a resolved reference with `iconOf`.
- Uses a Lucide `file-text` icon when the reference is missing or cannot be materialized.
- Always returns a component-shaped value, so callers can render a glyph even when the requested name is absent from the registry.

This API is appropriate when the caller needs the component itself, for example when it will be passed to another component as an icon prop or rendered with caller-controlled properties.

### `getDynamicIcon`

```typescript
function getDynamicIcon(
  iconName: string | undefined | null,
  size: DynamicIconSize = 'md',
  className?: string,
): ReactNode
```

Returns a React node for a named brand icon with a standard size preset and an optional class name.

The function uses `NamedIcon` for both resolved icons and fallback output. This keeps the rendering path consistent while allowing the helper to attach classes and color properties at the point of use.

### `DynamicIconSize`

```typescript
type DynamicIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
```

The supported presets map to the following Tailwind-style classes:

| Preset | Classes | Nominal size |
| --- | --- | --- |
| `xs` | `w-3 h-3` | 12 px |
| `sm` | `w-4 h-4` | 16 px |
| `md` | `w-6 h-6` | 24 px |
| `lg` | `w-8 h-8` | 32 px |
| `xl` | `w-12 h-12` | 48 px |

The default is `md`.

## Rendering Behavior

### Resolved Names

For a recognized name, `getDynamicIcon` performs these operations:

1. Selects the configured size class.
2. Combines that class with the optional caller class using `cn`.
3. Resolves the name as a brand icon.
4. Looks up an optional color configuration using the normalized key.
5. Creates a `NamedIcon` element with the resolved reference, final class name, and color properties.

The caller's `className` is appended through `cn`, so callers can add a class that overrides or supplements the preset styling according to the application's CSS precedence.

### Missing Names

When `iconName` is `null`, `undefined`, or an empty value, the helper:

- Logs a warning with the `getDynamicIcon` context.
- Renders a Globe icon.
- Applies the selected size preset.
- Does not attempt registry lookup.

This path is intended to provide a recognizable generic glyph while also making missing input visible during development.

### Unknown Names

When a non-empty name cannot be resolved by `iconRefFor`, the helper:

- Logs an error containing the supplied name.
- Renders a Globe icon.
- Preserves the requested size and caller class.
- Does not apply a social color override because no recognized normalized key exists.

`getIconComponent` uses a different fallback for the same general condition: it returns a Lucide `file-text` component. Consumers should therefore choose the API deliberately when the fallback glyph matters.

## Brand Color Overrides

The module defines explicit color properties for four normalized social keys:

| Normalized key | Color property |
| --- | --- |
| `linkedin` | `var(--social-linkedin)` |
| `facebook` | `var(--social-facebook)` |
| `youtube` | `var(--social-youtube)` |
| `instagram` | `var(--social-instagram-pink)` |

The lookup is performed after `normalizeIconKey`, which means callers may provide supported aliases or PascalCase forms that normalize to these canonical keys. Names without an entry in `ICON_COLORS` receive no explicit color override.

The color configuration contains optional `color` and `fill` fields. The current registry entries use `color`; the shape permits future icons to provide a fill override without changing the rendering API.

## Request Flow

```mermaid
sequenceDiagram
    participant Caller as "Caller"
    participant Dynamic as "getDynamicIcon"
    participant Refs as "iconRefFor"
    participant Colors as "ICON_COLORS"
    participant Named as "NamedIcon"

    Caller->>Dynamic: "Provide name, size, and class"
    Dynamic->>Dynamic: "Select size class"
    Dynamic->>Refs: "Resolve brand reference"
    alt "Reference exists"
        Refs-->>Dynamic: "IconRef"
        Dynamic->>Colors: "Lookup normalized name"
        Colors-->>Dynamic: "Optional color properties"
        Dynamic->>Named: "Create styled icon element"
        Named-->>Caller: "ReactNode"
    else "Reference missing"
        Refs-->>Dynamic: "No reference"
        Dynamic->>Named: "Create Globe fallback"
        Named-->>Caller: "ReactNode"
    end
```

## Data and Type Contracts

### `IconRef`

The registry imports `IconRef` from the icon-loading utility. The module creates one local reference, `GLOBE`, with the Lucide name `globe`, and uses that reference for dynamic rendering fallbacks.

### `IconComponent`

`getIconComponent` returns the component type produced by `iconOf`, or a Lucide-backed fallback component. The function is therefore suitable for APIs that expect a component rather than an already-created element.

### `ReactNode`

`getDynamicIcon` returns a `ReactNode` because it creates the element immediately with `createElement`. Callers can place the result directly in JSX-compatible output without separately selecting or instantiating a component.

## Component Interaction

```mermaid
flowchart LR
    Caller["Social link or source row"] --> Dynamic["getDynamicIcon"]
    Caller --> Component["getIconComponent"]
    Dynamic --> Registry["iconRefFor"]
    Component --> Registry
    Registry --> Reference["Brand IconRef"]
    Reference --> DynamicOutput["NamedIcon element"]
    Reference --> ComponentOutput["IconComponent"]
    Missing["Missing or unknown name"] --> DynamicFallback["Globe fallback"]
    Missing --> ComponentFallback["file-text fallback"]
```

The source comment identifies the intended presentation contexts as social links, channel platforms, and source rows. The rendering helper itself remains generic and does not encode those caller-specific layouts.

## Usage Guidance

Use `getDynamicIcon` when the caller needs an immediately renderable icon with standard sizing:

```tsx
const icon = getDynamicIcon('LinkedIn', 'sm', 'shrink-0');
```

Use `getIconComponent` when another component owns the final rendering props:

```tsx
const Icon = getIconComponent('youtube');

return <Icon aria-hidden="true" />;
```

When passing external or user-configured names, preserve the original value for diagnostics and allow the helper to normalize supported forms. Do not duplicate registry mappings in the caller; the brand table and aliases belong to icon-reference resolution.

## Failure Handling and Observability

The module favors visible, non-throwing fallbacks:

- Missing input produces a `console.warn` and a Globe icon.
- Unknown input produces a `console.error` and a Globe icon.
- Component lookup failure produces a `file-text` component through `getIconComponent`.

This behavior prevents an invalid icon name from breaking the surrounding row, chip, or link. The console messages also provide enough context to identify whether a caller omitted the name or supplied an unregistered name.

Applications embedding this library should treat repeated warnings or errors as an integration issue. A fallback is a resilience mechanism, not evidence that a new icon name is supported.

## Extension Points

To add or change icon behavior safely:

1. Add or update the canonical name and aliases in the icon-reference registry rather than adding a local mapping here.
2. Keep brand resolution under the `brand` variant so all consumers use the same identity rules.
3. Add a new size only by extending `DynamicIconSize` and `SIZE_CLASSES` together.
4. Add a social color only when the design token exists and the normalized key is stable.
5. Preserve the missing-name and unknown-name fallbacks unless all callers can handle absent output.
6. Keep component-returning and element-returning semantics distinct; changing one API to return the other would affect its consumers.

## Performance and Rendering Considerations

The helper performs synchronous registry lookup and element creation. It does not fetch assets, perform network requests, or maintain state. The main runtime considerations are therefore:

- Avoid repeatedly constructing the same dynamic icon in a hot render path when the surrounding component can memoize its inputs.
- Prefer canonical names when possible to reduce ambiguity during normalization.
- Keep size and color policy in this module so individual callers do not create inconsistent class combinations.

## Testing Checklist

Tests for this module should cover at least the following cases:

- A known brand name resolves through `iconRefFor`.
- PascalCase and kebab-case forms resolve to the same normalized key when aliases support both.
- The default size is `md`.
- Every size preset produces its documented class pair.
- A caller class is included in the final class name.
- LinkedIn, Facebook, YouTube, and Instagram receive their configured CSS variable.
- An empty, `null`, or `undefined` name logs a warning and renders the Globe fallback.
- An unknown non-empty name logs an error and renders the Globe fallback.
- `getIconComponent` falls back to `file-text` rather than Globe when no component reference is available.
- A failed or absent color lookup does not prevent the icon from rendering.

## Summary

Icon Rendering is the presentation boundary between the shared icon registry and OpenFrame UI consumers. `getIconComponent` supplies a reusable component with a `file-text` fallback, while `getDynamicIcon` supplies a sized `NamedIcon` element with optional social-brand colors and a Globe fallback. Centralizing these policies keeps icon naming, sizing, color, and resilience behavior consistent across social links, channel platforms, source rows, and other frontend surfaces.
