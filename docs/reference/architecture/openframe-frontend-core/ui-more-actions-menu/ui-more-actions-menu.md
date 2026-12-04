# Ui More Actions Menu

The Ui More Actions Menu module provides a compact, reusable overflow menu for presenting secondary actions behind an ellipsis trigger. It is implemented in the shared OpenFrame frontend core library and consumed by this repository through the pinned `@flamingo-stack/openframe-frontend-core` package.

The module is intentionally small: it defines the item and menu prop contracts and renders a Radix-based dropdown with either action buttons or navigational links. The implementation is deprecated and is being phased out in favor of the newer Actions Menu family.

## Module Scope

| Area | Details |
| --- | --- |
| Source module | `openframe-frontend-core/src/components/ui/more-actions-menu.tsx` |
| Published artifact | `@flamingo-stack/openframe-frontend-core` |
| Consumed version | `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977` |
| Runtime boundary | Client-side React component |
| Primary role | Render compact overflow actions and navigation links |
| Status | Deprecated; migrate to the Actions Menu family |

The source file is maintained in the upstream library repository: [more-actions-menu.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/more-actions-menu.tsx).

## Responsibilities

The Ui More Actions Menu module is responsible for:

- Exposing the `MoreActionsItem` item contract.
- Exposing the `MoreActionsMenuProps` menu configuration contract.
- Providing a default ellipsis icon trigger.
- Supporting a caller-supplied trigger element.
- Rendering action items as dropdown menu entries with click handlers.
- Rendering items with `href` values as real links.
- Supporting disabled and danger presentation states.
- Forwarding placement, styling, controlled-open, and focus-restoration options to the dropdown primitives.

It does not own the business operations invoked by menu items. Callers provide `onClick` handlers or destination URLs, and the menu delegates activation to those callers.

## Architecture Overview

The component is an adapter around the UI Kit's dropdown primitives. The menu owns item normalization and rendering decisions, while the underlying dropdown controls menu behavior such as opening, positioning, keyboard interaction, and focus management.

```mermaid
flowchart LR
    Consumer["Feature Consumer"] --> Menu["MoreActionsMenu"]
    Menu --> Trigger["DropdownMenuTrigger"]
    Menu --> Content["DropdownMenuContent"]
    Content --> Item["DropdownMenuItem"]
    Item --> ButtonItem["Action Item"]
    Item --> LinkItem["Link Item"]
    Trigger --> Button["Default Button"]
    Button --> Ellipsis["Ellipsis Icon"]
    LinkItem --> Navigation["Application Navigation"]
    ButtonItem --> Handler["Caller onClick Handler"]
```

### Component Relationships

- `MoreActionsMenu` composes `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, and `DropdownMenuItem`.
- The default trigger is a UI Kit `Button` with an `Ellipsis01Icon`.
- The link branch composes `DropdownMenuItem` with the library's Next.js link shim.
- The `cn` utility combines the module's default content styles with caller-provided classes.
- The menu receives item data from the consuming feature and does not fetch or persist data.

## Public Contracts

### More Actions Item

`MoreActionsItem` describes one entry in the menu.

| Property | Type | Purpose |
| --- | --- | --- |
| `label` | `string` | Visible item text. |
| `onClick` | `() => void` | Optional activation callback. It is used for action items and may also run for links. |
| `href` | `string` | Optional destination. When present, the item renders as a real link. |
| `openInNewTab` | `boolean` | Opens an `href` item in a new tab when true. Relevant only to link items. |
| `icon` | `React.ReactNode` | Optional leading icon or custom visual. |
| `disabled` | `boolean` | Prevents activation and applies disabled semantics and styling. |
| `danger` | `boolean` | Applies the error color to the item's icon. |

The contract allows an item to contain both `href` and `onClick`. In that case, the link remains the primary navigation mechanism and the callback is invoked during an enabled link click before navigation proceeds.

### More Actions Menu Props

`MoreActionsMenuProps` configures the menu surface and trigger.

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `items` | `MoreActionsItem[]` | Required | Entries rendered in order. |
| `align` | `'start' \| 'center' \| 'end'` | `'end'` | Horizontal alignment relative to the trigger. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | `'bottom'` | Preferred side of the trigger for the menu. |
| `sideOffset` | `number` | `6` | Distance between the trigger and menu surface. |
| `className` | `string` | Default trigger classes | Classes for the default trigger. |
| `contentClassName` | `string` | Default content classes | Additional classes for the dropdown surface. |
| `ariaLabel` | `string` | `'More actions'` | Accessible label for the default trigger. |
| `trigger` | `React.ReactNode` | Ellipsis button | Replaces the default trigger when supplied. |
| `open` | `boolean` | Uncontrolled | Controlled open state. |
| `onOpenChange` | `(open: boolean) => void` | Optional | Receives controlled-state changes. |
| `onCloseAutoFocus` | `(event: Event) => void` | Optional | Controls focus restoration when the menu closes. |

The source API documents `onCloseAutoFocus`, although the current function destructuring forwards only the open-state and visual props shown in the implementation. Consumers should verify the installed library revision before relying on that callback behavior.

## Rendering Model

The menu renders every item in the order supplied by the caller. Each item shares a common visual treatment and is separated by a bottom border except for the last entry.

```mermaid
flowchart TD
    Start["Render Menu"] --> ReadItems["Read Items Array"]
    ReadItems --> HasHref{"Has href?"}
    HasHref -->|"Yes"| LinkEntry["Render Link Entry"]
    HasHref -->|"No"| ActionEntry["Render Action Entry"]
    LinkEntry --> DisabledLink{"Disabled?"}
    DisabledLink -->|"Yes"| BlockLink["Prevent Default and Stop Propagation"]
    DisabledLink -->|"No"| Navigate["Run Optional Handler and Navigate"]
    ActionEntry --> DisabledAction{"Disabled?"}
    DisabledAction -->|"Yes"| IgnoreAction["Dropdown Item Remains Disabled"]
    DisabledAction -->|"No"| RunAction["Stop Propagation and Run Handler"]
    BlockLink --> NextItem["Render Next Item"]
    Navigate --> NextItem
    IgnoreAction --> NextItem
    RunAction --> NextItem
    NextItem --> MoreItems{"More Items?"}
    MoreItems -->|"Yes"| HasHref
    MoreItems -->|"No"| Complete["Menu Content Complete"]
