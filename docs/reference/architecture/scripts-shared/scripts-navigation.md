# Scripts Navigation

## Introduction

The Scripts Navigation module provides the top-level switcher between the Scripts area’s two route-backed views: script schedules and the scripts list. It is implemented as a client-side React component that renders the shared `TabNavigation` control, translates tab selections into application routes, and suppresses the control when the Manhattan navigation shell already provides equivalent navigation.

The module deliberately does not own tab state, data fetching, script execution, or page content. The active tab is supplied by the route’s parent, while this component owns only the transition between the two Scripts destinations.

**Source:** [`apps/web/src/app/(app)/scripts/shared/components/scripts-tabs.tsx`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/components/scripts-tabs.tsx)

## Responsibilities

Scripts Navigation has four focused responsibilities:

1. **Render the Scripts tab control.** It passes the shared `SCRIPTS_TABS` definition to `TabNavigation`.
2. **Represent the current destination.** The `activeTab` prop identifies the selected `ScriptsTabId`.
3. **Navigate between route-backed pages.** A selection of `schedules` navigates to `routes.scripts.schedules.list`; every other supported Scripts tab navigates to `routes.scripts.list`.
4. **Avoid duplicate navigation UI.** When `useManhattanDock()` reports that the component is inside the Manhattan shell, the component returns `null`.

It does not synchronize the selected tab with a query parameter. `urlSync` is explicitly disabled because the URL is already the source of truth through separate routes.

## Architecture Overview

The component sits between the Scripts page layout, shared frontend-core navigation primitives, and the application router.

```mermaid
flowchart LR
    Page["Scripts page layout"] --> Navigation["ScriptsTabNavigation"]
    Navigation --> Tabs["TabNavigation"]
    Navigation --> Dock["useManhattanDock"]
    Navigation --> Router["Next.js router"]
    Navigation --> Routes["Application routes"]
    Tabs --> TabConfig["SCRIPTS_TABS"]
    Routes --> ScheduleRoute["Scripts schedules list"]
    Routes --> ScriptRoute["Scripts list"]
```

### Module Boundaries

| Boundary | Role in Scripts Navigation |
| --- | --- |
| `ScriptsTabNavigation` | Coordinates the active tab, visibility, and route transition. |
| `TabNavigation` | Shared presentation and interaction primitive from `@flamingo-stack/openframe-frontend-core`. |
| `SCRIPTS_TABS` | Shared tab metadata and the `ScriptsTabId` type from the frontend-core features package. |
| `useRouter` | Provides client-side navigation through Next.js. |
| `useManhattanDock` | Indicates whether the surrounding Manhattan shell already owns navigation. |
| `routes.scripts` | Central route definitions for the Scripts list and schedules list. |

## Component Contract

### `ScriptsTabNavigationProps`

The component accepts one prop:

| Property | Type | Meaning |
| --- | --- | --- |
| `activeTab` | `ScriptsTabId` | The tab corresponding to the route currently being displayed. |

The component returns a React element containing the tab navigation, or `null` when it is rendered inside the Manhattan dock.

```typescript
interface ScriptsTabNavigationProps {
  activeTab: ScriptsTabId;
}
```

The `ScriptsTabId` type and `SCRIPTS_TABS` configuration are owned by `@flamingo-stack/openframe-frontend-core`. Keeping those definitions shared prevents the visual tab list and the accepted active-tab values from drifting apart.

## Navigation Behavior

The navigation model is route-based rather than query-based. The two Scripts pages are separate destinations, so selecting a tab performs a client-side route transition instead of changing a `tab` query parameter.

```mermaid
flowchart TD
    Start["Tab change requested"] --> Same{{"Selected tab is active?"}}
    Same -->|"Yes"| Stop["Do nothing"]
    Same -->|"No"| Schedule{{"Selected tab is schedules?"}}
    Schedule -->|"Yes"| SchedulePath["Push scripts schedules list route"]
    Schedule -->|"No"| ScriptsPath["Push scripts list route"]
```

The callback applies the following rules:

- If the selected tab equals `activeTab`, navigation stops immediately. This avoids redundant history entries and unnecessary page transitions.
- If the selected tab is `schedules`, the router pushes `routes.scripts.schedules.list`.
- Otherwise, the router pushes `routes.scripts.list`.
- Navigation uses `router.push`, preserving the client-side application experience instead of forcing a full document reload.

The handler receives a string from the shared tab component and maps it to the application’s known route set. The `activeTab` dependency ensures the callback reflects the current route after navigation.

## Rendering And Shell Integration

Scripts Navigation has two rendering modes:

```mermaid
flowchart TD
    Render["Render ScriptsTabNavigation"] --> DockCheck{{"Inside Manhattan dock?"}}
    DockCheck -->|"Yes"| Hidden["Return null"]
    DockCheck -->|"No"| Visible["Render padded tab container"]
    Visible --> TabControl["Render TabNavigation"]
```

When `useManhattanDock()` returns `true`, the component is intentionally invisible. The Manhattan v2 shell lists both Scripts destinations itself, so rendering another tab bar would duplicate controls and could present two competing navigation surfaces.

