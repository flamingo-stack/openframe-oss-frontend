# More Actions Menu Ui

The More Actions Menu Ui module provides a compact, reusable overflow menu for secondary actions. It renders an ellipsis-triggered dropdown, supports both application callbacks and navigational links, and exposes positioning, accessibility, styling, focus, and controlled-state options.

The module is implemented in the OpenFrame OSS Library rather than in the application repository. OpenFrame OSS Frontend consumes it through the pinned `@flamingo-stack/openframe-frontend-core` package.

> **Deprecation:** `MoreActionsMenu` and its associated types are deprecated. New code should use the `ActionsMenu` family, specifically `ActionsMenuDropdown` and `ActionsMenuItem`, when those exports are available in the consuming application.

## Module Scope

The module contains one runtime component and two public TypeScript contracts:

| Symbol | Kind | Responsibility |
| --- | --- | --- |
| `MoreActionsMenu` | React component | Composes the trigger, dropdown content, and item rendering. |
| `MoreActionsItem` | Type | Describes a callback action, link action, icon, and disabled or dangerous state. |
| `MoreActionsMenuProps` | Interface | Configures items, menu placement, trigger customization, controlled state, and focus behavior. |

The source of truth is [`more-actions-menu.tsx` in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/more-actions-menu.tsx).

## Architecture Overview

More Actions Menu Ui is a thin composition layer over the UI Kit dropdown primitives. It does not own application data, perform navigation itself, or define a separate menu state machine. Instead, it translates item configuration into Radix-style dropdown items and delegates open state and focus management to the underlying primitives.

```mermaid
flowchart TD
    Consumer["Application Consumer"] --> Menu["MoreActionsMenu"]
    Menu --> Trigger["DropdownMenuTrigger"]
    Menu --> Content["DropdownMenuContent"]
    Trigger --> DefaultButton["Button with Ellipsis Icon"]
    Trigger --> CustomTrigger["Optional Custom Trigger"]
    Content --> ItemMap["Items Array Mapping"]
    ItemMap --> LinkItem["Link Item"]
    ItemMap --> ButtonItem["Button Item"]
    LinkItem --> NextLink["Next Link Shim"]
    ButtonItem --> Callback["onClick Callback"]
    Menu --> Dropdown["DropdownMenu State and Focus"]
```

### Dependency Boundaries

| Dependency | Role in the module |
| --- | --- |
| `DropdownMenu` | Owns menu open state and open-state change notifications. |
| `DropdownMenuTrigger` | Connects the trigger element to the dropdown behavior and uses `asChild` to preserve the supplied trigger. |
| `DropdownMenuContent` | Positions and renders the popup, and receives focus-restoration behavior. |
| `DropdownMenuItem` | Provides item semantics, keyboard interaction, and disabled handling. |
| `Button` | Supplies the default outline icon-button trigger. |
| `Ellipsis01Icon` | Supplies the default visual affordance for additional actions. |
| `Link` from the embed shims | Renders navigational items as real anchor elements while preserving the host application's link behavior. |
| `cn` | Merges the default dropdown content class with an optional caller-provided class. |

These dependencies are imported from the OpenFrame OSS Library's UI and embed-shim layers. They are assembled into the published `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend.

## Public API

### `MoreActionsItem`

Each entry in the `items` array has the following shape:

| Property | Type | Required | Behavior |
| --- | --- | --- | --- |
| `label` | `string` | Yes | Visible item text. It is rendered with the UI Kit `text-h4` typography class. |
| `onClick` | `() => void` | No | Callback for an action item, or an optional callback executed alongside a link navigation. |
| `href` | `string` | No | Selects the link rendering path. The item becomes a real anchor through the Next.js link shim. |
| `openInNewTab` | `boolean` | No | When used with `href`, sets the target to `_blank` and adds `noopener noreferrer`. |
| `icon` | `React.ReactNode` | No | Optional leading content. SVG descendants receive consistent size and shrink classes. |
| `disabled` | `boolean` | No | Prevents activation and applies disabled accessibility and visual behavior. |
| `danger` | `boolean` | No | Changes the icon color to the error token. It does not itself block activation or style the label as destructive. |

An item should normally use either `onClick` or `href`. Supplying both is supported for link items when an application needs a side effect before navigation.

