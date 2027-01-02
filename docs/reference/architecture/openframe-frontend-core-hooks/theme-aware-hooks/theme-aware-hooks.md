# Theme Aware Hooks

The Theme Aware Hooks module provides the `useThemeAware` hook used by OpenFrame applications to obtain theme and platform context. In the currently indexed implementation, the hook is a deliberately minimal stub: it returns a stable default theme snapshot rather than reading browser state, application context, or persisted preferences.

The implementation belongs to the OpenFrame OSS Library package `@flamingo-stack/openframe-frontend-core` and is consumed by this repository's web application through the frontend core hooks surface.

## Module Scope

Theme Aware Hooks contains one exported component:

| Export | Kind | Purpose |
| --- | --- | --- |
| `useThemeAware` | Function hook | Returns theme colors, platform context, dark-mode flags, platform identity, and an accent color. |

Source implementation: [`use-theme-aware.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-theme-aware.ts)

## Architectural Position

The hook is a small adapter between consumers in the web application and the frontend core library. Its public result gives consumers a consistent shape even though the current implementation does not yet connect that shape to a dynamic theme provider.

```mermaid
flowchart LR
    WebApp["OpenFrame Web Application"] -->|"calls useThemeAware"| Hook["useThemeAware Hook"]
    Hook -->|"returns default snapshot"| ThemeConsumer["Theme-Aware Consumer"]
    Library["OpenFrame OSS Library"] -->|"provides implementation"| Hook
```

The module has no child modules in the supplied tree and no local dependency shown in the provided source file. In particular, the implementation does not import a theme context, browser APIs, storage, or styling tokens.

## Public API

### useThemeAware

```typescript
export function useThemeAware() {
  return {
    themeColors: {},
    platformContext: 'default',
    isDarkMode: false,
    platform: 'default',
    isDark: false,
    accentColor: '#FFC008',
  };
}
```

The function accepts no arguments and returns a newly constructed object each time it is called. The return shape is:

| Property | Current value | Meaning exposed to consumers |
| --- | --- | --- |
| `themeColors` | `{}` | Theme color collection. It is empty in the stub implementation. |
| `platformContext` | `'default'` | Platform-specific theme context identifier. |
| `isDarkMode` | `false` | Dark-mode state expressed as a theme preference flag. |
| `platform` | `'default'` | Platform identity used by theme-aware consumers. |
| `isDark` | `false` | Dark-theme state expressed as a concise boolean alias. |
| `accentColor` | `'#FFC008'` | Default accent color supplied to consumers. |

No explicit TypeScript interface or generic parameter is declared in the supplied file. Consumers therefore infer the return shape directly from the object literal unless the package's generated declarations or an application-level wrapper supplies additional typing.

## Runtime Behavior

The hook is synchronous and deterministic. Every invocation performs the same operation: construct and return the default snapshot. It does not subscribe to changes or perform side effects.

```mermaid
flowchart TD
    Start["Consumer invokes useThemeAware"] --> Build["Construct default theme snapshot"]
    Build --> Colors["Set themeColors to empty object"]
    Colors --> Context["Set platformContext and platform to default"]
    Context --> Mode["Set isDarkMode and isDark to false"]
    Mode --> Accent["Set accentColor to #FFC008"]
    Accent --> Return["Return snapshot to consumer"]
```

### Data Flow

```mermaid
sequenceDiagram
    participant Consumer
    participant Hook as useThemeAware
    Consumer->>Hook: Invoke without arguments
    Hook-->>Consumer: Return default theme snapshot
    Note over Hook: No context lookup, storage read, subscription, or side effect
```

The absence of inputs means the result cannot vary based on the requesting component, tenant, operating-system preference, route, or current document theme in this implementation.

## Component Interaction

The module's interaction model is intentionally narrow:

1. A component or utility calls `useThemeAware`.
2. The hook creates the result object.
3. The caller reads the returned properties to choose colors, platform-specific presentation, or dark-mode behavior.
4. No callback, setter, event listener, or update channel is returned.

```mermaid
flowchart TD
    Consumer["Theme-Aware Consumer"] --> Invoke["Invoke Hook"]
    Invoke --> Snapshot["Default Snapshot"]
    Snapshot --> ColorsRead["Read themeColors"]
    Snapshot --> PlatformRead["Read platform and platformContext"]
    Snapshot --> ModeRead["Read isDark and isDarkMode"]
    Snapshot --> AccentRead["Read accentColor"]
```

Because the hook returns a fresh object, consumers that compare the complete result by reference should not assume referential stability between calls. The scalar values are stable, but `themeColors` and the outer result object are newly allocated by the function body.

## Default Theme Contract

The current contract is a fallback contract rather than a complete theme system:

- `themeColors` does not expose named colors.
- Both dark-mode indicators report light mode.
- Both platform fields report the generic `default` value.
- The accent color is fixed at `#FFC008`.
- There is no indication in the supplied implementation that values are derived from CSS variables, a dynamic theme context, or user preferences.

Consumers should treat these values as safe defaults. They should not infer that the hook currently detects or applies a user's actual theme or platform.

## Integration Guidance

### Consuming the Hook

A consumer can read the returned values directly:

```typescript
const { accentColor, isDark, platform } = useThemeAware();

const actionColor = accentColor;
const shouldUseDarkPresentation = isDark;
const platformName = platform;
```

The example reflects the supplied return shape. It does not imply that the hook must be called only from a React component; the source itself contains no React import or runtime assertion. Application conventions should determine where the hook is invoked.

### Handling Theme Colors

Code that reads `themeColors` must handle the current empty object. A consumer should provide its own fallback when a named color is required rather than assuming that a color entry exists.

```typescript
const colors = useThemeAware().themeColors;
const background = colors.background ?? '#FFFFFF';
```

This fallback is especially important while the implementation remains a stub, because the hook does not currently guarantee any named color keys.

## State, Effects, and Performance

The supplied implementation has the following operational characteristics:

| Concern | Behavior |
| --- | --- |
| Inputs | None |
| State | None held by the hook |
| Effects | None |
| Subscriptions | None |
| Network access | None |
| Storage access | None |
| DOM access | None |
| Error paths | None in the function body |
| Computation | Constant-size object construction |

The function is inexpensive to call. However, because it creates a new object and a new `themeColors` object on each invocation, consumers should avoid using the entire result as an unstable dependency in memoization or effect dependency arrays unless that behavior is intentional.

## Extension Points

If Theme Aware Hooks is later connected to a real theme system, the existing return properties provide a compatibility-oriented starting point:

1. Replace the hard-coded snapshot with values from a theme provider or application configuration.
2. Preserve the existing property names where possible so consumers do not need coordinated changes.
3. Define a shared return type before adding optional or platform-specific fields.
4. Decide whether `isDark` and `isDarkMode` are aliases or whether they represent distinct concepts.
5. Define the keys and value types allowed in `themeColors`.
6. Provide a deliberate fallback for server rendering and initial hydration.
7. Add change propagation if theme switches must update mounted consumers.

These are implementation considerations, not behavior provided by the current stub.

## Testing Considerations

Tests for the current implementation can focus on the observable contract:

- The hook can be invoked without arguments.
- The result contains all six documented properties.
- `platformContext` and `platform` equal `default`.
- `isDarkMode` and `isDark` are `false`.
- `themeColors` is an empty object.
- `accentColor` equals `#FFC008`.
- Invocations do not require browser APIs or external services.

If dynamic behavior is introduced, tests should additionally cover theme changes, platform-specific values, dark-mode synchronization, server-rendering defaults, and the identity behavior of returned objects.

## Limitations

The provided source is explicitly labeled as a stub implementation. Accordingly, this module currently does not:

- Detect the browser's color-scheme preference.
- Read a document theme attribute or class.
- Load tenant or organization branding.
- Resolve platform-specific theme configuration.
- Publish updates when a theme changes.
- Populate a named color palette.

Documentation and consumers should describe the hook as a default-value provider until the implementation gains those capabilities.

## Summary

Theme Aware Hooks exposes one synchronous hook, `useThemeAware`, from the OpenFrame OSS Library frontend core. It standardizes access to a small theme and platform result shape, but its current behavior is static: generic platform values, light-mode flags, an empty color map, and a fixed yellow accent. The module is therefore useful as a compatibility seam and fallback contract, while dynamic theme resolution remains outside the supplied implementation.
