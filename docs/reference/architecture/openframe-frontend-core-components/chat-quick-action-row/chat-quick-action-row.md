# Chat Quick Action Row

The Chat Quick Action Row is a client-side React component from the OpenFrame Frontend Core library. It places a single, horizontally scrollable line of chat actions above a composer and provides an **All** control for actions that are not visible in the row. The component is consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

Source implementation: [quick-action-row.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/quick-action-row.tsx)

## Purpose

The component solves four UI problems in the chat composer area:

- Presents frequently used actions as compact outline tags.
- Keeps the row to one line without wrapping or truncating action names.
- Makes overflow discoverable through horizontal scrolling and edge fades.
- Offers a complete action list through a desktop popover or a mobile bottom drawer.

A quick-action selection is intentionally delegated to the supplied chip callbacks. The row does not construct prompts, send messages, or own chat state; the host action's `onSelect` callback performs that work.

## Module Boundaries

Chat Quick Action Row is a presentation and interaction boundary between chat-specific action data and the shared UI primitives used to display it.

```mermaid
flowchart LR
    Host["Chat Host"] --> Data["Quick Action Chip Data"]
    Data --> Row["Chat Quick Action Row"]
    Row --> Chip["Quick Action Chip"]
    Row --> All["All Actions Control"]
    All --> Desktop["Desktop Actions Menu"]
    All --> Mobile["Mobile Drawer"]
    Chip --> Select["onSelect Callback"]
    Select --> Host
```

The implementation belongs to the OpenFrame Frontend Core library rather than this application's local web layer. The application supplies the action collection, theme, accent, loading state, and callbacks.

## Public API

### QuickActionRowProps

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `chips` | `ReadonlyArray<QuickActionChip>` | Required | Actions rendered directly in the horizontal row, in display order. |
| `all` | `ReadonlyArray<QuickActionChip>` | `chips` | Complete action set used by the **All** list. |
| `theme` | `QuickActionThemeSpec` | Undefined | Default theme for chips that do not provide their own theme. |
| `accent` | `QuickActionAccent` | Derived | Tint for the row's **All** glyph. |
| `loading` | `boolean` | `false` | Requests the row's loading skeleton state. |
| `label` | `string` | `Quick actions` | Accessible name for the group and title for the mobile drawer. |
| `className` | `string` | Undefined | Additional classes applied to the outer group. |

`QuickActionChip` is the row's data contract. Its important fields are `id`, `label`, optional `icon`, optional per-chip `theme`, visual state such as `variant` or `selected`, and interaction callbacks including `onSelect`, `onHoverStart`, and `onHoverEnd`.

The separate chat `QuickAction` type is a smaller `{ id, text }` shape. It is not passed directly to this component. Hosts must adapt that data into `QuickActionChip` objects, including the display `label` and any selection behavior.

## Rendering States

The top-level `QuickActionRow` chooses whether the row exists at all:

1. It combines the explicit `loading` prop with the ambient loading scope from `useLoadingScope`.
2. If loading is false and `chips` is empty, it returns `null`.
3. Otherwise, it renders `QuickActionRowBody`.
4. The body renders either four skeleton chips or the supplied chips.
5. The **All** control is rendered only after loading finishes and at least one visible chip exists.

```mermaid
flowchart TD
    Start["Render Chat Quick Action Row"] --> Loading{{"Loading active?"}}
    Loading -->|"Yes"| Body["Render Row Body"]
    Loading -->|"No"| Empty{{"Visible chips empty?"}}
    Empty -->|"Yes"| Hidden["Render Nothing"]
    Empty -->|"No"| Body
    Body --> Skeleton{{"Loading active?"}}
    Skeleton -->|"Yes"| Skeletons["Render Four Skeleton Chips"]
    Skeleton -->|"No"| Chips["Render Visible Chips"]
    Chips --> All["Render All Control"]
    Skeletons --> Finish["Finish Row Render"]
    All --> Finish
```

The loading layout reserves the row's approximate height while actions are read. It deliberately does not render **All** during loading because there is no reliable complete list to open yet.

## Row Layout And Overflow

The body uses a flex group with two regions:

- A flexible scroller containing the visible chips.
- A shrink-to-content **All** control pinned to the right edge.

The scroller uses compact chip spacing and a small negative-margin/padding combination. The padding leaves room for focus rings without allowing the scroll container to clip the focused control on its cross-axis.

The row never wraps and does not cut action labels. When the content is wider than its available space, the user can scroll by:

- Touch gestures.
- Trackpad gestures.
- A mouse wheel over the row.
- Keyboard focus traversal with the Tab key.

The `useScrollFade` hook reports whether content continues beyond the left or right edge. Those states are exposed through `data-fade-left` and `data-fade-right`, and `edgeFadeMask` applies a visual mask while scrolling is enabled.

