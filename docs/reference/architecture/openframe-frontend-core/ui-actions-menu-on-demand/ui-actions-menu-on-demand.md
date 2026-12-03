# Ui Actions Menu On Demand

The Ui Actions Menu On Demand module provides a lazy-loading wrapper around the actions dropdown used by page-level actions. It keeps the trigger available immediately while deferring the heavier dropdown implementation, including Radix menu, popper, and floating-ui code, until a menu is actually rendered.

The module is implemented in the published `@flamingo-stack/openframe-frontend-core` artifact and consumed by this repository's web application. Its source is available in [actions-menu-on-demand.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/actions-menu-on-demand.tsx).

## Purpose And Scope

Ui Actions Menu On Demand addresses three concerns:

- **Bundle efficiency:** the dropdown implementation is imported dynamically rather than included in the initial path for every page.
- **Stable rendering:** the trigger-shaped loading state is rendered on the server and during the browser's first render, avoiding hydration mismatches and layout movement.
- **Shared loading:** one module-level promise and one loaded component are shared by every instance, so concurrent menus do not issue duplicate imports.

The module does not define menu items, action handlers, navigation, or business permissions. Those behaviors remain part of the actions menu supplied through `ActionsMenuDropdownProps`.

## Module Architecture

The module is a small client-side adapter around three neighboring library concerns:

- `ActionsMenuDropdownProps` defines the dropdown contract and carries menu content, trigger options, placement, controlled state, loading behavior, and mobile behavior.
- `ActionsMenuTriggerButton` provides the default ellipsis-style trigger when no custom trigger is supplied.
- `InertWhileLoading` makes the fallback presentationally stable while preventing interaction with an unavailable menu.

```mermaid
flowchart LR
    PageActions["Page Actions"] --> OnDemand["Actions Menu Dropdown On Demand"]
    OnDemand --> Store["Module-Level Loaded Component"]
    OnDemand --> Promise["Module-Level Import Promise"]
    OnDemand --> Trigger["Actions Menu Trigger Button"]
    OnDemand --> Inert["Inert While Loading"]
    Promise --> Dropdown["Actions Menu Dropdown"]
    Dropdown --> Menu["Actions Menu"]
    Dropdown --> Floating["Radix, Popper, And Floating UI"]
```

`PageActions` is the expected host surface: it may exist on every page, but only pages that draw an actions menu need to load the dropdown implementation. The on-demand wrapper preserves the visible control while the implementation is being fetched.

## Core Components

### `ActionsMenuDropdownOnDemand`

`ActionsMenuDropdownOnDemand(props)` is the public React component. It uses `useSyncExternalStore` to observe the module-level loaded state:

1. It reads the currently loaded dropdown component.
2. If no component is loaded, it starts loading in an effect.
3. If the component is loaded, it creates the real dropdown with the original props.
4. Otherwise, it renders the trigger fallback inside `InertWhileLoading`.

Because the component is selected from an external store, all mounted instances are notified when the import completes and can switch to the real dropdown without each instance maintaining a separate loading state.

### `loadActionsMenuDropdown`

`loadActionsMenuDropdown()` starts or reuses the dynamic import for `./actions-menu`. The `loading ??=` assignment gives the module a single-flight property:

- The first caller creates the import promise.
- Later callers receive the same promise.
- When the import resolves, `loaded` stores `ActionsMenuDropdown`.
- Every subscribed component is notified and re-renders.

The loader returns a promise of `ComponentType<ActionsMenuDropdownProps>`, which makes it usable both by the wrapper and by other preloading or orchestration code that has access to the library API.

### Fallback Trigger

When the dropdown is unavailable, the wrapper renders either:

- `props.customTrigger`, when a complete custom trigger was supplied; or
- `ActionsMenuTriggerButton`, configured with `trigger`, `triggerAriaLabel`, and `triggerClassName`.

The fallback intentionally resembles the eventual control. This prevents a page action area from changing size when the real menu arrives.

### `InertWhileLoading`

