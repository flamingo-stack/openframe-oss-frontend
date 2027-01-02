# Dynamic Theming Hooks

The Dynamic Theming Hooks module provides a small React state-management hook for runtime color customization and light or dark-mode preference tracking. It is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module has two exported concepts:

- `ThemeConfig`, the shape of the five supported theme colors.
- `useDynamicTheming`, the hook that owns theme state, synchronizes the initial dark-mode value with the browser, observes system preference changes, and exposes theme mutation operations.

The implementation source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-dynamic-theming.ts).

## Module Scope

Dynamic Theming Hooks is a client-side UI primitive rather than a persistence, design-token, or document-attribute system. It does not fetch a theme, write to storage, manipulate the document, or calculate derived colors. Consumers receive the current values and decide how to apply them to components, CSS variables, or a broader application theme provider.

The surrounding frontend core contains related theme-oriented hooks, including Dynamic Theme Context, Theme-Aware, and Document Theme hooks. Those abstractions should be treated as separate integration layers: the hook documented here supplies mutable color state and system preference synchronization, while the related hooks expose other forms of contextual or document-level theme behavior.

## Architecture Overview

The hook is assembled from React state and an effect that bridges to the browser's `matchMedia` API. The application supplies optional color updates, while the browser supplies the system dark-mode signal.

```mermaid
flowchart LR
    App["Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Hook["useDynamicTheming"]
    Hook --> ThemeState["ThemeConfig State"]
    Hook --> DarkState["isDark State"]
    Hook --> Media["Browser matchMedia"]
    ThemeState --> Consumer["Theme Consumer"]
    DarkState --> Consumer
```

## Public API

### ThemeConfig

`ThemeConfig` is an interface with five required string properties:

| Property | Meaning | Default |
| --- | --- | --- |
| `primaryColor` | Main brand or primary action color | `#FFC008` |
| `secondaryColor` | Secondary brand or supporting color | `#161616` |
| `accentColor` | Highlight or accent color | `#E5E5E5` |
| `backgroundColor` | Main surface background color | `#FAFAFA` |
| `textColor` | Default foreground text color | `#161616` |

All values are strings. The hook does not validate color syntax, normalize casing, calculate contrast, or reject partial updates.

### useDynamicTheming

The hook returns the following object:

| Member | Type | Description |
| --- | --- | --- |
| `theme` | `ThemeConfig` | Current color configuration. |
| `isDark` | `boolean` | Current dark-mode state as initialized and synchronized from the system preference, or changed by `toggleDark`. |
| `updateTheme` | `(newTheme: Partial<ThemeConfig>) => void` | Merges supplied color fields into the current theme. |
| `toggleDark` | `() => void` | Inverts the current `isDark` value. |

`updateTheme` accepts `Partial<ThemeConfig>` so callers can change one or more colors without reconstructing the complete configuration.

## State Model

The hook has two independent state domains:

1. **Color state** begins with the module's default theme and is updated through a shallow merge.
2. **Dark-mode state** begins as `false`, is synchronized after the component mounts with the browser media query, and can then be inverted explicitly.

The two domains are intentionally not coupled. Changing `isDark` does not automatically replace or transform `theme`, and changing a color does not change `isDark`.

```mermaid
flowchart TD
    Start["Hook Mount"] --> ThemeInit["Initialize ThemeConfig Defaults"]
    Start --> DarkInit["Initialize isDark as false"]
    DarkInit --> ReadMedia["Read prefers-color-scheme"]
    ReadMedia --> SyncDark["Set isDark to mediaQuery.matches"]
    SyncDark --> Listen["Listen for media change"]
    ThemeInit --> ThemeActions["updateTheme"]
    ThemeActions --> Merge["Shallow Merge Partial Theme"]
    Merge --> ThemeState["Updated ThemeConfig"]
    Listen --> DarkChanges["toggleDark or Media Change"]
    DarkChanges --> DarkState["Updated isDark"]
```

## Initialization And Browser Synchronization

The system preference is read inside `useEffect`, not in a lazy `useState` initializer. This keeps `window.matchMedia` out of server-side rendering and performs the initial read and subsequent event updates through the same synchronization callback.

On mount, the effect:

1. Creates a media query for `(prefers-color-scheme: dark)`.
2. Reads `mediaQuery.matches` immediately.
3. Stores that value in `isDark`.
4. Registers a `change` listener on the same media query.
5. Removes the listener when the component unmounts.

The cleanup is important for preventing stale listeners and updates after a consumer has been removed.

```mermaid
sequenceDiagram
    participant Consumer as React Consumer
    participant Hook as useDynamicTheming
    participant Browser as Browser Media Query
    Consumer->>Hook: Mount
    Hook->>Browser: matchMedia(prefers-color-scheme: dark)
    Browser-->>Hook: MediaQueryList
    Hook->>Browser: Read matches
    Browser-->>Hook: true or false
    Hook-->>Consumer: Render with synchronized isDark
    Hook->>Browser: Add change listener
    Browser-->>Hook: Preference change
    Hook-->>Consumer: Update isDark
    Consumer->>Hook: Unmount
    Hook->>Browser: Remove change listener
```

## Theme Update Flow

`updateTheme` performs a functional state update and spreads the previous object before applying the supplied partial configuration. This preserves unspecified colors and makes updates safe when multiple updates are queued.

For example, a consumer can update only the accent color:

```typescript
const { theme, updateTheme } = useDynamicTheming();

updateTheme({ accentColor: '#4F46E5' });
```

