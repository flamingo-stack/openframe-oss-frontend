# Chat Quick Action Row

The Chat Quick Action Row module provides the compact action strip displayed above a chat composer. It renders pinned non-action chips and selectable quick-action chips on one horizontal line, preserves access to every action through an **All** control, and adapts that control between a desktop pop-up menu and a mobile bottom sheet.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this repository's web application. The documented source file is [`quick-action-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/quick-action-row.tsx).

## Purpose And Scope

The Chat Quick Action Row is a presentation and interaction component. It does not fetch action data, create chat dialogs, or send prompts itself. Instead, the host supplies `QuickActionChip` records and callbacks. Selecting or previewing an item delegates to those callbacks, allowing the surrounding chat experience to decide how a prompt is submitted or previewed.

The module is responsible for:

- Rendering leading mode or context chips before ordinary actions.
- Rendering a non-wrapping, horizontally scrollable action row.
- Providing edge fades when additional actions exist outside the visible viewport.
- Translating vertical mouse-wheel movement into horizontal scrolling when appropriate.
- Rendering stable loading placeholders while actions are being read.
- Providing an **All** affordance that exposes every ordinary action.
- Using a floating menu at medium and larger breakpoints and a bottom sheet on smaller screens.
- Preserving useful focus behavior after an action is selected.

The module is not responsible for the action source, action ordering policy, prompt transport, assistant state, or chat history.

## Package And Runtime Context

OpenFrame OSS Frontend consumes the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library at the pinned preview version recorded for this application:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

At runtime, the application imports or re-exports the library component through its web surface. The row therefore executes as shared library code while receiving application-specific action data and callbacks.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend web app"] -->|"supplies chips and callbacks"| Row["Quick Action Row"]
    Row -->|"renders"| Chip["Quick Action Chip"]
    Row -->|"opens"| All["All actions menu or sheet"]
    Row -->|"delegates selection"| Composer["Chat composer integration"]
    Row -.->|"library artifact"| Core["OpenFrame Frontend Core"]
```

## Architecture Overview

The module has a small public surface and several internal rendering layers:

1. `QuickActionRow` applies the loading scope and determines whether there is anything to render.
2. `QuickActionRowBody` owns the horizontal scroller, leading chips, loading state, and the desktop/mobile **All** control.
3. `sharedChipAccent` derives a shared icon accent for the **All** glyph when the supplied declarative icons agree.
4. `AllQuickActions` maps chips to menu items and chooses the responsive presentation.
5. `useWheelSideways` adds the mouse-wheel behavior required by a horizontal-only row.
6. `AllTag` provides the consistent compact trigger styling for the **All** control.

```mermaid
flowchart TD
    Entry["QuickActionRow"] -->|"loading or empty check"| Body["QuickActionRowBody"]
    Body -->|"leading values"| Leading["Leading chips"]
    Body -->|"ordinary values"| Scroller["Horizontal chip scroller"]
    Body -->|"ordinary values and accent"| Actions["AllQuickActions"]
    Scroller -->|"per-chip data"| Chip["QuickActionChipFromData"]
    Actions -->|"medium breakpoint and up"| Menu["Actions menu dropdown"]
    Actions -->|"below medium breakpoint"| Sheet["Bottom drawer sheet"]
    Body -->|"horizontal fade state"| Fade["Scroll fade"]
    Body -->|"vertical wheel input"| Wheel["Sideways wheel handler"]
