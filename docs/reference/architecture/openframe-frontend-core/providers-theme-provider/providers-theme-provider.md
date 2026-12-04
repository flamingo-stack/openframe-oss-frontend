# Providers Theme Provider

The Providers Theme Provider module supplies the application-wide light and dark theme boundary for OpenFrame frontend applications. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` package and consumed by this repository's `apps/web` application.

The module has two responsibilities:

- Configure `next-themes` with the OpenFrame Design System (ODS) theme policy.
- Expose a headless `useThemeToggle` hook for theme-switching controls without prescribing button visuals.

## Module Provenance

The implementation is maintained in the [OpenFrame frontend core source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/providers/theme-provider.tsx). This frontend consumes the published `@flamingo-stack/openframe-frontend-core` artifact at the version recorded for the application.

## Responsibilities and Boundaries

The Providers Theme Provider module owns theme state integration, persistence configuration, and hydration-safe theme-toggle state. It does not own:

- Application-specific theme-toggle markup or styling.
- Color token definitions or the CSS implementation that maps ODS primitives to a theme.
- A separate theme script or custom persistence layer.
- A `system` theme mode.

The module delegates theme mechanics to `next-themes`, including its pre-paint anti-flash handling, SSR integration, local storage persistence, and cross-tab synchronization.

## Architecture Overview

The application wraps its component tree once with `ThemeProvider`. `next-themes` manages the preference and writes the active theme to the document root. ODS CSS consumes the resulting `data-theme` attribute and selects the corresponding color primitives.

```mermaid
flowchart TD
    App["OpenFrame Web Application"] --> Provider["ThemeProvider"]
    Provider --> NextThemes["next-themes provider"]
    NextThemes --> Root["html data-theme attribute"]
    Root --> OdsCss["ODS color CSS primitives"]
    NextThemes --> Storage["localStorage ods-theme"]
    NextThemes --> Tabs["Cross-tab preference sync"]
    ToggleUi["Consumer toggle UI"] --> ToggleHook["useThemeToggle"]
    ToggleHook --> NextThemes
```

## Theme Policy

The provider encodes the product-level defaults below:

| Policy | Value | Meaning |
| --- | --- | --- |
| Theme attribute | `data-theme` | Attribute written to the root HTML element. |
| Default theme | `dark` | Server-rendered and pre-hydration fallback. |
| Allowed themes | `light`, `dark` | The module intentionally exposes only manual light and dark modes. |
| System theme | Disabled | Operating-system preference is not selected automatically. |
| Storage key | `ods-theme` | Persisted preference key used by `next-themes`. |
| Transition handling | Enabled | `disableTransitionOnChange` is set to `false`. |

The defaults are overridable through `ThemeProviderProps`, because the provider spreads consumer overrides after the ODS defaults. Applications should override them only when they intentionally need behavior different from the shared product policy.

## Components and Hooks

### ThemeProvider

`ThemeProvider` is the module's application boundary. It accepts `ThemeProviderProps`, defined as a partial `next-themes` provider props type, destructures `children`, and forwards all remaining overrides to `next-themes`.

Its configured defaults are:

- `attribute={"data-theme"}`
- `defaultTheme={"dark"}`
- `enableSystem={false}`
- `themes={["light", "dark"]}`
- `storageKey={"ods-theme"}`
- `disableTransitionOnChange={false}`

The provider should be mounted once near the application root. In a Next.js application, the root `html` element must retain `suppressHydrationWarning`, as required by the underlying theme integration. A separate theme script or `ThemeScript` is not required.

### useTheme

`useTheme` is a direct re-export of `next-themes`' `useTheme` hook. It adds no custom behavior and exposes the underlying theme context, including values such as `theme`, `resolvedTheme`, `setTheme`, and `themes`.

Use this raw hook for advanced cases that need direct access to the `next-themes` context. For a standard light and dark switch, prefer `useThemeToggle`, which provides a smaller and hydration-aware interface.

### useThemeToggle

`useThemeToggle` is a headless convenience hook. It combines the raw theme context with `useIsHydrated` and returns `UseThemeToggleResult`:

| Property | Type | Behavior |
| --- | --- | --- |
| `mounted` | `boolean` | Indicates that the client has hydrated and the stored preference can be used. |
| `theme` | `"light" \| "dark"` | Active theme. It remains `dark` until hydration, then reflects the resolved or explicitly selected theme. |
| `isDark` | `boolean` | `true` when `theme` is `dark`. |
| `isLight` | `boolean` | `true` when `theme` is `light`. |
| `toggle` | `() => void` | Switches between light and dark and persists the result. |
| `setTheme` | `(theme: Theme) => void` | Explicitly selects and persists `light` or `dark`. |

The hook intentionally returns state and actions rather than a styled component. Consumer applications remain responsible for choosing icons, labels, accessible names, focus treatment, and button visuals.

## Hydration-Safe State Resolution

Theme persistence is client-visible state. During server rendering, the stored browser preference is unavailable, so the hook uses `DEFAULT_THEME`, which is `dark`. After `useIsHydrated` reports that the client has mounted, the hook resolves the active theme using this precedence:

1. Use `resolvedTheme` when it is `light`.
2. Otherwise use `theme` when it is `light`.
3. Use `dark` for all other cases.

This produces a stable server and initial-client value while allowing the persisted preference to take effect after hydration. Consumers can use `mounted` to avoid rendering theme-dependent iconography until the client value is known.

```mermaid
flowchart TD
    Render["Render useThemeToggle"] --> Hydrated{{"Client hydrated?"}}
    Hydrated -->|"No"| Default["Use dark default"]
    Hydrated -->|"Yes"| Resolved["Read resolvedTheme and theme"]
    Resolved --> Light{{"Resolved or explicit theme is light?"}}
    Light -->|"Yes"| LightState["Return light state"]
    Light -->|"No"| DarkState["Return dark state"]
    Default --> Result["Return mounted, theme, flags, and actions"]
    LightState --> Result
    DarkState --> Result