The resulting theme retains the current primary, secondary, background, and text colors. The hook does not mutate the previous object.

```mermaid
flowchart TD
    Request["Consumer Calls updateTheme"] --> Partial["Partial ThemeConfig"]
    Partial --> Functional["Functional State Update"]
    Functional --> Preserve["Preserve Existing Color Fields"]
    Preserve --> Override["Override Supplied Fields"]
    Override --> Render["Consumer Re-renders With New Theme"]
```

## Dark-Mode Control Flow

There are two ways for `isDark` to change:

- The browser emits a media-query `change` event when the operating-system preference changes.
- The consumer calls `toggleDark`, which inverts the current state.

The explicit toggle is local React state. It does not update the operating-system preference or the media query itself. A later media-query event can therefore synchronize `isDark` to the browser value again.

```mermaid
flowchart LR
    System["System Color Preference"] --> Query["matchMedia Query"]
    Query --> Sync["syncFromMediaQuery"]
    Sync --> Dark["isDark"]
    Consumer["Consumer toggleDark"] --> Invert["Invert Previous Value"]
    Invert --> Dark
```

## Rendering And Integration Responsibilities

The hook returns state and callbacks only. A consuming component is responsible for deciding how those values affect rendering. Common integration patterns include:

- Mapping `theme` fields to CSS custom properties.
- Selecting a light or dark component variant from `isDark`.
- Passing colors to a design-system provider.
- Exposing color controls that call `updateTheme`.
- Providing a manual theme switch that calls `toggleDark`.

The hook does not automatically apply colors to the document, add a class to the root element, persist preferences, or animate transitions. Those behaviors belong in the consuming layer or in a separate theme abstraction.

## Dependency And Ownership Boundaries

The runtime dependency boundary is intentionally narrow:

| Dependency | Role | Ownership |
| --- | --- | --- |
| React `useState` | Stores `ThemeConfig` and `isDark` | React |
| React `useEffect` | Manages browser synchronization and cleanup | React |
| `window.matchMedia` | Supplies the system dark-mode preference | Browser |
| `@flamingo-stack/openframe-frontend-core` | Publishes the hook and type | OpenFrame OSS Library |

This repository consumes the hook from the OpenFrame OSS Library artifact. The application does not own the implementation file, so changes to the hook's behavior should be made and released in that library before updating the consuming dependency.

```mermaid
flowchart TD
    Library["OpenFrame OSS Library"] --> Artifact["openframe-frontend-core Artifact"]
    Artifact --> Frontend["OpenFrame OSS Frontend"]
    Frontend --> React["React Runtime"]
    Frontend --> Browser["Browser APIs"]
    React --> State["State and Effect Primitives"]
    Browser --> MatchMedia["matchMedia"]
    State --> HookRuntime["Dynamic Theming Hook Runtime"]
    MatchMedia --> HookRuntime
```

## Lifecycle And Cleanup Guarantees

The effect has an empty dependency array, so its media-query setup is performed once for each mounted hook instance. Its cleanup removes the exact callback registered during setup. This gives the hook the following lifecycle properties:

- No browser media-query access is required during server rendering.
- The initial browser preference is reflected after the first client-side effect runs.
- Preference changes are observed while the consumer is mounted.
- The listener is removed when the consumer unmounts.

Because `theme` and `isDark` are local to each hook instance, mounting the hook in multiple places creates independent state and independent media-query listeners. Shared application-wide state requires a provider or another coordinating abstraction around this hook.

## Operational Considerations

### Server-Side Rendering

The initial value of `isDark` is always `false` during the first render. The browser preference is applied in the effect after hydration. Consumers that render different markup for light and dark modes should account for this transition to avoid hydration-sensitive output or unwanted visual flashes.

### Persistence

No persistence is built in. Reloading the application restores the default color configuration and re-evaluates the browser preference after mount. Applications that need saved themes must connect `updateTheme` and initialization to their own storage or server configuration.

### Color Validation And Accessibility

The hook accepts arbitrary strings and does not verify that they are valid CSS colors or that foreground and background colors meet contrast requirements. Consumers should validate externally supplied values and evaluate contrast before applying them to user-facing surfaces.

### Manual Toggle Semantics

`toggleDark` is an inversion operation, not a durable preference setter. It does not distinguish between a user override and a system preference. If an application needs explicit modes such as `system`, `light`, and `dark`, it should model that preference separately and derive the final mode before rendering.

## Testing Guidance

Tests for consumers or the library should cover:

- Default `ThemeConfig` values on initial render.
- Partial updates that preserve unspecified fields.
- Multiple-field updates in one call.
- `toggleDark` inversion.
- Initial synchronization from a mocked `matchMedia` result.
- Updates emitted by the media-query `change` event.
- Listener removal on unmount.
- Rendering behavior before and after the client-side effect.
- Consumer behavior when a supplied color string is invalid or has insufficient contrast.

A browser test double for `matchMedia` should expose `matches`, `addEventListener`, and `removeEventListener`, and should retain the callback so a test can simulate preference changes.

## Summary

Dynamic Theming Hooks is a focused client-side primitive for runtime theme colors and dark-mode state. `ThemeConfig` defines the five supported colors, `updateTheme` performs safe partial merges, and `useDynamicTheming` synchronizes dark-mode state with the browser while providing an explicit toggle. Application-level concerns such as persistence, document integration, validation, accessibility, and cross-component sharing remain outside the hook and must be implemented by its consumers.