```

## Public API

### QuickActionRowProps

| Property | Type | Default | Behavior |
|---|---|---|---|
| `chips` | `ReadonlyArray<QuickActionChip>` | Required | Ordinary actions, shown in the supplied order and listed under **All**. |
| `leading` | `ReadonlyArray<QuickActionChip>` | `[]` | Pinned chips shown before ordinary actions; they are not listed under **All**. |
| `theme` | `QuickActionThemeSpec` | Undefined | Default theme for chips that do not provide their own theme. |
| `accent` | `QuickActionAccent` | Derived | Accent for the row's **All** glyph. |
| `loading` | `boolean` | `false` | Requests the row's loading presentation. |
| `label` | `string` | `Quick actions` | Accessible name for the group and title for the mobile sheet. |
| `className` | `string` | Undefined | Additional class names on the row group. |

`QuickActionChip` records provide the stable `id`, visible `label`, optional icon and theme information, selection presentation, and the `onSelect`, `onHoverStart`, and `onHoverEnd` callbacks. The row passes these interaction callbacks to the chip renderer and to the **All** list.

### QuickActionRow

`QuickActionRow` returns no output when it is not loading and both `chips` and `leading` are empty. This keeps an unused composer area free of an empty action container. When loading is active, the row remains visible even if the real action list has not arrived yet.

The component reads the shared loading scope through `useLoadingScope`. Consequently, a parent loading scope can activate the same skeleton behavior without every host explicitly passing `loading`.

### QuickActionRowBody

The body renders an accessible `group` with the configured label. Its scroller uses a single line with compact chip spacing and hidden native scrollbar chrome. The scroller is horizontally scrollable in the normal state and horizontally clipped during loading.

The `leading` values are rendered first. Ordinary `chips` follow them. The **All** control is outside the scrolling region, so it remains pinned at the row's right edge.

## Rendering States

### Empty State

When the row is not loading and has no leading or ordinary chips, `QuickActionRow` returns `null`. No wrapper, scroller, or **All** control is mounted.

### Loading State

The row renders four compact loading chip placeholders. The placeholders use the shared wall skeleton label-width sequence so their widths vary and approximate the eventual content. Loading disables the horizontal fade attributes, hides horizontal overflow, and omits **All**, because there is no complete action list to expose.

The loading shape is intentionally rendered at the row's normal height. This reduces layout movement when real actions replace the placeholders.

### Loaded State

The loaded row renders real leading and ordinary chips. The scroller receives fade state attributes and a horizontal mask when content extends beyond either edge. **All** appears only when at least one ordinary chip exists.

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Loading: "loading scope or prop becomes active"
    Empty --> Loaded: "leading or ordinary chips arrive"
    Loading --> Loaded: "actions finish loading"
    Loading --> Empty: "loading ends with no chips"
    Loaded --> Loading: "loading starts again"
    Loaded --> Empty: "all chips are removed"
```

## Horizontal Scrolling And Fades

The row is deliberately one line and never wraps. Users can move through overflow by:

- Touch or trackpad horizontal gestures.
- A mouse wheel over the row when the wheel reports a primarily vertical movement.
- Keyboard navigation, with scroll padding that keeps a focused chip clear of the edge fade.

`useWheelSideways` installs a native, non-passive wheel listener because the handler may need to call `preventDefault`. It only consumes the event when all of the following are true:

- The event is not a modified control gesture.
- Vertical movement is greater than horizontal movement.
- The row has horizontal overflow.
- The row is not already at the relevant start or end boundary.

At a boundary, or for a primarily horizontal gesture, the event is left alone so normal page or trackpad behavior continues.

`useScrollFade` observes the scroller and exposes `fadeLeft` and `fadeRight`. These values become data attributes and feed `scrollFadeMask`, allowing the UI to communicate that more chips continue beyond an edge without adding another control.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Row as "Horizontal row"
    participant Fade as "Scroll fade observer"
    participant Chip as "Quick action chip"

    User->>Row: "Scroll, wheel, or move focus"
    Row->>Row: "Check available horizontal room"
    alt "Vertical mouse wheel with room"
        Row->>Row: "Convert wheel delta to scrollLeft"
        Row->>Fade: "Update edge state"
    else "Touch, trackpad, keyboard, or boundary"
        Row->>Row: "Use native scrolling behavior"
        Row->>Fade: "Update edge state"
    end
    Fade-->>Row: "Set left and right fade visibility"
    User->>Chip: "Activate or focus an action"
    Chip-->>Row: "Invoke supplied callback"