### `MoreActionsMenuProps`

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `items` | `MoreActionsItem[]` | None | Ordered entries rendered in the dropdown. |
| `align` | `'start' \| 'center' \| 'end'` | `'end'` | Horizontal alignment relative to the trigger. |
| `side` | `'top' \| 'right' \| 'bottom' \| 'left'` | `'bottom'` | Preferred side on which the popup opens. |
| `sideOffset` | `number` | `6` | Distance between the trigger and popup. |
| `className` | `string` | Default trigger classes | Replaces the default trigger button class string when no custom trigger is supplied. |
| `contentClassName` | `string` | None | Appends classes to the dropdown content after the default surface classes. |
| `ariaLabel` | `string` | `'More actions'` | Accessible label for the default trigger button. |
| `trigger` | `React.ReactNode` | None | Replaces the default ellipsis button. It is rendered through `DropdownMenuTrigger` with `asChild`. |
| `open` | `boolean` | Uncontrolled | Provides controlled open state. |
| `onOpenChange` | `(open: boolean) => void` | None | Receives open-state changes and should be paired with `open` for controlled usage. |
| `onCloseAutoFocus` | `(event: Event) => void` | None | Receives the dropdown content's close-focus event. Calling `preventDefault()` suppresses Radix focus restoration to the trigger. |

The component destructures `onCloseAutoFocus` and forwards it to `DropdownMenuContent`. This preserves the focus-management escape hatch described by the public contract.

## Rendering Model

The component always renders a `DropdownMenu` containing a trigger and content. If no custom trigger is passed, the trigger is an outline, icon-sized `Button` containing the 24-pixel ellipsis icon. The default trigger uses the `More actions` accessible label and OpenFrame design tokens for its border, surface, hover state, and icon color.

The content receives these default classes:

- Minimum width of 200 pixels.
- Four-pixel corner radius.
- OpenFrame border and card background tokens.
- No internal padding.

The caller can extend those styles with `contentClassName`. The menu does not escalate z-index itself. In overlays such as drawers or modals, the source recommends using a `PortalContainerContext` provider around the surface rather than solving layering with arbitrary z-index changes.

```mermaid
flowchart LR
    Props["MoreActionsMenuProps"] --> TriggerChoice{{"Custom trigger provided?"}}
    TriggerChoice -->|"Yes"| Custom["Caller trigger"]
    TriggerChoice -->|"No"| Default["Outline ellipsis button"]
    Props --> Placement["align, side, sideOffset"]
    Placement --> Popup["Dropdown content placement"]
    Props --> ContentStyle["contentClassName"]
    ContentStyle --> Popup
    Items["items"] --> RenderChoice{{"href provided?"}}
    RenderChoice -->|"Yes"| Anchor["Dropdown item with anchor"]
    RenderChoice -->|"No"| Action["Dropdown item with callback"]
```

## Item Activation Flow

Items are mapped in their original order. React keys combine the label and array index, so duplicate labels are allowed but should be avoided when stable identity matters.

```mermaid
sequenceDiagram
    participant User
    participant Menu as MoreActionsMenu
    participant Dropdown as DropdownMenuItem
    participant Target as Link or Button Action
    User->>Menu: Open the overflow menu
    Menu->>Dropdown: Render configured item
    User->>Dropdown: Select item by pointer or keyboard
    alt Item is disabled
        Dropdown-->>Target: Block activation
    else Item has href
        Dropdown->>Target: Preserve link navigation
        Target-->>Menu: Invoke optional onClick side effect
    else Item has no href
        Dropdown->>Target: Run handleActivate
        Target-->>Menu: Invoke onClick when enabled
    end
    Menu-->>User: Close menu and restore focus by default
```

### Link Items

When `href` is present, the component renders `DropdownMenuItem` with `asChild` and places the link shim inside it. This produces a real anchor in the DOM, which is useful for browser navigation and crawler visibility.

For enabled links:

1. The link keeps its normal navigation behavior.
2. If `onClick` is provided, the click handler stops propagation and invokes the callback.
3. `openInNewTab` adds `_blank` and `noopener noreferrer`.

For disabled links:

1. `aria-disabled` is set.
2. `tabIndex` is set to `-1`.
3. The click handler prevents navigation and stops propagation.
4. The dropdown item also receives `disabled`.

### Callback Items

When `href` is absent, the component renders a normal `DropdownMenuItem` with `handleActivate`. The handler stops propagation and invokes `item.onClick` only when the item is not disabled. The disabled flag is also passed to the dropdown primitive, allowing the primitive to apply its interaction and accessibility behavior.

## State and Focus Management

The menu supports both uncontrolled and controlled usage:

- **Uncontrolled:** Omit `open` and optionally respond to `onOpenChange`.
- **Controlled:** Supply `open` and `onOpenChange`, then update the owning state in the callback.

```typescript
const [open, setOpen] = useState(false);

<MoreActionsMenu
  open={open}
  onOpenChange={setOpen}
  items={[{ label: 'Refresh', onClick: refresh }]} 
/>
```

The component itself does not call `setOpen`, manage a separate local state, or close the menu from item handlers. Closing and focus restoration remain responsibilities of the dropdown primitive and its event lifecycle.

Use `onCloseAutoFocus` when the default focus return to the trigger is undesirable, such as when an action moves focus into another managed surface:

