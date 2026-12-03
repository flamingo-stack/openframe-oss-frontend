# Ui Page Actions

The Ui Page Actions module provides a responsive action-bar abstraction for page headers and mobile layouts. It turns a declarative list of page actions into appropriately sized buttons, split buttons, submenu triggers, overflow menus, loading placeholders, and a fixed mobile action bar.

The module is implemented by the OpenFrame Frontend Core artifact consumed by this application. Its source file is [`page-actions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/page-actions.tsx).

## Module Scope

Ui Page Actions is a leaf module in the supplied module tree. It has no child documentation modules. Its three identified core components are:

- `PageActions`: the responsive action-bar component.
- `PageActionsProps`: the configuration contract for variants, actions, selectors, styling, and loading behavior.
- `usePageActionsBottomPadding`: a layout helper for reserving space below pages that use mobile action bars.

The source also defines the supporting `PageActionButton` type and internal renderers for each responsive presentation.

## Architecture Overview

Ui Page Actions sits between page-level action declarations and lower-level shared UI primitives. The application supplies action metadata; the module selects the appropriate rendering strategy; shared buttons, menus, loading, navigation, tooltip, and layout contexts provide the final behavior.

```mermaid
flowchart LR
    Page["Page Configuration"] --> Actions["PageActions"]
    Actions --> Variant["Responsive Variant Renderer"]
    Variant --> Button["Button and SplitButton"]
    Variant --> Menu["Actions Menu"]
    Variant --> Loading["Loading and Inert States"]
    Variant --> Layout["Mobile and Layout Contexts"]
```

## Core Components

### PageActions

`PageActions` is the public React entry point. It accepts an action list and chooses one of three presentation variants:

- `icon-buttons`: icon actions remain visible on wider content areas; mobile uses one icon for a single action or merges actions into an overflow menu.
- `primary-buttons`: desktop uses labelled primary and outline buttons; mobile uses a fixed bottom action bar. In a narrow content area, secondary labelled actions can fold into an overflow menu.
- `menu-primary`: desktop combines an optional menu with primary buttons; mobile merges menu actions, page actions, and an optional selector into one overflow menu.

The default variant is `icon-buttons`.

### PageActionsProps

The main properties are:

| Property | Purpose |
| --- | --- |
| `variant` | Selects the responsive presentation strategy. |
| `actions` | Supplies the page action definitions. |
| `menuActions` | Supplies additional grouped menu items for the icon and menu-primary variants. |
| `selector` | Adds a view or mode selector. It is hidden on mobile for `icon-buttons` and becomes the overflow-menu header for `menu-primary`. |
| `className` | Adds classes to the generated desktop, compact, or mobile surfaces. |
| `loading` | Indicates that the action set is not known yet. It produces shape-appropriate skeletons or inert controls. |

### usePageActionsBottomPadding

`usePageActionsBottomPadding(variant)` returns `pb-40 md:pb-0` for `primary-buttons` and `menu-primary`. It returns an empty string for `icon-buttons`. Pages can apply this value to content so the fixed mobile bar does not cover the final content.

## Action Model

Each `PageActionButton` describes one action and can represent a button, link, split button, submenu trigger, or icon-only control.

### Labels And Accessibility

- `label` is the visible button text. Omitting it creates an icon-only action.
- `ariaLabel` supplies the accessible name for an icon-only action when no label exists.
- `icon` is rendered at the action glyph size and is retained when the action is moved into the mobile overflow menu.
- A tooltip can wrap the desktop control without changing the action behavior.

### Activation Modes

A regular action invokes `onClick`, navigates with `href`, or does both according to the underlying button contract. Link actions can control `prefetch` and `openInNewTab`.

A split action sets `iconAction`. The main half uses the action's label and primary activation properties; the icon half has its own icon, accessible name, activation, target, and disabled state. `mainDisabled` disables only the main half, while `disabled` disables the whole action.

A submenu action sets `submenu`. It renders as a single outline button with a trailing chevron and opens an on-demand actions menu. `submenu` is mutually exclusive with `iconAction` and with ordinary direct activation.

### Presentation Controls

- `variant` is restricted to page-action button variants. Media, table, chip, tab, and other specialized button variants are intentionally excluded.
- `disabled` and `loading` control the rendered control state.
- `showOnlyMobile` excludes an action from wider-screen action rows while retaining it for the mobile action model.
- `iconOnlyOnDesktop` hides a label on desktop but keeps the full label in the mobile overflow menu.

## Responsive Behavior

The module renders separate responsive surfaces rather than relying only on CSS to transform one control tree. This allows mobile and desktop to use different grouping, labels, and interaction density.

```mermaid
flowchart TD
    Start["Action Set"] --> Width{{"Viewport or Content Width?"}}
    Width -->|"Wide Content"| Desktop["Desktop Action Row"]
    Width -->|"Narrow Content"| Compact["Compact Content Row"]
    Width -->|"Mobile"| Mobile["Mobile Action Surface"]
    Desktop --> Mode["Variant Rules"]
    Compact --> Fold["Fold Secondary Actions When Needed"]
    Mobile --> Single["Single Icon, Overflow Menu, or Bottom Bar"]
```

### Icon Buttons

On wider content areas, `icon-buttons` renders each non-mobile-only action independently and appends `menuActions` as an overflow menu when present. If the action set is unknown and no menu exists, it renders a square icon skeleton.

On mobile:

- one direct action without a submenu or extra menu items becomes an icon-only control;
- multiple actions are flattened into one overflow menu;
- submenu children become sibling rows;
- a labelled parent contributes its label as the child description, preserving context without packing it into the child label;
- an explicitly unknown empty set renders an icon skeleton.

### Primary Buttons

On wide screens, actions are sorted so the accent action appears last, normally placing it at the right edge. The remaining actions keep their relative order. On a wide window with a narrow content area, non-accent labelled actions fold into a menu when more than one can be folded; accent and icon-only actions remain inline.

On mobile, all actions are placed in a fixed bottom bar. Labelled actions stretch to share the available width, while icon-only actions retain their intrinsic control size. The bar reports its measured height to the mobile action-bar system and moves above a composer dock when one is present.

### Menu Primary

On wider screens, `menu-primary` renders the selector, optional `menuActions`, and primary action buttons. Actions without an explicit variant are treated as accent actions in this presentation.

On mobile, page actions and menu actions are merged. The selector is supplied as the menu header so a mode switch remains reachable even when the title row has insufficient space.

## Rendering And Data Flow

```mermaid
sequenceDiagram
    participant Page as Page
    participant Actions as PageActions
    participant Renderer as Variant Renderer
    participant Primitive as Button or Menu
    participant Layout as Layout Context
    Page->>Actions: Pass actions, variant, and loading
    Actions->>Renderer: Select icon, primary, or menu-primary
    Renderer->>Renderer: Filter mobile-only and derive menu items
    Renderer->>Primitive: Render buttons, split buttons, menus, or skeletons
    Renderer->>Layout: Read loading, dock, and mobile coverage state
    Layout-->>Renderer: Return current layout constraints
    Renderer-->>Page: Display responsive action surface
```

The action conversion path is deliberately separate from the desktop rendering path. `actionToMenuItems` preserves labels, links, disabled state, icon actions, and submenu children when actions move into the overflow menu. Filled button icons are re-tinted for dark menu rows, while outline and transparent icons retain their caller styling.

## Loading Semantics

Ui Page Actions distinguishes between a known action set rendered inside a loading scope and an unknown action set explicitly marked with `loading`.

- A loading scope makes known controls inert while preserving their real labels, dimensions, and icons.
- `loading` on `PageActions` means the caller does not yet know which actions exist. An empty action list then produces a shape-appropriate skeleton.
- `loading` does not convert a known, non-empty action list into a generic placeholder. The real controls are drawn and made inert.
- Overflow menus receive the loading state so their trigger is also non-interactive while the action set is being resolved.

This behavior prevents a page from exposing an action based on incomplete record data while avoiding layout shifts for actions whose shape is already known.

```mermaid
flowchart TD
    Read["Read Action State"] --> Known{{"Action Set Known?"}}
    Known -->|"Yes"| Draw["Draw Real Controls"]
    Draw --> Scope{{"Loading Scope Active?"}}
    Scope -->|"Yes"| Inert["Keep Shape, Make Inert"]
    Scope -->|"No"| Live["Keep Controls Live"]
    Known -->|"No"| Empty{{"Action List Empty?"}}
    Empty -->|"Yes"| Skeleton["Draw Variant Skeleton"]
    Empty -->|"No"| RealInert["Draw Real Controls as Inert"]
```

## Mobile Action Bar Coordination

The fixed bar used by `primary-buttons` participates in several layout contracts:

1. `useComposerDockHeight` moves the bar above a docked composer after hydration.
2. `useReportMobileActionBar` reports the bar element so surrounding layout can reserve its measured height.
3. `useMobileActionBarCovered` makes the bar invisible when another surface covers it, while retaining its layout space.
4. `useHydrated` prevents a client-only dock measurement from changing the server-rendered markup during hydration.

The bar uses a fixed mobile-only surface with a border, card background, elevated stacking order, and full-width placement. The helper returned by `usePageActionsBottomPadding` complements this by reserving bottom content space on pages that use the fixed bar.

## Dependencies And Integration

Ui Page Actions is supplied at runtime by `@flamingo-stack/openframe-frontend-core`, consumed by this application at preview version `0.0.977` from the recorded package URL [`@flamingo-stack/openframe-frontend-core@0.0.977`](https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977). The implementation composes these library facilities:

| Dependency Area | Role In Ui Page Actions |
| --- | --- |
| Button primitives | Render regular buttons, links, icon buttons, and split buttons. |
| Actions menu primitives | Render on-demand desktop and mobile overflow menus. |
| Loading scope | Read page or record loading state and make known controls inert. |
| Unified skeleton | Preserve the expected icon or labelled control shape for unknown action sets. |
| App layout context | Read composer dock height for the mobile bar. |
| Mobile action-bar hooks | Report the bar and detect when another surface covers it. |
| Tooltip primitives | Add zero-delay desktop hover tooltips when requested. |
| Class-name utility | Combine responsive, variant, and caller-provided classes. |

The module itself does not fetch records, decide permissions, or perform action mutations. Callers own those concerns and pass the resulting visibility, disabled, loading, navigation, and callback values.

```mermaid
flowchart LR
    Caller["Page or Feature"] --> Contract["PageActionButton and PageActionsProps"]
    Contract --> Core["OpenFrame Frontend Core"]
    Core --> Controls["Button Primitives"]
    Core --> Menus["Actions Menu Primitives"]
    Core --> State["Loading and Layout Hooks"]
    Core --> Surface["Responsive Page Action Surface"]
```

## Accessibility And Interaction Guidance

- Provide `ariaLabel` whenever an action has no visible `label`, unless the underlying control receives an equivalent accessible name through another mechanism.
- Keep labels short enough for the intended desktop and mobile surfaces; use `tooltip` to add supporting context without replacing the accessible name.
- Use `disabled` for actions that cannot be used and `loading` for actions whose operation is in progress. Use `PageActionsProps.loading` when the existence of the action itself is unresolved.
- Prefer `submenu` for a single menu-opening target and `iconAction` only when the main and secondary targets represent independent operations.
- Use `openInNewTab` only for actions whose navigation semantics justify leaving the current page, and supply meaningful link text or accessible labels.

## Maintenance Considerations

When changing this module, preserve the distinction between the three loading cases: known and live, known and inert, and unknown with a skeleton. Changes to responsive breakpoints should be reviewed together with the duplicated desktop, compact, and mobile render trees. Changes to the mobile bar should also account for hydration, composer docking, covered surfaces, and the bottom-padding helper.

The source of truth for implementation details is the versioned [`page-actions.tsx` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/page-actions.tsx).