# Hooks Use Theme Aware

The Hooks Use Theme Aware module provides the `useThemeAware` React hook used by the OpenFrame frontend core library. In the current implementation, the hook is a compatibility stub: it exposes a stable theme context shape with default platform, light-mode, and accent-color values.

The implementation is owned by the OpenFrame frontend core library and is consumed at runtime by applications such as `apps/web` in this repository. The source file is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-theme-aware.ts).

## Module Purpose

Hooks Use Theme Aware gives components a single hook-based interface for reading theme and platform presentation state. Its public result includes:

- `themeColors`: a theme color collection. The current stub returns an empty object.
- `platformContext`: the active platform context. The current stub returns `default`.
- `isDarkMode`: whether the active theme is dark. The current stub returns `false`.
- `platform`: the active platform identifier. The current stub returns `default`.
- `isDark`: a dark-theme flag. The current stub returns `false`.
- `accentColor`: the primary accent color. The current stub returns `#FFC008`.

The hook currently does not read browser preferences, provider context, persisted settings, tenant configuration, or dynamic platform configuration. It returns the same values on every invocation.

## System Context

The module sits at the boundary between application components and theme-aware presentation logic. The hook belongs to the `openframe-frontend-core` artifact, which this repository consumes through the pinned package preview version `0.0.977`.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Hook["useThemeAware Hook"]
    Hook --> Result["Stable Theme Result"]
    Result --> UI["Theme-Aware UI Components"]
    ThemeProvider["Theme Providers and Platform Configuration"] -.-> Hook
```

The dashed relationship indicates a potential integration boundary rather than behavior implemented by the current stub. The current file does not import or invoke a theme provider.

## Architecture Overview

The module contains one exported function and no local supporting types, state stores, effects, or provider components.

```mermaid
flowchart TD
    Consumer["Component or Application Consumer"] --> Invoke["Invoke useThemeAware()"]
    Invoke --> Construct["Construct Result Object"]
    Construct --> Colors["themeColors: Empty Object"]
    Construct --> Context["platformContext: default"]
    Construct --> Mode["isDarkMode: false"]
    Construct --> Platform["platform: default"]
    Construct --> Dark["isDark: false"]
    Construct --> Accent["accentColor: #FFC008"]
    Colors --> Return["Return Theme-Aware Result"]
    Context --> Return
    Mode --> Return
    Platform --> Return
    Dark --> Return
    Accent --> Return
```

### Component Responsibilities

| Component | Responsibility | Current Behavior |
| --- | --- | --- |
| `useThemeAware` | Expose theme and platform presentation state to consumers | Returns a new object containing fixed default values |
| `themeColors` | Provide named theme colors to consumers | Empty object |
| `platformContext` | Identify the active platform context | `default` |
| `isDarkMode` | Report dark-mode state | `false` |
| `platform` | Identify the active platform | `default` |
| `isDark` | Provide a short dark-theme flag | `false` |
| `accentColor` | Provide the default accent color | `#FFC008` |

## Public API

### `useThemeAware`

The exported function takes no arguments and returns a plain object. Because the implementation has no hooks or external inputs, calling it does not subscribe the caller to updates.

Conceptually, its current return shape is:

```typescript
type ThemeAwareResult = {
  themeColors: Record<string, never>;
  platformContext: 'default';
  isDarkMode: false;
  platform: 'default';
  isDark: false;
  accentColor: '#FFC008';
};

function useThemeAware(): ThemeAwareResult;
```

The type block documents the observed runtime shape. It is not a separately exported type from the source file.

## Data Flow

The hook has no input data flow. Every output is produced locally when the function is called.

```mermaid
sequenceDiagram
    participant Consumer as Consumer Component
    participant Hook as useThemeAware
    Consumer->>Hook: Call without arguments
    Hook->>Hook: Create default result object
    Hook-->>Consumer: Return theme and platform values
    Consumer->>Consumer: Render using returned values
```