```

## The All Control

The **All** control is a compact outline tag with a grid-dots glyph. It is not included in the horizontal scroller, which keeps it visible while the action list moves underneath.

The action list is built from `chips`, not `leading`, so the menu contains every ordinary action even when some are hidden outside the viewport. Each item retains its `id`, label, icon, selection callback, and hover callbacks.

When the action icons are declarative icon specifications, the row attempts to derive a shared accent for the **All** glyph. An explicit `accent` prop takes precedence over this derived value.

### Desktop Presentation

At the medium breakpoint and above, **All** opens an overlay menu aligned to the trigger's end edge and positioned above the row. The menu has a bounded width and height, uses the same scroll-fade behavior, and allows the remaining items to scroll within the overlay.

### Mobile Presentation

Below the medium breakpoint, **All** opens a bottom drawer. The drawer uses the supplied row label as its title, spans the available width, and keeps the action list as the primary scrollable region. Hover callbacks are omitted from sheet items because a touch surface has no meaningful hover preview.

If the viewport crosses the breakpoint while a list is open, the component closes the form that no longer matches the viewport. The first render defaults to the desktop menu until the media query has answered.

```mermaid
flowchart TD
    Trigger["Activate All"] --> Breakpoint{{"Medium breakpoint?"}}
    Breakpoint -->|"yes"| Desktop["Open overlay menu above row"]
    Breakpoint -->|"no"| Mobile["Open bottom drawer sheet"]
    Desktop --> Items["Render every ordinary action"]
    Mobile --> Items
    Items -->|"select"| Callback["Call action onSelect"]
    Items -->|"close without selection"| Restore["Return focus to All trigger"]
    Callback --> Composer["Host may move focus to composer"]
```

## Accent Resolution

`sharedChipAccent` is a conservative derivation function. It examines only chips with an icon:

1. Chips without icons are skipped.
2. A pre-rendered icon node cannot be inspected and causes the function to return no shared accent.
3. For a declarative icon specification, the icon's own accent wins; otherwise the chip theme or row theme is used.
4. If any icon has no accent, or if two inspected icons disagree, no shared accent is returned.
5. A single consistent accent is returned for the **All** glyph.

This prevents the **All** glyph from implying a unified color when the row actually contains mixed or opaque icon presentations. An explicit `accent` supplied to `QuickActionRow` bypasses this inference.

## Interaction And Focus Behavior

A chip click or an **All** list selection invokes the action's `onSelect`. Pointer or keyboard focus invokes `onHoverStart` and `onHoverEnd` for row chips and desktop menu items, allowing the host to preview or restore a prompt in the composer.

The component tracks whether a list closed because an item was picked. When the host has already moved focus somewhere outside the list, such as the composer, the close handler prevents the overlay library from forcing focus back to the **All** trigger. For other close paths, normal focus restoration returns focus to the trigger.

This behavior keeps keyboard and touch selection compatible with a host chat flow:

```mermaid
flowchart LR
    Focus["Focus or pointer enters item"] --> Preview["onHoverStart preview"]
    Preview --> Leave["Focus or pointer leaves item"]
    Leave --> RestorePreview["onHoverEnd restore preview"]
    Activate["Activate item"] --> Select["onSelect"]
    Select --> Host["Host submits prompt or moves focus"]
    Host --> Keep["Keep host-managed focus when outside list"]