`InertWhileLoading` wraps the fallback in an inline span with loading semantics:

- The `inert` attribute prevents interaction with the unavailable control.
- `aria-hidden` hides the temporary fallback from assistive technology while it is inert.
- The default `inline-flex shrink-0` class helps preserve the action area's geometry.

The fallback is therefore visible for layout continuity but cannot be activated before the menu implementation is ready.

## Loading And Render Lifecycle

```mermaid
flowchart TD
    Start["Component Renders"] --> Read["Read Loaded Component"]
    Read --> Ready{{"Component Loaded?"}}
    Ready -->|"Yes"| Real["Render Actions Menu Dropdown"]
    Ready -->|"No"| Fallback["Render Inert Trigger Fallback"]
    Fallback --> Effect["Effect Starts Shared Import"]
    Effect --> Pending["Import Promise Remains Shared"]
    Pending --> Resolve["Import Resolves"]
    Resolve --> Save["Store Actions Menu Dropdown"]
    Save --> Notify["Notify All Subscribers"]
    Notify --> Rerender["Instances Re-render"]
    Rerender --> Real
```

### Initial Render

On the server, `useSyncExternalStore` receives `onServer`, which returns `null`. The server renders the fallback. The browser's first render also sees no loaded component, so it renders the same fallback and can hydrate consistently.

### Import Initiation

The `useEffect` starts `loadActionsMenuDropdown()` only when the current component is not loaded. Effects do not run during server rendering, so the server never attempts to import browser-facing menu behavior.

### Import Resolution

The dynamic import resolves the `ActionsMenuDropdown` export, stores it in the module-level `loaded` variable, and calls every listener in the `listeners` set. Each mounted wrapper then re-renders and passes its original props to the real dropdown.

### Subsequent Instances

After the first successful load, later instances see the stored component immediately. They render the real dropdown without displaying the fallback or starting another import.

## Data And Control Flow

The wrapper does not transform menu props. Its primary data flow is a pass-through from the host to the loaded dropdown.

```mermaid
sequenceDiagram
    participant Host as Page Actions Host
    participant Wrapper as On Demand Wrapper
    participant Store as External Store
    participant Loader as Dynamic Loader
    participant Menu as Actions Menu Dropdown

    Host->>Wrapper: Render props
    Wrapper->>Store: Read loaded component
    Store-->>Wrapper: Null
    Wrapper-->>Host: Render inert trigger fallback
    Wrapper->>Loader: Start shared import in effect
    Loader-->>Store: Store loaded component
    Loader->>Store: Notify subscribers
    Store-->>Wrapper: Trigger re-render
    Wrapper->>Menu: Render with unchanged props
    Menu-->>Host: Render interactive dropdown
```

The significant state is module-local rather than instance-local:

| State | Type | Role |
| --- | --- | --- |
| `loaded` | `ComponentType<ActionsMenuDropdownProps> \| null` | Holds the resolved dropdown component for all instances. |
| `loading` | `Promise<ComponentType<ActionsMenuDropdownProps>> \| null` | Holds the single shared dynamic-import promise. |
| `listeners` | `Set<() => void>` | Tracks mounted wrappers that must re-render after loading. |

## Propagation Of Dropdown Props

Once loaded, all `ActionsMenuDropdownProps` are passed to the real component without modification. The available contract includes:

| Prop Group | Props | Purpose |
| --- | --- | --- |
| Menu content | `groups`, `header`, `footer`, `onItemClick`, `variant`, `scrollFade`, `className` | Defines the actions and their presentation. |
| Trigger | `trigger`, `customTrigger`, `triggerAriaLabel`, `triggerClassName` | Controls the visible trigger and its accessibility label. |
| Placement | `contentClassName`, `align`, `side`, `sideOffset`, `avoidCollisions` | Controls dropdown positioning and styling. |
| Open state | `open`, `onOpenChange`, `onCloseAutoFocus` | Enables controlled or uncontrolled open behavior and close-focus handling. |
| Loading | `loading` | Lets the real dropdown represent a separate data-loading state after code loading. |
| Mobile behavior | `mobileDrillDown` | Enables submenu drill-down behavior on smaller screens. |

