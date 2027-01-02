# Actions Menu Header Context Ui

The Actions Menu Header Context Ui module provides a small React context hook that tells a control whether it is being rendered inside the header row of an Actions Menu. The context allows controls to adapt their visual framing when they move between a normal page title bar and the compact header area of a mobile actions menu.

The module is implemented in the OpenFrame Frontend Core library and consumed by applications in the OpenFrame OSS Frontend repository through the `@flamingo-stack/openframe-frontend-core` artifact.

Source: [Actions Menu Header Context Ui source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/actions-menu-header-context.ts)

## Purpose and Scope

Actions Menu Header Context Ui has one responsibility: expose whether the current render is inside an Actions Menu header row.

It does not:

- Render a menu, dropdown, button, or header.
- Manage menu state, open and close behavior, or keyboard navigation.
- Define the header layout or the menu row border and rounding.
- Import the complete Actions Menu dropdown implementation.

This narrow boundary is intentional. A control can read the context without pulling the complete dropdown stack into every bundle that renders that control.

## Architecture Overview

The module consists of a context value and a consumer hook. The Actions Menu implementation owns the provider boundary. A descendant control calls the hook and receives a boolean value.

```mermaid
flowchart LR
    ActionsMenu["Actions Menu"] -->|"provides header context"| HeaderControl["Header Control"]
    HeaderControl -->|"calls useIsInActionsMenuHeader"| HeaderContext["Actions Menu Header Context Ui"]
    HeaderContext -->|"returns boolean"| HeaderControl
    ActionsMenu -->|"renders through"| MenuSurface["Menu Surface"]
```

The module is therefore an integration point between menu layout and reusable controls:

1. An Actions Menu header establishes the context value for its descendants.
2. A descendant control reads the value with `useIsInActionsMenuHeader`.
3. The control chooses its header-specific presentation when the value is `true`.
4. Outside the provider, the context defaults to `false`, so the same control keeps its ordinary presentation.

## Core Components

### Actions Menu Header Context

`ActionsMenuHeaderContext` is a React context initialized with `false`.

The default expresses the normal case: a control is not in an Actions Menu header unless an enclosing Actions Menu explicitly provides the header context. This also makes the hook safe for use in ordinary page layouts where no provider is present.

### useIsInActionsMenuHeader

`useIsInActionsMenuHeader(): boolean` is the module's public hook. It delegates to React's `useContext` and returns the current `ActionsMenuHeaderContext` value.

The hook is a read-only signal. It does not change context state, subscribe to menu events, or perform layout work.

## Header Presentation Contract

The source documentation describes the visual contract expected by controls that consume this hook. Controls that normally draw their own frame can render flush inside the Actions Menu header:

- No additional border.
- No additional radius.
- A fixed 40px height.
- The menu row supplies the outer border and rounding.
- Inner 4px padding remains available.
- Segment gap and segment radius remain available where the control uses segmented presentation.

The hook does not enforce any of these styles. It only identifies the environment in which the consuming control should apply them.

```mermaid
flowchart TD
    Render["Control Render"] --> ContextCheck{{"Inside Actions Menu Header?"}}
    ContextCheck -->|"No"| PageFrame["Use normal page or title-bar framing"]
    ContextCheck -->|"Yes"| HeaderFrame["Use flush header framing"]
    HeaderFrame --> MenuFrame["Rely on menu row border and rounding"]
    PageFrame --> ControlOutput["Render reusable control"]
    MenuFrame --> ControlOutput
```

## Component Interaction

The interaction is intentionally one-directional. The Actions Menu or its header composition provides the environment; controls consume the environment. The consumer does not need to know how the menu is opened or whether it is rendered in a dropdown, sheet, or another surface.

```mermaid
sequenceDiagram
    participant Menu as Actions Menu
    participant Context as Header Context
    participant Control as Reusable Control
    Menu->>Context: Provide header-row value
    Control->>Context: Read useIsInActionsMenuHeader()
    Context-->>Control: Return true or false
    Control->>Control: Select header or normal framing
    Control-->>Menu: Render adapted control
```

The companion Actions Menu components in the surrounding UI package have separate responsibilities:

- `ActionsMenu` renders grouped menu items and accepts a header region.
- `ActionsMenuTriggerButton` supplies a conventional icon trigger for opening the menu.
- `ActionsMenuDropdownOnDemand` loads the dropdown implementation on demand and displays a loading-safe trigger until it is available.
- Actions Menu Header Context Ui supplies the environment signal used by controls rendered in the header region.

Keeping these concerns separate prevents a presentational control from depending on menu loading and dropdown behavior.

## Rendering and Data Flow