```mermaid
flowchart LR
    View["Available Row Width"] --> Scroller["Horizontal Scroller"]
    Scroller --> Left["Left Edge State"]
    Scroller --> Center["Visible Chip Tags"]
    Scroller --> Right["Right Edge State"]
    Left --> FadeLeft["Left Fade When Hidden Content Exists"]
    Right --> FadeRight["Right Fade When Hidden Content Exists"]
    Center --> Wheel["Vertical Wheel Converted to Horizontal Scroll"]
    Scroller --> AllTag["Pinned All Tag"]
```

### Mouse Wheel Handling

`useWheelSideways` installs a native, non-passive `wheel` listener because a passive React wheel handler cannot prevent the page from moving. The listener converts a primarily vertical wheel movement to horizontal scrolling only when all of the following are true:

- The gesture is not a control-key zoom gesture.
- Vertical movement is greater than horizontal movement.
- The row has horizontal overflow.
- The requested direction is not already at the relevant edge.

Wheel events reported in line units are converted using a 16-pixel line size. At an edge, or for a genuinely sideways trackpad gesture, the event is left alone so normal page behavior remains available.

## Quick Action Rendering

Each visible item is passed to `QuickActionChipFromData` with:

- The row's default theme.
- Compact sizing.
- Loading markers used by the shared loading system.
- The chip's own label, icon, variant, selection state, and callbacks.

This keeps the row responsible for placement and overflow while the chip component owns tag-level styling and interaction behavior. Pointer and keyboard hover callbacks are therefore preserved for both the visible row and the **All** list.

## The All Actions Control

The **All** control is an outline tag containing `GridDotsBlankIcon` and the label `All`. Its accessible name is `All quick actions`. When its menu or drawer is open, the control receives the expanded visual state through `aria-expanded` and matching active classes.

The action source for the list is `all`, which defaults to `chips`. This distinction allows a host to show a curated subset in the row while still exposing every available action from the **All** control.

### Desktop Behavior

At the `md` breakpoint and above, **All** uses `ActionsMenuDropdown`:

- The menu opens upward from the right-aligned tag.
- Its right edge aligns with the tag.
- It uses the overlay variant and shared scroll-fade behavior.
- Its nominal width is 20rem, constrained by available popover width.
- Its maximum height is approximately ten rows, with additional entries scrolling inside the menu.
- Collision flipping is disabled so the menu does not open down over the composer.

### Mobile Behavior

Below the `md` breakpoint, **All** uses a bottom `Drawer`:

- The drawer spans the available width.
- Its content is capped at 80 viewport-height units.
- The title uses the row's accessible label.
- Actions are rendered without hover callbacks because a tap-based drawer has no meaningful hover preview.
- The list itself remains scrollable and uses the shared scroll-fade treatment.

```mermaid
flowchart TD
    AllClick["Activate All"] --> Breakpoint{{"At md breakpoint or wider?"}}
    Breakpoint -->|"Yes"| Menu["Open Actions Menu Dropdown Above Row"]
    Breakpoint -->|"No"| Drawer["Open Bottom Drawer"]
    Menu --> Pick["Select Action"]
    Drawer --> Pick
    Pick --> Callback["Invoke Action onSelect"]
    Callback --> Close["Close List"]
    Close --> Focus{{"Did the host move focus?"}}
    Focus -->|"Yes"| HostFocus["Keep Host-Managed Focus"]
    Focus -->|"No"| TagFocus["Restore Focus to All Tag"]
```

## Accent Resolution

`sharedChipAccent` determines whether the **All** glyph can use one accent shared by the available actions. It examines only chips with an icon:

1. A chip without an icon is ignored.
2. A declarative `QuickActionIconSpec` contributes its own `accent`, or the chip/theme accent when the icon has none.
3. A pre-rendered icon node cannot be inspected and causes the function to return `undefined`.
4. Missing accents, mixed accents, and absent comparable icon accents also return `undefined`.
5. A single consistent accent is returned when every inspectable icon agrees.

The row passes `accent` explicitly when provided. Otherwise it derives the value with `sharedChipAccent(all, theme)`. If no shared accent is available, the icon tint helper falls back to the tag's text color.

```mermaid
flowchart TD
    Begin["Inspect All Actions"] --> Icon{{"Does Chip Have an Icon?"}}
    Icon -->|"No"| Next["Inspect Next Chip"]
    Icon -->|"Yes"| Declarative{{"Is Icon Declarative?"}}
    Declarative -->|"No"| Unknown["Return No Shared Accent"]
    Declarative -->|"Yes"| Tint["Resolve Icon or Theme Accent"]
    Tint --> Present{{"Accent Present and Matches Previous?"}}
    Present -->|"No"| Unknown
    Present -->|"Yes"| Next
    Next --> More{{"More Chips?"}}
    More -->|"Yes"| Icon
    More -->|"No"| Shared["Return Shared Accent"]
```