When the component is outside that shell, it renders a wrapper with the `px-[var(--spacing-system-l)]` utility class and places `TabNavigation` inside it. The wrapper supplies the module-specific horizontal spacing; the shared control remains responsible for the tab presentation and interaction behavior.

## Interaction Sequence

```mermaid
sequenceDiagram
    participant User
    participant Tabs as TabNavigation
    participant Navigation as ScriptsTabNavigation
    participant Router as Next.js router
    participant Page as Scripts route
    User->>Tabs: Select a different Scripts tab
    Tabs->>Navigation: Invoke onTabChange with tab ID
    Navigation->>Navigation: Compare tab ID with activeTab
    Navigation->>Router: Push the mapped Scripts route
    Router->>Page: Load the selected route in the client
    Page->>Navigation: Render with the new activeTab
```

The route transition completes the state loop: the destination page supplies the new `activeTab` value when the component is rendered again. There is no local selected-tab state to reconcile with the URL.

## Dependency Details

### Shared Frontend-Core Navigation

`TabNavigation` and `SCRIPTS_TABS` come from the published `@flamingo-stack/openframe-frontend-core` package. The module uses the package’s shared control rather than implementing tab markup, keyboard behavior, or tab styling locally.

The package dependency is pinned by this repository’s package configuration to the organization’s frontend-core preview artifact at version `0.0.977`. Scripts Navigation consumes only the navigation surface exposed by that package: the tab component, tab definitions, and tab identifier type.

### Next.js Navigation

The component uses `useRouter` from `next/navigation`, which is appropriate for a client component and enables a client-side transition with `router.push`.

### Application Route Definitions

The `routes` object from `@/lib/routes` is the route contract used by the component. Scripts Navigation does not construct URL strings itself. This keeps route formatting and future route changes centralized in the application route definitions.

### Manhattan Shell Context

`useManhattanDock` from the local Manhattan shell context provides the rendering boundary. It is a presentation decision rather than a navigation decision: the component still defines the same route mapping, but its tab bar is omitted when the shell already exposes the destinations.

## Data And State Flow

```mermaid
flowchart LR
    Route["Current Scripts route"] --> Parent["Scripts page parent"]
    Parent --> Active["activeTab prop"]
    Active --> Navigation["ScriptsTabNavigation"]
    Navigation --> Control["TabNavigation active state"]
    Control --> Selection["User tab selection"]
    Selection --> RoutePush["router.push"]
    RoutePush --> Route
```

The route is the durable state. The component receives a derived representation of that state through `activeTab`, displays it, and emits navigation when the user chooses another destination. Because `urlSync` is `false`, `TabNavigation` does not introduce a second URL synchronization mechanism.

## Process Invariants

The following invariants are important when changing the module:

- **No duplicate navigation:** Selecting the already-active tab must not call `router.push`.
- **Stable route ownership:** URL construction belongs to `routes`, not to the component.
- **Two destination model:** The schedules tab maps to the schedules list; the remaining Scripts tab maps to the scripts list.
- **Shell-aware rendering:** The component must remain hidden inside the Manhattan dock.
- **Route-derived selection:** The parent remains responsible for supplying a correct `activeTab` value.
- **Shared tab definition:** The component should continue using `SCRIPTS_TABS` so labels, identifiers, and presentation stay centralized.

## Testing Considerations

Tests for Scripts Navigation should verify behavior rather than implementation details:

1. It renders `TabNavigation` with the supplied `activeTab`, shared `SCRIPTS_TABS`, and URL synchronization disabled when outside the Manhattan dock.
2. It returns no visible navigation control when `useManhattanDock()` is `true`.
3. Selecting the active tab does not call `router.push`.
4. Selecting the schedules tab pushes `routes.scripts.schedules.list`.
5. Selecting the other supported Scripts tab pushes `routes.scripts.list`.
6. The callback remains safe when invoked by the shared tab control with a string tab identifier.

The module has no data loading, persistence, or asynchronous side effects of its own. Navigation-focused tests can therefore isolate the router, dock context, and shared tab control without requiring script APIs or execution services.

## Maintenance Guidance

When adding another Scripts destination, update the shared `SCRIPTS_TABS` definition and the route mapping together. The current callback treats every non-`schedules` identifier as the Scripts list, so a new tab requires an explicit mapping strategy before it is exposed to users. Prefer a complete tab-to-route mapping when the tab set grows beyond the current two destinations.

When changing the shell behavior, confirm whether Manhattan navigation still lists both Scripts destinations. Removing the `inNavigation` guard without removing the shell links would create duplicate navigation. Conversely, changing the shell’s available destinations may require revisiting the visibility rule.

When changing spacing or visual treatment, keep the shared `TabNavigation` component responsible for control-level styles and limit local layout changes to the wrapper around it.

## Summary

Scripts Navigation is a small route coordinator for the Scripts experience. It renders a shared tab control outside the Manhattan shell, uses the route-derived `activeTab` value as its selection state, and maps user selections to the canonical Scripts list and schedules routes. Its intentionally narrow responsibility keeps navigation concerns separate from script editing, scheduling, execution history, and script data management.