```

### Default Trigger

When `trigger` is not provided, the component renders an outline, icon-sized `Button` containing `Ellipsis01Icon` at size 24. The default accessible name is `More actions`, and callers can replace it with `ariaLabel`.

When `trigger` is provided, it replaces the default button entirely. The caller is then responsible for supplying suitable semantics, including an accessible name and interactive behavior appropriate to the supplied element.

### Menu Surface

The dropdown content uses the following baseline behavior and presentation:

- Minimum width of 200 pixels.
- Rounded corners with a four-pixel radius.
- A border using the ODS border token.
- Card background styling.
- No internal padding at the content level.
- Six pixels of default separation from the trigger.
- Caller classes merged through `contentClassName`.

The menu's item surface uses ODS background, hover, border, text, and error tokens. Icons receive a six-unit size and do not shrink. Danger affects the icon color only; the label continues to use the primary text color.

## Activation And Navigation Behavior

### Action Items

Items without `href` are rendered as `DropdownMenuItem` entries with an `onClick` handler. The handler stops propagation and invokes the item's callback only when the item is not disabled.

If the item is disabled, the dropdown primitive receives `disabled={true}` and the callback is not invoked.

### Link Items

Items with `href` are rendered through the library's link shim and remain real anchor elements in the DOM. This preserves ordinary link behavior and makes the destination visible to browser tooling and crawlers.

For enabled links:

1. The item receives the configured destination.
2. `target="_blank"` is added when `openInNewTab` is true.
3. `rel="noopener noreferrer"` is added when a new tab is requested.
4. An optional `onClick` callback runs through the same propagation-stopping helper.
5. Navigation continues normally unless the callback or another browser condition prevents it.

For disabled links, the component sets `aria-disabled`, removes the item from normal tab order with `tabIndex={-1}`, prevents the default navigation, and stops propagation.

### Event Flow

```mermaid
sequenceDiagram
    participant User
    participant Trigger
    participant Menu
    participant Entry
    participant Consumer
    User->>Trigger: Activate ellipsis or custom trigger
    Trigger->>Menu: Open dropdown
    User->>Entry: Choose an item
    Entry->>Menu: Dispatch menu selection
    alt Item is disabled
        Menu-->>Entry: Suppress activation
    else Item is an action
        Entry->>Consumer: Invoke onClick
    else Item is a link
        Entry->>Consumer: Invoke optional onClick
        Entry-->>User: Navigate to href
    end
    Menu-->>Trigger: Restore focus on close
