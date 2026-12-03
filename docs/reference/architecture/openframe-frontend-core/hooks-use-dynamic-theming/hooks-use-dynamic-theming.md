# Hooks Use Dynamic Theming

The Hooks Use Dynamic Theming module provides a small React hook for managing application theme values and dark-mode state. It supplies a default color palette, detects the browser's system color-scheme preference, reacts to preference changes, and exposes imperative functions for updating theme fields or toggling dark mode.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact consumed by the frontend application. Its source is available in [use-dynamic-theming.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-dynamic-theming.ts).

## Module Scope

Hooks Use Dynamic Theming is a client-side state hook, not a complete theme renderer. It does not directly write CSS variables, modify document classes, persist preferences, or generate color values. Consumers receive the current state and decide how to apply it to components, styles, or a theme provider.

The module contains two exported core components:

| Component | Kind | Responsibility |
| --- | --- | --- |
| `ThemeConfig` | TypeScript interface | Defines the five supported theme colors. |
| `useDynamicTheming` | React hook | Owns theme state, synchronizes dark-mode state with the system preference, and exposes update operations. |

## Architecture Overview

The hook has three concerns: a local theme object, a dark-mode flag, and synchronization with the browser's external media-query source.

```mermaid
flowchart TD
    Consumer["React consumer"] --> Hook["useDynamicTheming"]
    Hook --> ThemeState["Theme state"]
    Hook --> DarkState["Dark-mode state"]
    Hook --> MediaQuery["Browser matchMedia source"]
    Consumer --> Update["updateTheme"]
    Consumer --> Toggle["toggleDark"]
    Update --> ThemeState
    Toggle --> DarkState
    MediaQuery --> Sync["syncFromMediaQuery"]
    Sync --> DarkState
```

### Runtime Dependency Boundary

The implementation has only React and browser-platform dependencies:

- `useState` stores the `ThemeConfig` value and the `isDark` flag.
- `useEffect` performs browser-only media-query setup after the component mounts.
- `window.matchMedia('(prefers-color-scheme: dark)')` supplies the system preference.
- The media query's `change` event keeps the dark-mode flag synchronized while the component is mounted.

The hook does not call an API, access application stores, or depend on a network service. The shared library supplies the implementation; the consuming application supplies presentation and lifecycle context.

## Theme Configuration

`ThemeConfig` requires five string color values:

| Field | Meaning | Default |
| --- | --- | --- |
| `primaryColor` | Primary brand or action color. | `#FFC008` |
| `secondaryColor` | Secondary brand or structural color. | `#161616` |
| `accentColor` | Supporting accent or highlight color. | `#E5E5E5` |
| `backgroundColor` | Main surface or page background color. | `#FAFAFA` |
| `textColor` | Default foreground or text color. | `#161616` |

The initial theme is a complete default object. Updates are partial and are merged with the previous object, so callers only need to provide fields that change.

## Hook Contract

The hook returns an object with the following shape:

| Property | Type | Description |
| --- | --- | --- |
| `theme` | `ThemeConfig` | Current five-field theme configuration. |
| `isDark` | `boolean` | Current dark-mode state. It is initialized and synchronized from the system preference after mount. |
| `updateTheme` | `(newTheme: Partial<ThemeConfig>) => void` | Merges supplied fields into the current theme. |
| `toggleDark` | `() => void` | Inverts the current `isDark` value. |

The return value is intentionally unopinionated about rendering. A component can map `theme.primaryColor` to a style, pass `theme` to a provider, or use `isDark` to select a visual variant.

## State Lifecycle

The hook initializes synchronously with the default theme and a light-mode flag. The browser preference is read only inside an effect, because `window.matchMedia` is unavailable during server-side rendering.

```mermaid
stateDiagram-v2
    [*] --> Mounted
    Mounted --> PreferenceRead: effect runs
    PreferenceRead --> LightMode: media query does not match
    PreferenceRead --> DarkMode: media query matches
    LightMode --> DarkMode: system change event
    DarkMode --> LightMode: system change event
    LightMode --> DarkMode: toggleDark()
    DarkMode --> LightMode: toggleDark()
    LightMode --> Unmounted: component cleanup
    DarkMode --> Unmounted: component cleanup
    Unmounted --> [*]
```

### Mount Behavior

1. React initializes `theme` from the module's default configuration.
2. React initializes `isDark` to `false`.
3. After mount, the effect creates a media query for the dark system preference.
4. The shared `syncFromMediaQuery` callback immediately reads `mediaQuery.matches`.
5. The callback is registered for future `change` events.
6. On unmount, the effect removes the same callback from the media query.

This design avoids reading browser globals during render and prevents the media-query listener from remaining active after unmount.

## Data Flow

Theme updates and dark-mode updates follow separate state paths. Updating the theme does not automatically change `isDark`, and changing `isDark` does not alter any color in `theme`.

```mermaid
flowchart LR
    ThemeInput["Partial theme input"] --> Merge["Merge with previous theme"]
    Merge --> ThemeOutput["theme: ThemeConfig"]
    SystemPreference["System color preference"] --> MediaMatch["mediaQuery.matches"]
    MediaMatch --> SyncCallback["syncFromMediaQuery"]
    SyncCallback --> DarkOutput["isDark: boolean"]
    ToggleInput["toggleDark()"] --> Invert["Invert previous flag"]
    Invert --> DarkOutput
    ThemeOutput --> Consumer["Consumer presentation"]
    DarkOutput --> Consumer
```

