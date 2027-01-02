# Actions Menu On Demand Ui

The Actions Menu On Demand Ui module provides a client-side lazy-loading wrapper for the actions-menu dropdown. It keeps the visible trigger available immediately while deferring the dropdown implementation, including Radix menu, popper, and floating-ui code, until a menu is actually rendered in the browser.

The module is implemented in the OpenFrame Frontend Core artifact and consumed by applications in the OpenFrame OSS Frontend ecosystem. Its source is available in [`actions-menu-on-demand.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/actions-menu-on-demand.tsx).

## Purpose and Scope

Actions Menu On Demand Ui addresses a page-level performance problem: page containers can include action-menu infrastructure even when a particular page has no actions menu to display. Instead of importing the complete dropdown implementation up front, the module:

- Maintains a shared, module-level cache for the loaded dropdown component.
- Starts one dynamic import for all instances that need the dropdown.
- Notifies every mounted instance when the import resolves.
- Renders the normal trigger shape while the dropdown is loading.
- Makes the temporary trigger inert so it cannot expose incomplete menu behavior.
- Uses the same loading form during server rendering and the browser's first render to preserve hydration consistency.
- Renders the actual dropdown immediately for later instances after the shared module has loaded.

The module does not define menu items, execute actions, manage application navigation, or own the dropdown's internal interaction model. Those responsibilities remain with the loaded `ActionsMenuDropdown` implementation and the props supplied by the caller.

## Module Context

Actions Menu On Demand Ui is part of the UI component layer of OpenFrame Frontend Core. Its direct implementation dependencies are:

- `ActionsMenuDropdownProps` from `actions-menu`, used as the public props contract.
- `ActionsMenuTriggerButton` from `actions-menu-trigger`, used to reproduce the trigger while the dropdown module is unavailable.
- `InertWhileLoading` from `loading-scope`, used to preserve the loading layout while preventing interaction.
- React client APIs: `createElement`, `useEffect`, `useSyncExternalStore`, and `ComponentType`.

The repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded for the frontend ecosystem. The frontend application publishes the `openframe_console` Cargo artifact, but this module itself is a TypeScript and React UI module rather than a separately published artifact.

## Architecture Overview

The module separates loading coordination from rendering. The coordinator is shared by every `ActionsMenuDropdownOnDemand` instance in the JavaScript module, while each instance independently subscribes to the coordinator through `useSyncExternalStore`.

```mermaid
flowchart LR
    PageActions["Page action container"] --> OnDemand["ActionsMenuDropdownOnDemand"]
    OnDemand --> Store["Shared loaded state and listeners"]
    OnDemand --> Trigger["ActionsMenuTriggerButton"]
    OnDemand --> Inert["InertWhileLoading"]
    Store --> Loader["loadActionsMenuDropdown"]
    Loader --> Import["Dynamic import of actions-menu"]
    Import --> Dropdown["ActionsMenuDropdown"]
    Dropdown --> Props["ActionsMenuDropdownProps"]
    OnDemand -->|"after load"| Dropdown
```

### Shared State

The module keeps three module-level values:

| Value | Role | Lifetime |
| --- | --- | --- |
| `loaded` | Holds the resolved dropdown component, or `null` before resolution | Shared for the lifetime of the loaded JavaScript module |
| `loading` | Holds the in-flight dynamic-import promise, or `null` before the first request | Shared so concurrent requests reuse one import |
| `listeners` | Holds subscription callbacks for mounted wrapper instances | Changes as instances mount and unmount |

This design means the first required menu pays the dynamic-import cost, while other menu instances reuse the same promise and resolved component.

## Core Components

### `ActionsMenuDropdownOnDemand`

`ActionsMenuDropdownOnDemand` is the rendered wrapper. It accepts `ActionsMenuDropdownProps`, but it does not render the full dropdown until the dynamically imported component is available.

Its rendering decision is:

1. Read the current loaded component through `useSyncExternalStore`.
2. If the component exists, create it with the original props.
3. Otherwise, render the caller's custom trigger when `customTrigger` is present.
4. If no custom trigger is present, render `ActionsMenuTriggerButton` with the trigger-related props.
5. Wrap the temporary trigger in `InertWhileLoading`.

The component uses `createElement(Menu, props)` for the loaded branch. This preserves the original props object and delegates the actual dropdown behavior to the imported implementation.

### `loadActionsMenuDropdown`

`loadActionsMenuDropdown` is the shared loader. It uses nullish assignment to initialize the import promise only once:

```typescript
loading ??= import('./actions-menu').then(module => {
  loaded = module.ActionsMenuDropdown;
  for (const listener of listeners) listener();
  return module.ActionsMenuDropdown;
});
```

When the import resolves, the loader stores `module.ActionsMenuDropdown`, notifies all current listeners, and returns the component. A second call returns the existing promise rather than issuing another import.

### Subscription Helpers

The private `subscribe` function adds a listener to the shared set and returns an unsubscribe function that removes it. The `current` snapshot function returns the currently loaded component. The `onServer` snapshot always returns `null`, ensuring that server rendering uses the loading branch.

## Rendering and Loading Flow

The normal flow begins when a page containing an actions-menu wrapper is rendered. The dynamic import is initiated from an effect only when the current snapshot does not contain the dropdown component.

```mermaid
flowchart TD
    Start["Wrapper renders"] --> Snapshot["Read external store snapshot"]
    Snapshot --> Ready{{"Dropdown already loaded?"}}
    Ready -->|"Yes"| Real["Render ActionsMenuDropdown with props"]
    Ready -->|"No"| Loading["Render trigger inside InertWhileLoading"]
    Loading --> Effect["Client effect requests shared loader"]
    Effect --> Promise["Reuse or create dynamic-import promise"]
    Promise --> Resolve["Store loaded component"]
    Resolve --> Notify["Notify subscribed wrappers"]
    Notify --> Rerender["Wrapper rerenders"]
    Rerender --> Real
```

### First Instance

For the first browser instance that encounters an unloaded menu:

1. The wrapper subscribes to the external store.
2. The initial render uses the loading branch because `loaded` is `null`.
3. The wrapper displays `customTrigger` or the standard `ActionsMenuTriggerButton`.
4. `InertWhileLoading` prevents interaction with the temporary representation.
5. The effect calls `loadActionsMenuDropdown`.
6. The dynamic import resolves the `actions-menu` module.
7. The loader updates `loaded` and invokes all listeners.
8. The wrapper rerenders and creates the real dropdown.

### Concurrent Instances

If multiple wrappers mount before the import resolves, each subscribes to the same shared state. The first effect initializes `loading`; later effects receive the same promise. When it resolves, the loader notifies every subscribed wrapper, so all instances switch to the real dropdown without duplicate imports.

### Later Instances

After `loaded` contains the dropdown component, a later wrapper reads a non-null snapshot and renders the real dropdown on its first render. Its effect does not start another load because `Menu` is already available.

## Hydration and Layout Stability

The loading branch is intentionally used on both the server and the browser's first render:

- `onServer` returns `null` for the external-store snapshot.
- Before the client effect completes, the browser also sees `loaded` as `null`.
- Both environments therefore render the trigger-shaped loading form.
- The loaded dropdown appears only after the client-side import resolves.

This avoids a server/client markup mismatch during hydration. The temporary representation also uses the menu's trigger shape and loading scope so that replacing it with the dropdown does not cause an avoidable layout shift.

```mermaid
sequenceDiagram
    participant Server as Server render
    participant Browser as Browser hydration
    participant Wrapper as ActionsMenuDropdownOnDemand
    participant Loader as Shared loader
    participant Module as actions-menu module

    Server->>Wrapper: Read server snapshot
    Wrapper-->>Server: Render inert trigger form
    Server-->>Browser: Send matching markup
    Browser->>Wrapper: Read initial client snapshot
    Wrapper-->>Browser: Preserve inert trigger form
    Wrapper->>Loader: Start dynamic import in effect
    Loader->>Module: Import actions-menu once
    Module-->>Loader: Return ActionsMenuDropdown
    Loader-->>Wrapper: Notify subscribers
    Wrapper-->>Browser: Render real dropdown
```

## Component Interaction

The wrapper has a narrow interaction boundary with its supporting components:

| Component or API | Interaction with Actions Menu On Demand Ui |
| --- | --- |
| `ActionsMenuDropdownProps` | Defines the props accepted by both the wrapper and the loaded dropdown. |
| `ActionsMenuDropdown` | Supplies the full menu implementation after the dynamic import resolves. |
| `ActionsMenuTriggerButton` | Reproduces the standard trigger while the dropdown is unavailable. |
| `InertWhileLoading` | Prevents the loading representation from acting like a usable menu. |
| `useSyncExternalStore` | Connects each wrapper to shared loaded state and supports server snapshots. |
| `useEffect` | Starts loading after the client has rendered the stable loading branch. |
| `createElement` | Instantiates the dynamically obtained component with the caller's props. |

The custom-trigger path is important for callers that provide a trigger with specialized visual or accessibility behavior. When `customTrigger` is supplied, the wrapper does not construct a default trigger; it places the supplied element inside the inert loading scope instead.

## Data and Control Flow

The module does not transform menu data. Its primary data flow is a component reference and a props object:

```mermaid
flowchart TD
    Caller["Caller props"] --> Wrapper["ActionsMenuDropdownOnDemand"]
    Wrapper -->|"before load"| Fallback["Custom or standard trigger"]
    Wrapper -->|"after load"| DynamicComponent["Loaded dropdown component"]
    Loader["loadActionsMenuDropdown"] --> ComponentRef["ActionsMenuDropdown component reference"]
    ComponentRef --> DynamicComponent
    Loader --> Subscribers["Subscribed wrapper listeners"]
    Subscribers --> Wrapper
```

The props are not persisted in the loader and are not shared between instances. Each wrapper retains its own props and supplies them when it switches to the loaded component.

## Behavior and Guarantees

### Import Deduplication

The `loading` promise is assigned once. This provides request deduplication for all wrapper instances in the same module instance and avoids repeated evaluation requests for `actions-menu`.

### Notification of Mounted Consumers

The loader iterates over the current listener set after storing the component. Mounted wrappers are therefore prompted to rerender as soon as the module is available.

### Cleanup

Each `useSyncExternalStore` subscription receives an unsubscribe function. When a wrapper unmounts, its listener is removed from the set, preventing that wrapper from being notified after it is gone.

### Inert Loading State

The loading trigger is visual and layout-oriented, not an alternative interactive menu. `InertWhileLoading` ensures users cannot activate a control whose menu code has not arrived yet.

### Error Semantics

The source code does not define a rejection handler or an error fallback for the dynamic import. If the import rejects, the promise remains rejected and the wrapper has no built-in error-state transition; its loading branch remains the only explicitly implemented fallback. Applications that need retry, telemetry, or an error surface must provide that behavior outside this module or extend the loading architecture.

## Public API Summary

### `ActionsMenuDropdownOnDemand(props)`

| Aspect | Description |
| --- | --- |
| Input | `ActionsMenuDropdownProps` |
| Output before load | `customTrigger` or `ActionsMenuTriggerButton`, wrapped by `InertWhileLoading` |
| Output after load | Dynamically loaded `ActionsMenuDropdown` with the original props |
| Side effect | Starts the shared loader from a client effect when no component is loaded |
| Rendering model | Client component using an external-store subscription |

### `loadActionsMenuDropdown()`

| Aspect | Description |
| --- | --- |
| Return type | `Promise<ComponentType<ActionsMenuDropdownProps>>` |
| First call | Dynamically imports `./actions-menu` |
| Later calls before resolution | Reuse the same in-flight promise |
| Calls after resolution | Return the already resolved promise |
| Completion behavior | Stores the dropdown component and notifies subscribers |

## Performance Characteristics

The module optimizes the common page-without-menu case by keeping the heavy dropdown implementation out of the initial path. The cost profile is:

- Pages that never render an actions menu do not invoke `loadActionsMenuDropdown`.
- The first menu-bearing page pays the asynchronous import cost.
- Concurrent menus share the same request.
- Later menus avoid the import and render the already available component.
- The fallback uses a small trigger path rather than loading the full dropdown dependency graph.

This optimization is most effective when the dropdown implementation brings in substantial interaction and positioning dependencies, as described by the source comments for Radix's menu, its popper, and floating-ui.

## Testing and Maintenance Guidance

Tests or manual verification for this module should cover the following observable behavior:

1. A wrapper with no loaded dropdown renders the standard trigger when no custom trigger is supplied.
2. A wrapper with `customTrigger` renders that element during loading.
3. The loading representation is inert.
4. The first loader call causes one dynamic import.
5. Multiple loader calls reuse one promise.
6. Multiple mounted wrappers rerender when the import resolves.
7. A wrapper mounted after resolution renders the real dropdown immediately.
8. Server and first client renders use the same loading representation.
9. Unmounted wrappers are removed from the listener set.
10. Import rejection does not produce an undocumented success state or falsely mark the dropdown as loaded.

When modifying this module, preserve the shared promise and shared loaded-component cache unless there is a deliberate change to the loading contract. Changes to the fallback trigger should also be checked for accessibility, dimensions, and hydration consistency.

## Relationship to the Surrounding UI Layer

Actions Menu On Demand Ui is a loading adapter rather than a complete menu feature. The loaded menu owns menu semantics and action presentation, while the trigger component supplies the fallback control shape and the loading scope supplies the temporary interaction boundary. This separation lets page-level action containers include the wrapper without forcing every page to load the complete actions-menu implementation.

For the authoritative implementation details, consult the [OpenFrame Frontend Core source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/actions-menu-on-demand.tsx).
