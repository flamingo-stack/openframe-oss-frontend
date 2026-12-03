# Platform Shell Type Badge

The Platform Shell Type Badge module provides a small, consistent presentation component for shell and script types. It combines a shell label with a shell-specific brand icon and applies the shared OpenFrame design-system classes used by the frontend core library.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by applications in this repository through the library artifact. The verified source is [ShellTypeBadge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/platform/ShellTypeBadge.tsx).

## Module Scope

The module contains two exported components from one library source file:

| Component | Role |
| --- | --- |
| `ShellTypeBadge` | Renders the icon-and-label badge. |
| `ShellTypeBadgeProps` | Defines the component input contract. |

The badge is intentionally presentation-only. It does not fetch data, mutate shell configuration, execute scripts, or perform navigation.

## Architecture Overview

The component sits between shell-type domain definitions and the visual icon library. The domain layer supplies the supported values and labels, while the badge owns the visual mapping and layout.

```mermaid
flowchart LR
    App["Frontend application"] --> Badge["ShellTypeBadge"]
    Badge --> Normalize["Normalize shell type"]
    Normalize --> Labels["getShellLabel and shellLabels"]
    Normalize --> IconMap["Typed shell icon map"]
    IconMap --> Icons["Brand icon components"]
    Badge --> Classes["cn class merger"]
    Labels --> Render["Icon plus text label"]
    Icons --> Render
    Classes --> Render
```

### Dependency Boundaries

The module has four functional dependency groups:

1. **Shell type definitions** — `ShellType` and `ShellTypeValues` describe the supported identifiers: PowerShell, command prompt, Bash, Python, NuShell, Deno, and generic Shell.
2. **Label resolution** — `getShellLabel` converts a normalized identifier into the user-facing label.
3. **Icon components** — the badge imports one brand-logo icon for every supported shell type, plus a generic Shell icon used as the fallback.
4. **Class composition** — `cn` combines default and caller-provided classes using `clsx` and Tailwind merge behavior.

The component does not use `getShellIcon` even though that utility is available in the same library. Instead, it maintains a local typed map because the badge needs both the icon component and its default visual properties.

## Supported Shell Types

The shell domain definitions expose the following values and display labels:

| Identifier | Runtime value | Display label | Badge icon |
| --- | --- | --- | --- |
| `POWERSHELL` | `powershell` | PowerShell | PowerShell logo |
| `CMD` | `cmd` | Batch | Command Prompt icon |
| `BASH` | `bash` | Bash | Bash icon |
| `PYTHON` | `python` | Python | Python logo |
| `NUSHELL` | `nushell` | Nu | NuShell icon |
| `DENO` | `deno` | Deno | Deno icon |
| `SHELL` | `shell` | Shell | Generic Shell icon |

The `Record<ShellType, ShellIconConfig>` declaration makes the icon mapping exhaustive at compile time. Adding a new `ShellType` requires adding its icon configuration before the TypeScript compiler accepts the map.

## Public API

### `ShellTypeBadgeProps`

```typescript
interface ShellTypeBadgeProps {
  shellType: ShellType;
  className?: string;
  iconClassName?: string;
}
```

| Property | Required | Description |
| --- | --- | --- |
| `shellType` | Yes | The shell identifier to display. The component expects the `ShellType` domain union. |
| `className` | No | Additional classes for the outer horizontal layout container. |
| `iconClassName` | No | Additional classes for the rendered icon. |

### `ShellTypeBadge`

`ShellTypeBadge` is a React function component. It returns a horizontal container with a one-unit gap, a 16-pixel icon, and a primary-colored H4-style label.

The component sets `displayName` to `ShellTypeBadge`, which improves component names in React debugging tools and error output.

## Rendering Behavior

The rendering algorithm is small but has several deliberate compatibility behaviors:

1. The incoming shell type is converted to uppercase.
2. The normalized value is passed to `getShellLabel`.
3. The normalized value is looked up in `shellIconMap`.
4. If the lookup fails, `defaultIconConfig` selects the generic Shell icon.
5. The icon receives a fixed `size` of `16` and merged default and caller-provided icon classes.
6. The resolved label is rendered beside the icon.

```mermaid
flowchart TD
    Start["Receive shellType"] --> Normalize["Convert to uppercase"]
    Normalize --> Label["Resolve shell label"]
    Normalize --> Lookup{"Supported shell type?"}
    Lookup -->|"Yes"| Specific["Use mapped brand icon"]
    Lookup -->|"No"| Fallback["Use generic Shell icon"]
    Label --> Output["Render icon and label"]
    Specific --> Output
    Fallback --> Output
```

### Case Normalization

The implementation normalizes with `shellType?.toUpperCase()`. This allows runtime values such as `bash`, `Bash`, and `BASH` to use the same icon-map entry when they reach the component, even though the public TypeScript contract is `ShellType`.

### Label Resolution

`getShellLabel` uses the normalized identifier to read the shared `shellLabels` record. Supported values produce the labels in the table above. An absent value produces `Unknown`, while an unrecognized non-empty value falls back to the value supplied to the utility. Because the badge passes the normalized value, an unrecognized value is displayed in uppercase.