During the code-loading phase, only the trigger-related props needed to draw the fallback are consumed. Menu content and dropdown behavior are preserved for the eventual component.

## Hydration And Layout Stability

The wrapper deliberately chooses a conservative initial output:

1. The server returns no loaded component.
2. The browser's first render also returns no loaded component.
3. Both render the same inert trigger fallback.
4. The import begins after the first client commit.
5. The real menu replaces the fallback only after the implementation is available.

This design avoids using a client-only condition as the initial markup and avoids presenting an interactive control whose behavior has not loaded. The fallback's inline, non-shrinking layout also reduces movement in page action rows.

## Accessibility Behavior

The module's accessibility behavior is limited to the loading boundary and trigger configuration:

- The default trigger receives an accessible label through `triggerAriaLabel`, defaulting to `More actions` in `ActionsMenuTriggerButton`.
- A custom trigger is rendered as supplied, so callers are responsible for its accessible name and appropriate control semantics.
- The temporary fallback is inert and `aria-hidden` while loading.
- After loading, focus, keyboard navigation, submenu behavior, and close-focus policy belong to the loaded dropdown implementation and its supplied props.

An application should not rely on the fallback as an alternative menu. It is a short-lived loading surface only.

## Failure And Edge Considerations

The implementation contains no explicit rejection handler for the dynamic import. Consequently, callers should treat successful module loading as the supported path and surface build or deployment failures through the application's normal error boundary and monitoring mechanisms.

Other operational characteristics are intentional:

- The import is cached by the module-level promise after it starts.
- Listener cleanup occurs when a wrapper unmounts, preventing stale subscriptions.
- The loader notifies listeners after storing the component, so notified renders can observe the new value.
- The server snapshot is always `null`, ensuring that server output does not depend on a browser-only module cache.
- A menu that was already loaded remains available to later pages for the lifetime of the JavaScript module instance.

## Integration Guidance

Use `ActionsMenuDropdownOnDemand` where a page action area may or may not contain an actions dropdown. Pass the same props that would be passed to `ActionsMenuDropdown`; the wrapper is intended to be transparent after loading.

Recommended integration sequence:

1. Provide the action groups and item handlers.
2. Choose the default trigger or provide a complete custom trigger.
3. Set `triggerAriaLabel` when the default label does not describe the action set.
4. Configure placement only when the page layout requires it.
5. Use `open` and `onOpenChange` together for controlled state.
6. Treat the initial trigger as inert until the real menu appears.

Do not duplicate the dynamic import in each page. Doing so would bypass the module's shared promise and subscriber coordination.

## Testing Considerations

Tests for this module should verify observable behavior rather than implementation timing:

- The initial render produces the trigger fallback.
- The fallback is inert and hidden from assistive technology while loading.
- A custom trigger replaces the default trigger.
- The default trigger receives the configured label and class name.
- The dynamic import is initiated after mount when no component is loaded.
- Multiple instances share one import operation.
- All mounted instances switch to the real dropdown after resolution.
- Unmounted instances are removed from the listener set.
- Server and first client render use the same fallback shape.
- Loaded dropdown props are forwarded unchanged.

A test harness that resets module state between cases is important because `loaded`, `loading`, and `listeners` are module-level values.

## Ownership And Dependency Boundary

Ui Actions Menu On Demand belongs to the UI layer of `@flamingo-stack/openframe-frontend-core`. Its direct implementation dependencies are:

- [Actions menu source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/actions-menu.tsx) for the deferred dropdown and prop contract.
- [Actions menu trigger source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/actions-menu-trigger.tsx) for the default trigger.
- [Loading scope source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/loading-scope.tsx) for inert loading presentation.

The consuming frontend application owns page placement, menu data, action semantics, and any error-boundary strategy. The library module owns code-splitting, loading synchronization, initial rendering, and fallback behavior.