There are no network requests, storage reads, event listeners, asynchronous operations, or error paths in the current implementation.

## Usage Pattern

A consumer can call the hook during component rendering and use the returned values to select presentation behavior.

```tsx
import { useThemeAware } from '@flamingo-stack/openframe-frontend-core';

export function AccentLabel() {
  const { accentColor, isDark } = useThemeAware();

  return (
    <span style={{ color: accentColor }}>
      {isDark ? 'Dark theme' : 'Light theme'}
    </span>
  );
}
```

The example demonstrates the API contract. Consumers should not assume that `themeColors` contains named colors until the implementation provides them.

## Runtime Behavior

### Deterministic Defaults

The function always returns the same semantic values:

- Light mode is reported through both `isDarkMode: false` and `isDark: false`.
- Platform identity is reported as `default` through both `platformContext` and `platform`.
- The accent color is the opaque hexadecimal value `#FFC008`.
- No theme color tokens are currently available through `themeColors`.

### Object Identity

The result object is constructed each time the function is called. Consumers should use the individual fields rather than depend on object identity or reference equality.

### Rendering Implications

Because the hook does not subscribe to a provider or browser API, changes to an external theme setting will not cause this hook to update. A component that needs live theme switching must obtain that behavior from a provider-aware implementation or another application-level integration.

## Integration Boundaries

Hooks Use Theme Aware is related conceptually to the frontend core library's theme infrastructure, including dynamic theme and theme-provider modules. However, the supplied implementation does not import those modules, so they are not runtime dependencies of this file.

```mermaid
flowchart LR
    Provider["Theme Provider"] -->|"Potential future context"| Hook["useThemeAware"]
    PlatformConfig["Platform Configuration"] -->|"Potential future platform data"| Hook
    Hook --> Consumer["Theme-Aware Consumer"]
    Consumer --> Render["Rendered Interface"]
```

This boundary is intentionally shown as a future integration path. It should not be interpreted as evidence that the current stub reads provider or platform configuration.

## Error Handling and Side Effects

The current implementation has no explicit error handling because it performs no operations that can fail. It also has no observable side effects:

- No state is created.
- No effect is registered.
- No request is issued.
- No storage key is read or written.
- No DOM or global browser object is accessed.
- No exception is thrown for ordinary use.

## Testing Considerations

Tests for the current contract can verify that `useThemeAware()` returns the expected keys and default values. Since the implementation is deterministic and side-effect free, tests do not require a provider wrapper, browser environment, mocked network client, or fake timers.

Recommended assertions include:

- The result contains all six documented fields.
- `themeColors` is an empty object.
- Both dark-mode flags are `false`.
- Both platform fields are `default`.
- `accentColor` equals `#FFC008`.
- Repeated calls produce equivalent values.

If the hook becomes provider-aware, tests should additionally cover provider configuration, light and dark transitions, platform-specific color resolution, and behavior when configuration is unavailable.

## Maintenance Guidance

When extending the hook, preserve the existing field names unless a coordinated migration is planned. In particular, `isDarkMode` and `isDark` currently expose equivalent values; changing only one would create an inconsistent result for consumers.

Changes should also clarify whether the hook remains a pure compatibility adapter or becomes a true reactive hook. A reactive implementation should document:

1. The provider or source of truth for theme state.
2. The supported platform identifiers.
3. The shape and naming of `themeColors`.
4. Whether accent colors are user-configurable, platform-specific, or fixed.
5. How server rendering and hydration avoid mismatched theme output.
6. How consumers behave when a provider is absent.

## Summary

Hooks Use Theme Aware currently provides a small, stable theme contract rather than a complete theme-resolution system. Its single exported hook returns deterministic defaults for platform, color, and dark-mode state. This makes it safe for consumers that need the interface immediately, while leaving room for a future provider-backed implementation without changing the consumer-facing access pattern.