## Theme Update Process

`updateTheme` accepts `Partial<ThemeConfig>` and uses a functional state update. The functional form ensures that the merge is based on the latest state, which is important when updates are queued or triggered by multiple interactions.

```mermaid
flowchart TD
    Start["Caller supplies changed fields"] --> Validate["TypeScript shape checked by caller"]
    Validate --> Merge["Spread previous theme, then new fields"]
    Merge --> Render["React schedules a render"]
    Render --> Consume["Consumer reads updated theme"]
```

Conceptually, an update behaves as follows:

```typescript
updateTheme({
  primaryColor: '#0B6E4F',
  accentColor: '#D8F3DC',
});
```

The resulting theme retains the existing `secondaryColor`, `backgroundColor`, and `textColor` values while replacing the two supplied fields. The implementation does not validate whether strings are valid CSS colors.

## Dark-Mode Synchronization Process

The browser media query is treated as an external source of truth while the hook is mounted.

```mermaid
sequenceDiagram
    participant Consumer as React consumer
    participant Hook as useDynamicTheming
    participant Browser as Browser media query
    Consumer->>Hook: Mount component
    Hook->>Browser: matchMedia(prefers-color-scheme: dark)
    Hook->>Hook: Read mediaQuery.matches
    Hook-->>Consumer: Render current isDark
    Browser-->>Hook: change event when system preference changes
    Hook->>Hook: setIsDark(mediaQuery.matches)
    Hook-->>Consumer: Render synchronized isDark
    Consumer->>Hook: Unmount component
    Hook->>Browser: Remove change listener
```

A call to `toggleDark` performs a local inversion. However, a subsequent system preference change invokes `syncFromMediaQuery` and replaces the local value with the browser's current match result. Therefore, the hook does not implement a persistent user override separate from the operating-system preference.

## Consumer Integration Pattern

A typical consumer uses the returned values to derive presentation properties. The hook itself does not apply these values to the DOM.

```typescript
function ThemedPanel() {
  const { theme, isDark, updateTheme, toggleDark } = useDynamicTheming();

  return (
    <section
      style={{
        backgroundColor: theme.backgroundColor,
        color: theme.textColor,
        borderColor: theme.accentColor,
      }}
      data-theme-mode={isDark ? 'dark' : 'light'}
    >
      <button onClick={toggleDark}>Toggle appearance</button>
      <button onClick={() => updateTheme({ primaryColor: '#0B6E4F' })}>
        Change primary color
      </button>
    </section>
  );
}
```

The example demonstrates the contract only: the consumer chooses how theme values become styles and how dark mode affects the interface. Applications may instead translate the values into CSS variables or pass them to a higher-level theme provider.

## Server-Side Rendering Considerations

The initial render is safe for server-side rendering because it uses only constants and React state. Browser access is deferred to `useEffect`, so `window.matchMedia` is not evaluated during server rendering.

This means the first server-rendered value of `isDark` is `false`. After hydration and effect execution, it may change to `true` if the browser prefers dark mode. Consumers should account for that post-mount transition when rendering mode-sensitive content, especially if avoiding a brief light-mode display is important.

## Cleanup And Event Safety

The effect returns a cleanup function that removes the registered `change` listener. The same callback reference is passed to both `addEventListener` and `removeEventListener`, allowing the browser to detach the listener correctly.

The effect has an empty dependency array, so each mounted hook instance installs one listener and cleans it up once. It does not respond to changes in props because the hook accepts no arguments.

## Behavioral Invariants

- `theme` always contains all five `ThemeConfig` fields after initialization and after every partial merge.
- `updateTheme` changes only the fields included in its argument.
- `toggleDark` changes only `isDark`.
- System preference changes update `isDark`, not `theme`.
- The default palette is not modified by updates; each hook instance owns its own state object.
- No theme or dark-mode value is persisted across page reloads.
- No CSS or DOM mutation occurs inside the hook.
- Browser media-query access occurs after mount, not during server rendering.

## Testing And Maintenance Notes

Tests for consumers of Hooks Use Dynamic Theming should cover both state operations and browser lifecycle behavior:

1. Verify the default theme fields and initial light-mode value.
2. Verify that a partial theme update preserves unspecified fields.
3. Verify that `toggleDark` inverts the flag.
4. Mock `window.matchMedia` and verify the initial `matches` value is applied after mount.
5. Trigger the media-query `change` callback and verify that `isDark` follows the new match value.
6. Unmount the consumer and verify that the registered listener is removed.
7. Verify the expected post-hydration transition when rendering in an SSR-capable environment.

When extending the module, preserve the distinction between palette state and dark-mode state unless a deliberate API change introduces a unified theme model. If persistent user preference or manual override behavior is required, it should be added explicitly rather than inferred from `toggleDark`.

## Package And Source Context

Hooks Use Dynamic Theming is supplied by the `@flamingo-stack/openframe-frontend-core` package consumed by this frontend application. The ecosystem records that the application consumes the package through the pinned preview artifact at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

The authoritative implementation source is [use-dynamic-theming.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-dynamic-theming.ts).