The context carries only one piece of data: a boolean. There is no network request, persistence layer, event bus, or asynchronous operation in this module.

```mermaid
flowchart TD
    Provider["Actions Menu Header Provider"] --> Value["Boolean context value"]
    Value --> Hook["useIsInActionsMenuHeader"]
    Hook --> Decision{{"Value is true?"}}
    Decision -->|"Yes"| Compact["Apply compact header presentation"]
    Decision -->|"No"| Default["Apply default presentation"]
```

### Default Path

When no provider is present, React returns the context's default value, `false`. A control therefore behaves as a normal page or title-bar control.

### Header Path

When an Actions Menu header provides the context as `true`, a descendant control receives `true` from the hook and can remove its own frame while retaining the menu's framing.

## Integration Model

Actions Menu Header Context Ui is a library-level UI primitive rather than an application feature. The OpenFrame OSS Frontend application receives it through the OpenFrame Frontend Core package.

```mermaid
flowchart LR
    FrontendApp["OpenFrame OSS Frontend"] -->|"consumes"| CorePackage["OpenFrame Frontend Core"]
    CorePackage --> HeaderModule["Actions Menu Header Context Ui"]
    HeaderModule --> ConsumerControl["Header-aware control"]
    CorePackage --> ActionsMenuModule["Actions Menu implementation"]
    ActionsMenuModule -->|"provides context boundary"| HeaderModule
```

The repository ecosystem records the frontend-core package as an npm dependency pinned to the prerelease package URL ending in `@0.0.1124`. The module source itself belongs to the `openframe-oss-lib` repository, so source-level changes should be reviewed there and then consumed through the dependency update in the application.

## Usage Pattern

A header-aware control imports the hook from the frontend core package, reads the boolean during render, and uses the result to select its class names or layout props.

```typescript
import { useIsInActionsMenuHeader } from '@flamingo-stack/openframe-frontend-core';

export function HeaderAwareControl() {
  const isInActionsMenuHeader = useIsInActionsMenuHeader();

  return (
    <Control
      flush={isInActionsMenuHeader}
      className={isInActionsMenuHeader ? 'h-10 rounded-none border-0' : undefined}
    />
  );
}
```

The exact styling API belongs to the consuming control. The module guarantees only the boolean environment signal; it does not prescribe a `flush` prop or a particular class naming convention.

## Lifecycle and Failure Behavior

The hook is synchronous and render-safe:

1. React renders the consuming control.
2. The hook reads the nearest context value.
3. The control derives its presentation from that value.
4. React commits the resulting markup.

There is no loading state or error path owned by Actions Menu Header Context Ui. If a provider is omitted, the hook returns `false` rather than throwing. If a provider changes its value, React re-renders consumers so they can update their presentation.

## Design Constraints

### Minimal Dependency Surface

The module imports only React's `createContext` and `useContext`. It does not import `actions-menu.tsx`, dropdown primitives, or trigger components. This keeps the context reusable and avoids unnecessarily expanding bundles for controls that only need to inspect the header environment.

### Layout Ownership

The menu owns the outer frame. A consuming control owns its own adaptive styling. This division prevents duplicate borders and radii when a control is placed inside the menu header while preserving the control's standalone appearance elsewhere.

### Safe Standalone Rendering

The `false` default means controls can use the hook in both contexts without requiring every caller to add a provider. This supports progressive adoption and avoids special setup for normal page usage.

## Testing Considerations

Tests for consumers should cover both context states:

- Render the control without a provider and verify its ordinary framing.
- Render the control under a provider with `true` and verify its flush header framing.
- If the consumer supports dynamic movement between surfaces, change the provider value and verify that the presentation updates.
- Verify that the hook returns a boolean and does not require the Actions Menu dropdown or trigger implementation to be loaded.

Tests for the context module itself can remain small because its behavior is limited to default-value and provider-value propagation.

## Maintenance Guidance

When changing this module or its visual contract:

1. Preserve `false` as the standalone default unless every consumer is guaranteed to render under a provider.
2. Keep the module independent from the full Actions Menu implementation.
3. Update consumer styling when changing the header framing contract, especially the 40px height, border, radius, or padding expectations.
4. Verify both desktop/title-bar and mobile-menu placements for controls that consume the hook.
5. Keep source references aligned with the version of OpenFrame Frontend Core actually consumed by the application.

## Summary

Actions Menu Header Context Ui is a deliberately small React integration primitive. It exposes `useIsInActionsMenuHeader`, which returns whether a control is rendered in an Actions Menu header row. The hook allows one reusable control to preserve its normal frame in a page title bar and switch to flush, menu-owned framing in a compact actions menu, without coupling that control to the menu's dropdown implementation.
