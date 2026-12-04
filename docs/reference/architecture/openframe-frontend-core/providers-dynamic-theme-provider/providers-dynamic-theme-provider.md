# Providers Dynamic Theme Provider

The Providers Dynamic Theme Provider module supplies application-wide dynamic theme state through a React context. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications built from this repository.

The module exposes two components:

- `DynamicThemeProvider`, which creates the context boundary and initializes theme state.
- `useDynamicTheme`, which retrieves the state and actions from that boundary.

The provider is intentionally small. Theme behavior is owned by the `useDynamicTheming` hook from the same frontend-core artifact, while this module provides the application-facing React context and usage guard.

## Module Location

The implementation is defined in the OpenFrame OSS Library rather than directly in this repository:

[`dynamic-theme-provider.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/providers/dynamic-theme-provider.tsx)

The application consumes the frontend-core package through the pinned package snapshot recorded for this repository:

`@flamingo-stack/openframe-frontend-core@0.0.977`

## Responsibilities

The Providers Dynamic Theme Provider module has four responsibilities:

1. Create a context whose value contains theme configuration, dark-mode state, and update operations.
2. Initialize that value by calling `useDynamicTheming`.
3. Make the state available to all descendants of `DynamicThemeProvider`.
4. Fail fast when `useDynamicTheme` is called outside the provider boundary.

It does not itself persist theme settings, render theme controls, manipulate CSS variables, or perform network requests. Those concerns must be implemented by the consuming application or by the underlying theming hook and styling system.

## Architecture Overview

The module sits between application component trees and the dynamic theming hook supplied by frontend-core.

```mermaid
flowchart TD
    App["Application Component Tree"] --> Provider["DynamicThemeProvider"]
    Provider --> Hook["useDynamicTheming"]
    Hook --> State["Theme State and Dark Mode State"]
    Provider --> Context["DynamicThemeContext"]
    Context --> Consumer["useDynamicTheme Consumer"]
    Consumer --> Controls["Theme-Aware UI and Controls"]
```

`DynamicThemeProvider` owns no independent state. Its context value is the object returned by `useDynamicTheming`, so provider consumers observe the hook's current state and actions directly.

## Core Components

### DynamicThemeProvider

`DynamicThemeProvider` accepts a single prop:

```typescript
interface DynamicThemeProviderProps {
  children: ReactNode;
}
```

Its behavior is:

1. Invoke `useDynamicTheming()` on every render.
2. Store the returned object as the context value.
3. Render `DynamicThemeContext.Provider` around `children`.

The provider does not alter the hook result or adapt its fields. This keeps the context contract aligned with the theming implementation.

### useDynamicTheme

`useDynamicTheme` is the module's consumer hook. It calls `useContext(DynamicThemeContext)` and returns the context value when a provider is present.

When no `DynamicThemeProvider` is found above the calling component, the hook throws:

```text
useDynamicTheme must be used within a DynamicThemeProvider
```

This explicit failure is preferable to returning an incomplete fallback object because it identifies an invalid component-tree configuration during development and testing.

## Context Contract

The context value is represented by the internal `DynamicThemeContextType` interface:

```typescript
interface DynamicThemeContextType {
  theme: ThemeConfig;
  isDark: boolean;
  updateTheme: (theme: Partial<ThemeConfig>) => void;
  toggleDark: () => void;
}
```

`ThemeConfig` is defined by `useDynamicTheming` and contains the following fields:

| Field | Type | Purpose |
| --- | --- | --- |
| `primaryColor` | `string` | Primary theme color. |
| `secondaryColor` | `string` | Secondary theme color. |
| `accentColor` | `string` | Accent color used for emphasis or interactive states. |
| `backgroundColor` | `string` | Main theme background color. |
| `textColor` | `string` | Main theme text color. |

`updateTheme` accepts a partial configuration, allowing consumers to change one or more color values without reconstructing the entire theme. `toggleDark` changes the boolean dark-mode state independently of the color configuration.

## Underlying Theme State

The provider delegates behavior to `useDynamicTheming`, whose state model has two independent parts:

- `theme`, initialized from the hook's `defaultTheme`.
- `isDark`, initialized to `false` and synchronized with the browser's color-scheme preference after the client mounts.

The hook's update operations behave as follows:

- `updateTheme(newTheme)` merges `newTheme` over the previous theme object.
- `toggleDark()` inverts the previous `isDark` value.
- A `prefers-color-scheme` media-query change replaces `isDark` with the browser-reported value.

Because the media-query synchronization and manual toggle both write to the same state, a later operating-system preference event can replace a manually toggled value. Consumers that need a persistent explicit preference should add that policy above or beside this provider rather than assuming the provider persists it.

## Theme Initialization And Browser Synchronization

The underlying hook reads `window.matchMedia('(prefers-color-scheme: dark)')` inside an effect. This has several consequences:

1. Server rendering does not attempt to access `window`.
2. The initial server render uses `isDark: false`.
3. After hydration, the browser preference is read and applied.
4. A `change` listener keeps `isDark` synchronized with subsequent system preference changes.
5. The listener is removed when the hook is unmounted.

This design avoids using `matchMedia` in a lazy state initializer, which would be unsafe during server-side rendering.

```mermaid
sequenceDiagram
    participant Tree as Component Tree
    participant Provider as DynamicThemeProvider
    participant Hook as useDynamicTheming
    participant Browser as Browser Media Query
    participant Consumer as Theme Consumer

    Tree->>Provider: Mount provider
    Provider->>Hook: Initialize theme state
    Hook-->>Provider: Return theme and actions
    Provider-->>Consumer: Provide context value
    Hook->>Browser: Read prefers-color-scheme after mount
    Browser-->>Hook: Return dark-mode preference
    Hook-->>Consumer: Publish updated isDark value
    Browser-->>Hook: Emit preference change
    Hook-->>Consumer: Publish synchronized isDark value
```

## Data Flow

Theme configuration and dark-mode state move through the context boundary; updates move in the opposite direction through the exposed actions.

```mermaid
flowchart LR
    Defaults["defaultTheme and Initial State"] --> Hook["useDynamicTheming"]
    Hook --> Value["Context Value"]
    Value --> Read["useDynamicTheme"]
    Read --> View["Theme-Aware View"]
    View --> Update["updateTheme Partial Configuration"]
    View --> Toggle["toggleDark"]
    Update --> Hook
    Toggle --> Hook
    System["Browser Color-Scheme Preference"] --> Hook
```

The provider does not transform values between the hook and consumers. Consequently, any consumer can use the same state shape and action semantics as the underlying hook.

## Component Interaction

A typical component tree places the provider above the application shell and calls `useDynamicTheme` from descendants that need to display or change theme state.

```mermaid
flowchart TD
    Root["Application Root"] --> Provider["DynamicThemeProvider"]
    Provider --> Shell["Application Shell"]
    Shell --> Header["Theme Control or Header"]
    Shell --> Page["Page Content"]
    Header --> HookA["useDynamicTheme"]
    Page --> HookB["useDynamicTheme"]
    HookA --> Context["Shared Context Value"]
    HookB --> Context
```

All consumers under the same provider observe the same context value. Calling `updateTheme` or `toggleDark` causes the provider to render again with the new hook result, notifying consumers through normal React context propagation.

## Typical Usage

The provider should wrap the part of the application that needs shared theme state. Consumers should call `useDynamicTheme` only below that boundary.

```tsx
import {
  DynamicThemeProvider,
  useDynamicTheme,
} from '@flamingo-stack/openframe-frontend-core';

function ThemeToggle() {
  const { isDark, toggleDark } = useDynamicTheme();

  return (
    <button type="button" onClick={toggleDark}>
      {isDark ? 'Use light mode' : 'Use dark mode'}
    </button>
  );
}

function ThemeEditor() {
  const { theme, updateTheme } = useDynamicTheme();

  return (
    <button
      type="button"
      onClick={() => updateTheme({ accentColor: '#6B5CFF' })}
    >
      Current accent: {theme.accentColor}
    </button>
  );
}

export function AppRoot() {
  return (
    <DynamicThemeProvider>
      <ThemeToggle />
      <ThemeEditor />
    </DynamicThemeProvider>
  );
}
```

The exact package export surface should be confirmed against the consuming application's package entry point before adding imports. The source file itself exports the two named symbols shown above.

## Update Semantics

### Partial Theme Updates

Updates are shallow merges. For example, changing `accentColor` preserves the previous values of `primaryColor`, `secondaryColor`, `backgroundColor`, and `textColor`.

```typescript
updateTheme({ accentColor: '#6B5CFF' });
```

The configuration fields are strings, but the provider does not validate color syntax. Validation, normalization, contrast checks, and CSS application remain consumer responsibilities unless supplied by another layer.

### Dark-Mode Toggles

`toggleDark` uses the previous state when calculating the next value. This makes repeated calls safe with respect to React's state update model:

```typescript
toggleDark();
```

Dark-mode state is not automatically derived from the `backgroundColor` or other `ThemeConfig` fields. A consumer that changes colors must decide how those colors should correspond to `isDark`.

### Context Identity

The context is initialized with `null`, not a usable default theme. This ensures that an omitted provider is observable and produces the documented error from `useDynamicTheme`.

## Rendering And Lifecycle Considerations

- The source file is marked `'use client'`, so the provider is intended for client-side React execution.
- `DynamicThemeProvider` must be rendered in a client-compatible part of the component tree.
- The underlying hook subscribes to a browser media query only after mount and cleans up its listener on unmount.
- The provider does not introduce persistence. Reloading the application reinitializes the theme from `defaultTheme` and re-evaluates the browser preference for `isDark`.
- The provider does not disable or coordinate transitions. If a consuming application also uses a separate theme provider, it should define which provider is authoritative for each concern.

## Relationship To The Standard Theme Provider

The frontend-core artifact also contains a separate `ThemeProvider` and `useThemeToggle` implementation based on `next-themes`. That provider supports named `light` and `dark` themes, system support configuration, and storage through the `next-themes` integration.

The Providers Dynamic Theme Provider module is different:

| Concern | Providers Dynamic Theme Provider | Standard Theme Provider |
| --- | --- | --- |
| State source | `useDynamicTheming` | `next-themes` through `useTheme` |
| Color configuration | `ThemeConfig` with five color fields | Named theme selection |
| Dark-mode action | `toggleDark` | `toggle` or `setTheme` |
| Persistence | Not provided by this module | Configured through the standard theme provider's storage settings |
| System preference | Read through `matchMedia` after mount | Controlled by the standard provider configuration |
| Consumer hook | `useDynamicTheme` | `useThemeToggle` |

These providers should not be nested casually. If both are used, document the ownership of the DOM theme attributes, color variables, and dark-mode state to avoid conflicting sources of truth.

## Error Handling And Troubleshooting

### Consumer Hook Throws At Runtime

**Symptom:** A component throws `useDynamicTheme must be used within a DynamicThemeProvider`.

**Cause:** The component is rendered outside the provider subtree, or the provider was omitted from a test harness.

**Resolution:** Move the component below `DynamicThemeProvider` or wrap the test render with the provider.

### Theme Appears Light During Hydration

**Symptom:** The server-rendered or first client-rendered state reports `isDark: false` before switching to dark mode.

**Cause:** Browser media-query APIs are intentionally read in an effect after mount.

**Resolution:** Treat the pre-effect state as an initialization phase. If visual parity before hydration is required, coordinate server-provided theme information with the consuming application rather than changing this provider to access `window` during initialization.

### System Preference Overrides A Manual Toggle

**Symptom:** A manual dark-mode toggle is later replaced by the operating system preference.

**Cause:** The media-query `change` listener writes the current browser preference into `isDark`.

**Resolution:** Add an explicit user-preference layer that can distinguish system mode from user-selected mode, or use the standard theme provider when persistence and named theme selection are required.

### Color Update Does Not Change Visual Styles

**Symptom:** `theme` contains the new color, but the rendered interface does not change.

**Cause:** This provider exposes state; it does not apply the values to CSS variables, stylesheets, or component props.

**Resolution:** Connect `ThemeConfig` to the consuming application's styling mechanism.

## Testing Guidance

Tests for this module should cover the provider contract rather than implementation details of React context:

1. Render a consumer below `DynamicThemeProvider` and verify it receives the default theme shape.
2. Call `updateTheme` with one field and verify that other fields remain unchanged.
3. Call `toggleDark` and verify that `isDark` changes.
4. Render `useDynamicTheme` without a provider and verify the documented error.
5. Mock `window.matchMedia` when testing browser preference initialization and change events.
6. Verify that the media-query listener is removed when the provider unmounts.
7. Test server-compatible rendering paths without assuming that `window` exists.

Tests should avoid asserting a specific color value unless the frontend-core hook's `defaultTheme` is part of the intended public contract. The provider itself does not define those defaults.

## Design Boundaries

The module intentionally leaves the following policies to consumers:

- Theme persistence across sessions.
- User preference versus system preference precedence.
- CSS variable or design-token application.
- Color format validation and accessibility contrast enforcement.
- Animation and transition behavior.
- Coordination with `next-themes` or other theme systems.

Keeping these concerns outside the context wrapper makes the provider reusable, but it also means an application must supply those policies explicitly when it needs them.

## Summary

Providers Dynamic Theme Provider is a lightweight React context adapter around `useDynamicTheming`. It exposes a typed theme configuration, a dark-mode flag, partial theme updates, and a dark-mode toggle to descendants. Its most important runtime characteristics are client-only execution, post-mount synchronization with the browser's color-scheme preference, shallow theme updates, and an explicit error for consumers rendered outside the provider boundary.