### Unknown Icon Fallback

The icon map is exhaustive for declared shell types, but the runtime fallback protects the UI from malformed or future values. An unsupported value receives the generic Shell icon rather than rendering no icon or throwing during lookup.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as "Parent component"
    participant Badge as "ShellTypeBadge"
    participant Label as "getShellLabel"
    participant Map as "shellIconMap"
    participant Icon as "Icon component"
    Parent->>Badge: Pass shellType and optional classes
    Badge->>Badge: Uppercase shellType
    Badge->>Label: Resolve normalized label
    Label-->>Badge: Return display label
    Badge->>Map: Find icon configuration
    Map-->>Badge: Return specific or default configuration
    Badge->>Icon: Render at size 16 with merged classes
    Icon-->>Parent: Display icon and label
```

## Styling and Theming

The outer element uses the following defaults:

- `flex items-center` keeps the icon and label aligned horizontally.
- `gap-1` provides compact spacing between the icon and text.
- `className` allows the caller to extend or override the outer layout.

The label uses `text-ods-text-primary text-h4`, connecting the badge to the OpenFrame design-system typography and text color tokens.

The icon configuration uses the secondary text color. Most icons receive `color: var(--color-text-secondary)`, while PowerShell and Python use `text-ods-text-secondary` through `className`. The final render merges the icon's default class with `iconClassName`, allowing a caller to provide a contextual override.

```mermaid
flowchart LR
    Defaults["Default badge and icon classes"] --> Merge["cn merge"]
    Caller["Caller className and iconClassName"] --> Merge
    Merge --> Surface["Rendered themed badge"]
```

The `cn` helper delegates to `clsx` for conditional class composition and Tailwind merge behavior for conflicting utility classes. This prevents an override from leaving competing Tailwind utilities on the rendered icon or container.

## Icon Configuration Design

Each `ShellIconConfig` contains:

```typescript
interface ShellIconConfig {
  icon: React.ComponentType<{
    size?: number;
    color?: string;
    className?: string;
  }>;
  props: { size: number } & ({ className: string } | { color: string });
}
```

This separates icon selection from icon presentation defaults. The map can therefore select icons with different styling conventions while preserving a common size. The current implementation defines a 16-pixel size for every supported shell type.

At render time, the component extracts a default `className` when one exists and merges it with `iconClassName`. Color-only configurations still receive the shared `className` property in the JSX call; the icon component type permits that property, and the default color remains part of the selected configuration.

## Data and Control Flow

The module has no asynchronous flow and no external data boundary. All decisions are deterministic for a given `shellType`, `className`, and `iconClassName`.

```mermaid
flowchart TD
    Input["ShellTypeBadgeProps"] --> Case["Normalize case"]
    Case --> ResolveLabel["Read shellLabels"]
    Case --> ResolveIcon["Read shellIconMap"]
    ResolveIcon --> Defaults["Apply icon defaults"]
    Defaults --> IconOverride["Merge iconClassName"]
    ResolveLabel --> Compose["Compose badge"]
    IconOverride --> Compose
    Compose --> Result["Rendered badge"]
```

## Usage Pattern

A consuming application passes a supported shell identifier and may optionally add layout or icon classes:

```tsx
<ShellTypeBadge shellType={ShellTypeValues.BASH} />

<ShellTypeBadge
  shellType={ShellTypeValues.POWERSHELL}
  className="min-w-24"
  iconClassName="shrink-0"
/>
```

The component should be used when a shell type needs a compact visual identifier in a script row, script details view, selector, or similar platform-oriented surface. It should not be used as a shell-type validator or as a substitute for the underlying shell domain types.

## Maintenance Considerations

When changing this module:

- Add a new entry to `ShellTypeValues`, `shellLabels`, and the shell definitions before adding a badge icon mapping.
- Keep `shellIconMap` exhaustive so new shell types cannot silently render the generic fallback.
- Preserve the generic fallback for runtime data received from older or independently deployed services.
- Keep the icon size aligned with the compact badge layout unless the surrounding design-system contract changes.
- Use `iconClassName` for icon-specific customization and `className` for container-level layout changes.
- Verify that any new icon accepts the shared `size`, `color`, and `className` shape.

## Testing and Verification

The component is primarily verified through type checking, rendering tests, and consumer-surface tests. Useful cases include:

1. Each supported shell type renders its expected label and icon.
2. Lowercase runtime values resolve to the same output as uppercase values.
3. A malformed runtime value renders the generic Shell icon and a sensible label instead of failing.
4. `className` affects the outer container only.
5. `iconClassName` is merged with the icon's default styling.
6. The rendered icon receives size `16`.

Because the component has no network or stateful behavior, tests can remain focused on deterministic props-to-output behavior.

## Runtime Ownership and Source

The Platform Shell Type Badge module is not implemented locally in the frontend application. It is provided by the pinned OpenFrame Frontend Core dependency, whose source file is [ShellTypeBadge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/platform/ShellTypeBadge.tsx). The consuming application supplies props and renders the library component as part of its platform and script interfaces.