```

## Controlled And Uncontrolled Usage

The component passes `open` and `onOpenChange` to `DropdownMenu`. Without `open`, the underlying dropdown manages its own state. With `open` and `onOpenChange`, the caller owns the open state and must update it when the callback fires.

This makes the component suitable for both simple overflow menus and views that coordinate menu visibility with other UI state. Focus restoration can be customized through `onCloseAutoFocus` when supported by the installed implementation.

## Integration Guidance

Use the module when maintaining an existing consumer that already depends on the deprecated API and needs a small set of secondary actions. Prefer the newer Actions Menu family for new work because it is the documented replacement and supports a broader model, including grouped items, checkboxes, and submenus.

When configuring an item:

- Use `onClick` for in-place operations such as toggles, deletion, or opening a dialog.
- Use `href` for navigation so the item is represented by a real link.
- Set `openInNewTab` only for destinations that should intentionally leave the current view.
- Set `disabled` when the action is unavailable, rather than silently omitting feedback.
- Set `danger` for destructive or high-risk actions; remember that the current implementation colors the icon, not the label.
- Provide `trigger` only when the default ellipsis button does not fit the surrounding interaction design.
- Prefer `contentClassName` for surface customization rather than escalating z-index values. The source comments recommend using a portal-container context when the menu must appear above a drawer or modal.

## Accessibility Considerations

The dropdown primitives provide the core menu interaction model. Consumers should preserve that model by supplying meaningful labels and by keeping item labels concise and action-oriented.

Important behaviors include:

- The default trigger has an accessible `aria-label`.
- Disabled action entries use the dropdown item's disabled state.
- Disabled links expose `aria-disabled` and are removed from normal tab order.
- Link items retain anchor semantics instead of being converted into button-only actions.
- Custom triggers do not automatically inherit the default trigger's accessible label, so callers must label them appropriately.
- `onCloseAutoFocus` exists to support focus-management cases where returning focus to the trigger is undesirable.

## Dependency And Runtime Boundaries

The module has no direct data, network, storage, or server dependencies. Its runtime dependencies are UI composition primitives supplied by the same frontend core artifact.

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Package["Frontend Core Package"]
    Package --> More["Ui More Actions Menu"]
    More --> Dropdown["Radix Dropdown Menu Adapter"]
    More --> LinkShim["Next Link Shim"]
    More --> ButtonPrimitive["UI Kit Button"]
    More --> Icon["Ellipsis Icon"]
    More --> ClassNames["Class Name Utility"]
    Dropdown --> Browser["Browser Focus and Pointer Events"]
    LinkShim --> Browser
```

Because the component is supplied by `@flamingo-stack/openframe-frontend-core`, behavior in this repository is determined by the resolved package revision rather than by a local implementation file. The source reference above identifies the documented implementation revision.

## Deprecation And Migration

`MoreActionsItem` and `MoreActionsMenuProps` are marked deprecated in the source. The replacement is the Actions Menu family, specifically `ActionsMenuItem` with `ActionsMenuDropdown` and its associated props.

Migration planning should account for the following equivalences:

| Existing capability | Replacement direction |
| --- | --- |
| `items` | Convert to the Actions Menu item model. |
| `trigger` | Map to the replacement's custom-trigger option. |
| `open` and `onOpenChange` | Preserve as controlled menu state. |
| `onCloseAutoFocus` | Preserve where focus coordination requires it. |
| `danger` | Map to the replacement's danger item styling. |
| `href` and new-tab behavior | Recreate using the replacement's link-capable item configuration. |
| Flat item list | Optionally evolve into grouped items, checkboxes, or submenus. |

A migration should be validated against the installed frontend core version because the old component's declared API and its current implementation are not perfectly identical: `onCloseAutoFocus` is declared in `MoreActionsMenuProps`, but the shown function implementation does not destructure or forward it.

## Operational Notes

- Menu entries are keyed with a combination of `label` and array index. Duplicate labels are therefore supported, provided their positions are stable.
- The component does not catch exceptions from caller-provided `onClick` handlers.
- The component does not confirm destructive actions; callers must provide confirmation behavior themselves.
- The component does not close or reset external dialogs, drawers, or application state after an action. Those concerns belong to the caller or the invoked handler.
- New-tab links receive `noopener noreferrer` for opener isolation.
- The menu's default visual tokens come from the OpenFrame design system and should be treated as shared styling contracts rather than feature-specific colors.

## Summary

The Ui More Actions Menu module is a lightweight, client-side overflow-menu adapter. It turns a list of typed items into a positioned dropdown, chooses between action and link semantics, applies disabled and danger states, and exposes controlled-state hooks for integration. It remains useful for compatibility, but new development should use the replacement Actions Menu family from the shared frontend core library.