```

## Dependencies And Collaboration Boundaries

The module composes shared library primitives rather than implementing their visual or overlay systems itself:

| Dependency | Role In This Module |
|---|---|
| `QuickActionChipFromData` and `QuickActionChipButton` | Render compact chips, icons, themes, selection state, callbacks, and loading shapes. |
| `QuickActionChip` and `QuickActionThemeSpec` | Define the action data and fallback visual theme. |
| `ActionsMenu` and `ActionsMenuDropdown` | Render grouped action items and the desktop overlay trigger behavior. |
| `Drawer`, `DrawerContent`, and `DrawerTitle` | Render the mobile bottom-sheet form. |
| `useLoadingScope` and `LoadingItems` | Coordinate loading state and placeholder count. |
| `useScrollFade` and `scrollFadeMask` | Detect overflow and render edge fades. |
| `Button` and `Tag` | Provide the **All** trigger and compact outline appearance. |
| `useMdUp` | Select menu versus sheet at the medium breakpoint. |
| `cn` | Combine layout and state classes. |
| `GridDotsBlankIcon` | Render the **All** glyph. |
| `WALL_SKELETON_LABEL_CH` | Supply varied placeholder widths shared with quick-action wall rendering. |

The row is therefore best treated as an orchestration component. Changes to chip semantics belong in the quick-action chip layer; changes to overlay behavior belong in the menu or drawer primitives; changes to action retrieval belong in the host application or chat hooks.

## Data And Event Flow

The component has no asynchronous data request of its own. A host prepares the chip array, optionally establishes a loading scope, and supplies callbacks. The row transforms that input into two visual paths: the compact inline path and the complete **All** path.

```mermaid
flowchart TD
    Source["Host action data"] --> Props["QuickActionRowProps"]
    Props --> Loading{{"Loading active?"}}
    Loading -->|"yes"| Skeletons["Four loading chip placeholders"]
    Loading -->|"no"| Split["Separate leading and ordinary chips"]
    Split --> Inline["Inline compact scroller"]
    Split --> Complete["Complete All list"]
    Inline --> ChipSelect["Chip onSelect and hover callbacks"]
    Complete --> MenuSelect["Menu or sheet item callbacks"]
    ChipSelect --> HostFlow["Host chat flow"]
    MenuSelect --> HostFlow
```

## Accessibility Considerations

- The row is exposed as a labeled `group`; hosts can provide a more specific `label` when multiple action groups appear on one page.
- The **All** trigger has the accessible name `All quick actions` and exposes expanded state through the menu or sheet trigger.
- Keyboard focus can move through horizontally clipped chips, with scroll padding intended to keep focused content visible.
- The mobile sheet has a visible title derived from the row label.
- Icons are visual enhancements; menu items still expose their text labels.
- Loading placeholders reserve the row's approximate geometry but do not expose an incomplete **All** list.

## Maintenance Guidance

When changing this module, preserve the following invariants:

1. Keep the **All** control outside the horizontal scroller so it remains reachable.
2. Keep `leading` out of the **All** list because those chips represent pinned modes or context, not ordinary actions.
3. Keep the empty-state short circuit so an unused action row does not affect layout.
4. Preserve the loading height and omit **All** until ordinary actions are available.
5. Keep the wheel listener non-passive if it continues to cancel page scrolling.
6. Preserve callback parity between inline chips and desktop menu items.
7. Do not assume pre-rendered icon nodes have an inspectable accent.
8. Retain focus handoff behavior when selection moves the user into the composer.
9. Keep the desktop and mobile presentations mutually exclusive when the breakpoint changes.
10. Use stable chip IDs for React keys and menu item IDs.

## Testing Priorities

Tests for the Chat Quick Action Row should cover:

- Null rendering with no chips and no leading values.
- Rendering during an active loading scope or explicit loading prop.
- Four loading placeholders and no **All** control during loading.
- Leading chips appearing before ordinary chips and remaining absent from **All**.
- Horizontal overflow, edge fade state, and keyboard-visible scroll padding.
- Vertical mouse-wheel translation, including start and end boundaries.
- Ignoring modified wheel events and primarily horizontal trackpad events.
- Desktop menu selection and hover callback forwarding.
- Mobile sheet selection without hover callbacks.
- Explicit accent precedence and shared-accent fallback behavior.
- Focus retention after a host moves focus to the composer.
- Closing the desktop or mobile presentation when the responsive breakpoint changes.

## Source Reference

The implementation and inline design rationale are maintained in the OpenFrame OSS Library source file:

- [`quick-action-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/quick-action-row.tsx)

The Chat Quick Action Row is consumed as part of the pinned `@flamingo-stack/openframe-frontend-core` dependency described above; application hosts remain responsible for supplying action data and implementing the resulting chat behavior.