```typescript
<MoreActionsMenu
  onCloseAutoFocus={event => event.preventDefault()}
  items={items}
/>
```

Focus behavior should be changed deliberately. Preventing automatic focus return without assigning an appropriate next focus target can weaken keyboard navigation.

## Styling and Accessibility

The module follows the UI Kit's semantic interaction model rather than implementing keyboard navigation directly. The underlying dropdown primitives are responsible for menu semantics and keyboard behavior.

Important accessibility behaviors include:

- The default trigger has an explicit accessible label through `ariaLabel`.
- Custom triggers are accepted as-is, so callers must ensure that a custom trigger has an accessible name.
- Disabled links expose `aria-disabled` and are removed from normal tab order.
- Disabled items receive reduced opacity and a not-allowed cursor through the item class string.
- Icons are optional and are not the sole source of the item label because the text label is always rendered.
- Link items remain real anchors, preserving expected browser and assistive-technology semantics.

The item surface uses OpenFrame tokens for normal, hover, focus, border, text, and error icon states. Each item has a bottom border except the last item, producing a compact separated-list presentation.

## Integration in OpenFrame OSS Frontend

OpenFrame OSS Frontend consumes the module from the OpenFrame OSS Library dependency. The ecosystem records the frontend-core package at the prerelease reference below:

```text
https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124
```

The module therefore executes in the consuming application's React runtime but follows the source and release lifecycle of OpenFrame OSS Library. Application code should treat the exported contracts as library APIs and plan migration before the deprecated component is removed.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core package"]
    Package --> Source["OpenFrame OSS Library more-actions-menu.tsx"]
    Source --> UiKit["UI Kit dropdown and button primitives"]
    Source --> Shim["Next Link embed shim"]
    Source --> Tokens["OpenFrame design tokens"]
```

## Migration Guidance

Prefer the `ActionsMenu` family for new development. The deprecation comment identifies `ActionsMenuDropdown` and `ActionsMenuItem` as the replacement because that family provides the existing trigger override, controlled-state, focus, and danger-item capabilities while also supporting grouped items, checkboxes, and submenus.

A migration should preserve these behavioral decisions:

1. Keep the same item order and visible labels.
2. Preserve `href` for navigational actions instead of replacing links with callback-only items.
3. Preserve `openInNewTab` security attributes when translating link items.
4. Reapply `danger` styling explicitly in the replacement item model.
5. Carry over controlled `open` and `onOpenChange` behavior.
6. Reevaluate any `onCloseAutoFocus` override against the replacement primitive's focus contract.
7. Test custom triggers for accessible naming and keyboard activation.

Because the replacement API belongs to the same library family, migration should be performed against the version exported by the consuming application's installed frontend-core package rather than assuming an unverified local route or module path.

## Operational Considerations

### Overlay Placement

The default placement is below and aligned to the end of the trigger, with a six-pixel offset. Callers can change placement for constrained layouts, but should also test collision handling supplied by the dropdown primitive.

For menus rendered over drawers or modals, use the library's portal-container mechanism where available. The component intentionally exposes `contentClassName` for visual adjustments but does not provide an overlay-layering policy.

### Callback Side Effects

`onClick` callbacks are invoked from event handlers and are not awaited. Async work should be started by the callback owner, with loading and error feedback handled by the surrounding feature. The menu does not display progress or errors.

### Duplicate Labels

The React key is `${label}-${index}`. Duplicate labels do not collide because the index is included, but labels should remain distinct when possible so users can identify actions and tests can target them reliably.

### Dangerous Actions

`danger` only changes the icon color to the error token. It does not add confirmation, disable the item, change the label color, or prevent navigation. Destructive workflows must supply their own confirmation and error handling.

## Testing Checklist

When integrating or changing this module, verify:

- The default trigger has the expected accessible name.
- A custom trigger opens and closes the menu through `asChild` behavior.
- Callback items invoke `onClick` once when enabled.
- Disabled callback items do not invoke their callback.
- Link items retain their `href` and navigate normally.
- Disabled links cannot navigate and expose the expected disabled state.
- New-tab links include both `_blank` and `noopener noreferrer`.
- `align`, `side`, and `sideOffset` reach the dropdown content.
- `contentClassName` augments the default content styling.
- Controlled `open` state remains synchronized with `onOpenChange`.
- `onCloseAutoFocus` can prevent default focus restoration when required.
- Keyboard users can reach and activate enabled items.
- Dangerous items communicate their state with more than color alone when the action is consequential.
- Overlay placement works inside the drawers and modals used by the host feature.

## Source and Ownership

The implementation is owned by OpenFrame OSS Library and consumed by OpenFrame OSS Frontend through its frontend-core artifact. Changes to behavior, public contracts, or deprecation status should be made in the library source and then validated against the consuming application's pinned package version.