```

## Theme Toggle Interaction

The toggle action is derived from the active theme captured by the hook. When the active theme is dark, `toggle` calls `setTheme('light')`; otherwise it calls `setTheme('dark')`. The wrapped `setOdsTheme` callback forwards explicit selections to the underlying `next-themes` setter.

```mermaid
sequenceDiagram
    participant View as Consumer toggle UI
    participant Hook as useThemeToggle
    participant Themes as next-themes context
    participant Document as Document root
    participant Store as Browser storage
    View->>Hook: Read mounted, isDark, toggle
    View->>Hook: Invoke toggle()
    Hook->>Themes: setTheme(next theme)
    Themes->>Store: Persist ods-theme
    Themes->>Document: Set data-theme
    Document-->>View: Render theme-aware UI
```

## Public Constants and Types

The source defines the following public theme primitives:

| Export | Definition |
| --- | --- |
| `Theme` | Union of `light` and `dark`. |
| `THEME_STORAGE_KEY` | `ods-theme`. |
| `THEME_ATTRIBUTE` | `data-theme`. |
| `DEFAULT_THEME` | `dark`. |
| `ThemeProviderProps` | Partial `next-themes` provider props. |
| `UseThemeToggleResult` | Return contract for `useThemeToggle`. |

Keeping these values centralized prevents consumer applications from duplicating the storage key, attribute name, or allowed theme set.

## Usage Pattern

A consumer normally mounts the provider at the root and builds its own control with the headless hook:

```tsx
import { ThemeProvider, useThemeToggle } from '@flamingo-stack/openframe-frontend-core'

function ThemeToggleButton() {
  const { mounted, isDark, toggle } = useThemeToggle()

  return (
    <button type="button" onClick={toggle} aria-label="Toggle color theme">
      {mounted ? (isDark ? 'Use light theme' : 'Use dark theme') : 'Theme'}
    </button>
  )
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return <ThemeProvider>{children}</ThemeProvider>
}
```

The example demonstrates the integration boundary only. Production applications should use their existing design-system button component and provide an icon or label appropriate to the surrounding navigation.

## Runtime Data Flow

1. The application mounts `ThemeProvider`.
2. The provider configures `next-themes` with the ODS attribute, storage key, allowed themes, and dark default.
3. `next-themes` determines the initial document theme and applies `data-theme` to the root HTML element.
4. ODS color CSS resolves theme-specific primitives from that attribute.
5. A consumer calls `useThemeToggle` to read the active theme and obtain `toggle` or `setTheme` actions.
6. A theme change is persisted under `ods-theme` and propagated through the underlying theme provider.
7. Hydrated consumers re-render with updated `isDark`, `isLight`, and `theme` values.

## Operational Considerations

### Provider Placement

Mount the provider once above components that consume `useTheme` or `useThemeToggle`. A consumer rendered outside the provider cannot access the theme context supplied by `next-themes`.

### Hydration and Placeholders

Use `mounted` when an icon, image, or label must depend on the client-resolved theme. Before hydration, render a stable placeholder or theme-neutral control rather than making the server output depend on browser storage.

### Persistence and Multiple Tabs

The module does not manually read or write storage. Persistence and cross-tab behavior are delegated to `next-themes` through the configured `storageKey`. Do not introduce a second storage key for the same preference without a deliberate migration plan.

### Theme Scope

The provider supports exactly two intended themes, `light` and `dark`, and disables system mode. If an application passes overrides that add other themes or enable system mode, it is changing the module's documented ODS policy and may require corresponding UI and CSS support.

## Design Rationale

The module stays deliberately thin. `next-themes` already provides the difficult browser and framework integration concerns, while this wrapper standardizes the product decisions that must be consistent across applications. The headless toggle API keeps behavior reusable without coupling shared infrastructure to a particular visual control.
