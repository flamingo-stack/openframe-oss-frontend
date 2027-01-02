# Actions Menu Ui

## Purpose

Actions Menu Ui is the shared menu surface for OpenFrame interfaces. It provides reusable action-menu behavior for grouped actions, nested submenus, links, checkbox and radio-style choices, permission-aware disabled states, loading states, responsive layouts, keyboard navigation, collision-aware positioning, and overlay lifecycle coordination.

The module is provided by the `@flamingo-stack/openframe-frontend-core` package. OpenFrame OSS Frontend consumes the pinned frontend-core artifact at version `0.0.1124`; the implementation is maintained in the OpenFrame OSS Library rather than locally in this repository.

## Repository Structure

Actions Menu Ui is located in the shared frontend component tree:

```text
openframe-oss-lib/openframe-frontend-core/src/components
└── chat-utils
    └── icon-loading-utils
        └── actions-menu-ui
            ├── actions-menu-core
            ├── actions-menu-trigger-ui
            ├── actions-menu-on-demand-ui
            └── actions-menu-header-context-ui
```

The module contains 396 indexed components across the Actions Menu Ui area and its related descendants. The directly documented core sub-module is Actions Menu Core.

## Architecture Overview

Actions Menu Ui separates menu composition, trigger behavior, optional on-demand rendering, and header-specific context. Consumers provide action definitions and callbacks, while the shared components coordinate presentation and interaction.

```mermaid
flowchart TD
    Consumer["Feature or Page Consumer"] --> ActionsMenu["Actions Menu Ui"]
    ActionsMenu --> Core["Actions Menu Core"]
    ActionsMenu --> Trigger["Actions Menu Trigger Ui"]
    ActionsMenu --> OnDemand["Actions Menu On Demand Ui"]
    ActionsMenu --> HeaderContext["Actions Menu Header Context Ui"]
    Core --> Groups["Grouped Action Rows"]
    Core --> Submenus["Nested Submenus"]
    Core --> States["Loading and Disabled States"]
    Core --> Keyboard["Keyboard Navigation"]
    Core --> Overlay["Overlay Lifecycle"]
    Trigger --> Popup["Menu Popup"]
    OnDemand --> Popup
    HeaderContext --> Layout["Header-Specific Layout Context"]
```

## Runtime Data Flow

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Trigger as Actions Menu Trigger Ui
    participant Menu as Actions Menu Core
    participant Overlay as Overlay Coordination
    participant Handler as Action Handler

    Consumer->>Trigger: Provide trigger and menu configuration
    Trigger->>Menu: Open menu with action groups
    Menu->>Overlay: Register open overlay
    Menu-->>Consumer: Render grouped and interactive rows
    Consumer->>Menu: Select, toggle, or expand an action
    Menu->>Handler: Invoke callback or navigation intent
    Menu->>Overlay: Report close or lifecycle change
```

## Core Components

### Actions Menu Core

Actions Menu Core supplies the reusable, accessible menu primitives used by OpenFrame interfaces. Its public contracts include:

- `ActionsMenu`, which renders menu groups and action rows without owning the trigger or popup lifecycle.
- `ActionsMenuProps`, which describes groups, presentation, headers, scrolling, footers, and item-click behavior.
- `ActionsMenuDropdownProps`, which describes trigger, popup, responsive, loading, and controlled-state options.
- `ActionsMenuItemIconAction`, which describes an optional independent trailing action on a menu row.

The core implementation also handles row rendering, menu framing, submenu placement, overlay registration, keyboard behavior, and mobile drill-down behavior.

### Actions Menu Trigger Ui

Actions Menu Trigger Ui provides the trigger-side composition for opening an actions menu. It connects the visible trigger control with the menu popup while allowing the consuming feature to supply labels, icons, disabled state, and styling.

### Actions Menu On Demand Ui

Actions Menu On Demand Ui supports menus that should be mounted or activated only when needed. This keeps optional menu content out of the active interface until the consumer requests it.

### Actions Menu Header Context Ui

Actions Menu Header Context Ui provides header-specific context used by menu-aware controls, including components that need to adjust their presentation when rendered inside an actions-menu header.

## Component Boundaries

Actions Menu Ui is primarily a presentation and interaction layer:

- The consumer owns action data, permissions, business operations, and application navigation.
- The menu components own grouping, rendering, focus behavior, keyboard interaction, responsive presentation, and popup coordination.
- Callback actions are delegated back to the consumer.
- Links and navigation targets are supplied by the consumer rather than inferred by the menu.
- Overlay coordination is handled through the shared overlay infrastructure.

## Related Documentation

- **Actions Menu Core** — documents the reusable menu primitives, public contracts, grouped rows, nested menus, loading behavior, responsive layouts, keyboard navigation, and overlay lifecycle.
- **Actions Menu Trigger Ui** — documents trigger composition and popup activation.
- **Actions Menu On Demand Ui** — documents deferred menu mounting and activation.
- **Actions Menu Header Context Ui** — documents header-specific menu context.
- **Page Actions Ui** — documents higher-level page action orchestration that can render buttons, links, split buttons, submenu triggers, and overflow menus.
- **More Actions Menu Ui** — documents the deprecated overflow-menu API. New integrations should prefer the Actions Menu family where the required exports are available.

These related modules are supplied through the same `@flamingo-stack/openframe-frontend-core` artifact. No application-specific business action is defined by Actions Menu Ui itself.