An explicitly supplied `accent` takes precedence over this derived value and is useful when the host wants the **All** glyph to represent the row rather than the full action set.

## Selection And Focus Semantics

Visible chips call their own `onSelect` callback. Menu items are built from the complete `all` collection and preserve each item's `onSelect`, `onHoverStart`, and `onHoverEnd` callbacks on desktop.

The component tracks whether a list was opened as a menu or drawer. If the viewport crosses the `md` breakpoint while the list is open, the active form becomes invalid and closes rather than remaining in an inconsistent responsive state.

After a selection, the component marks the close as selection-driven. During close autofocus, it checks whether the host has already moved focus to another element, such as the chat composer. If so, it prevents the overlay from stealing focus back. For an ordinary dismissal, focus returns to the **All** tag.

This behavior supports the common flow where selecting an action inserts or sends a prompt and immediately focuses the composer for editing.

## Accessibility

The component provides the following accessibility behavior:

- The row is a named `role="group"`, using `label` or `Quick actions`.
- The **All** trigger has the accessible name `All quick actions`.
- Desktop and mobile triggers expose `aria-expanded` and the relevant popup semantics.
- Action labels are kept to one line in the **All** list so names remain scannable.
- Tab navigation can reach horizontally overflowed chips; scroll padding helps keep the focused chip clear of edge fades.
- Focus is preserved when the host intentionally moves it after selection.
- Loading skeletons reserve icon space and approximate label widths without presenting an incomplete action list.

## Integration Guidance

A host integrating Chat Quick Action Row should:

1. Build stable `QuickActionChip` IDs. The IDs are used as React keys and desktop menu item IDs.
2. Put the most relevant actions in `chips` in the desired row order.
3. Put the full action set in `all` when the row is curated.
4. Implement `onSelect` to perform the chat-specific action, such as inserting a prompt or sending a request.
5. Use `onHoverStart` and `onHoverEnd` only for reversible previews, such as temporarily showing a prompt in the composer.
6. Pass `loading` while the host is resolving actions, or provide the surrounding loading scope.
7. Supply a stable, descriptive `label` when the row is not simply a generic quick-action group.
8. Prefer declarative icon specifications when shared accent inference for **All** is desired.

A representative integration shape is:

```tsx
<QuickActionRow
  chips={featuredActions}
  all={availableActions}
  theme={assistantTheme}
  loading={actionsLoading}
  label="Suggested actions"
/>
```

The row does not require a separate callback for the **All** control. Every selection routes through the selected chip's `onSelect` function.

## Dependency Roles

The implementation assembles the following library capabilities:

| Dependency | Role |
| --- | --- |
| `useMdUp` | Chooses desktop menu versus mobile drawer behavior. |
| `cn` | Combines layout and state-dependent class names. |
| `GridDotsBlankIcon` | Renders the **All** control's grid glyph. |
| `ActionsMenu` and `ActionsMenuDropdown` | Render action lists and desktop overlay behavior. |
| `Button` and `Tag` | Provide the trigger and compact outline-tag presentation. |
| `Drawer` | Provides the mobile bottom-sheet presentation. |
| `edgeFadeMask` and `SCROLL_FADE_PX` | Apply the overflow edge mask. |
| `LoadingItems` and `useLoadingScope` | Coordinate skeleton rendering with local or ambient loading state. |
| `useScrollFade` | Tracks horizontal overflow and exposes fade state. |
| `QuickActionChipFromData` | Converts chip data into the visible compact chip component. |
| `isQuickActionIconSpec`, `renderQuickActionIcon`, and `quickActionAccentTint` | Resolve declarative icons and accent presentation. |
| `WALL_SKELETON_LABEL_CH` | Supplies varied skeleton label widths shared with the quick-action wall. |

## Operational Considerations

- The component is marked `'use client'` because it relies on React effects, refs, responsive state, native wheel listeners, and interactive overlays.
- The initial render treats the **All** list as the desktop menu until the media query resolves. This provides a stable server-compatible first render.
- The row's wheel listener is attached only after the scroller exists and is removed on cleanup.
- The component returns no markup for an empty, non-loading action set, so hosts do not need a separate conditional around it.
- The visible row and the **All** list can intentionally contain different action counts. The complete list should be supplied through `all` when discoverability matters.
- Menu and drawer action lists are derived with memoization so callback and icon mapping remain stable when their inputs do not change.

## Summary

Chat Quick Action Row is a focused composition layer for chat action discovery. It combines compact chip rendering, responsive overflow handling, loading stability, accent inference, accessible grouping, and responsive action selection without owning chat business logic. The host controls the action data and callbacks, while OpenFrame Frontend Core supplies the consistent interaction and visual behavior across desktop and mobile surfaces.
