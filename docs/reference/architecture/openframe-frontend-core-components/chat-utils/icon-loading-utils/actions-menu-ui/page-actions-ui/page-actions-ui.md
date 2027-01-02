# Page Actions Ui

The Page Actions Ui module provides a responsive action bar for page headers and mobile layouts. It turns a page's action definitions into buttons, links, split buttons, submenu triggers, overflow menus, loading placeholders, and a fixed mobile action bar. The module is supplied at runtime by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend.

The implementation is defined in [`page-actions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/page-actions.tsx) in the OpenFrame OSS Library.

## Purpose and Responsibilities

Page Actions Ui centralizes the presentation rules that otherwise tend to be repeated across page headers:

- Defines a consistent action model through `PageActionButton`.
- Selects an action layout through the `PageActions` component's `variant` prop.
- Adapts the same action set to desktop, narrow content areas, and mobile viewports.
- Supports direct buttons, links, icon-only controls, split buttons, and submenu actions.
- Applies action requirements before rendering so unavailable actions are visibly disabled with an explanation.
- Keeps action geometry stable while the action set is loading.
- Prevents actions from firing while the page is still resolving the data that determines them.
- Accounts for the mobile action bar and an optional composer dock when calculating page layout.

It is a presentation and interaction-coordination layer. It does not fetch records, perform authorization requests, or execute business operations itself. Callers provide action handlers, destinations, submenu items, and requirement metadata.

## Module Architecture

The module is a thin orchestration layer over shared button, menu, loading, tooltip, requirement, and layout primitives from the OpenFrame OSS Library.

```mermaid
flowchart TD
    Caller["Page Header or Page View"] --> PageActions["PageActions"]
    PageActions --> Requirements["Action Requirement Adapter"]
    PageActions --> Variants["Responsive Variant Selection"]
    Variants --> IconVariant["Icon Buttons Variant"]
    Variants --> PrimaryVariant["Primary Buttons Variant"]
    Variants --> MenuVariant["Menu Primary Variant"]
    IconVariant --> Buttons["Button and SplitButton"]
    PrimaryVariant --> Buttons
    MenuVariant --> Buttons
    IconVariant --> Menu["Actions Menu Dropdown"]
    PrimaryVariant --> Menu
    MenuVariant --> Menu
    Variants --> Loading["Loading Scope and Skeletons"]
    Variants --> MobileBar["Mobile Action Bar"]
    MobileBar --> Dock["Composer Dock Measurement"]
    Buttons --> Tooltip["Tooltip and Requirement Feedback"]
```

### Runtime Dependencies

| Dependency | Role in Page Actions Ui |
| --- | --- |
| `Button` | Renders labeled, icon-only, linked, loading, and disabled actions. |
| `SplitButton` | Renders a primary target and an independent icon target. |
| `ActionsMenuDropdownOnDemand` | Provides desktop overflow menus, submenu triggers, and mobile merged menus. |
| `applyActionRequirement` | Transforms page actions according to their requirements before rendering. |
| `applyItemRequirement` | Carries a parent requirement into submenu items moved into a mobile menu. |
| `pageActionTooltipTrigger` | Makes requirement-disabled controls usable as tooltip triggers. |
| `InertWhileLoading` | Preserves the action's appearance while preventing interaction. |
| `useLoadingScope` | Lets a surrounding loading scope inert the rendered actions. |
| `InteractiveSkeleton.Button` | Represents an action set that is not known yet. |
| `useComposerDockHeight` | Supplies the bottom offset for a mobile action bar above a composer dock. |
| `useReportMobileActionBar` | Reports the mobile bar's measured presence and height. |
| `useMobileActionBarCovered` | Hides the bar when another surface covers it. |

The module also uses the shared `Button` variants, generated chevron icon, class-name utility, and tooltip primitives. These dependencies are assembled by the `@flamingo-stack/openframe-frontend-core` package at version `0.0.1124` through the repository's pinned package preview dependency.

## Public API

### `PageActions`

`PageActions` is the default and named component exported by the module.

```typescript
PageActions(props: PageActionsProps): React.ReactNode
```

Its main props are:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `'icon-buttons' \| 'primary-buttons' \| 'menu-primary'` | `'icon-buttons'` | Chooses the responsive action layout. |
| `actions` | `PageActionButton[]` | Required | Actions supplied by the page. |
| `menuActions` | `ActionsMenuGroup[]` | Optional | Additional items shown in overflow menus. |
| `selector` | `React.ReactNode` | Optional | A control such as a view selector. Its mobile behavior depends on the variant. |
| `className` | `string` | Optional | Classes applied to the layout containers. |
| `loading` | `boolean` | Optional | Indicates that the action set itself is not known yet. |

### `PageActionButton`

`PageActionButton` is the action descriptor used by `PageActions`. It supports the following behaviors:

| Property | Description |
| --- | --- |
| `label` | Visible button text. Omitting it creates an icon-only action unless another layout supplies the label. |
| `ariaLabel` | Accessible name required for an icon-only action without a label. |
| `onClick` | Main action handler. |
| `icon` | Optional leading glyph. The module normalizes glyph sizing for buttons and menu rows. |
| `variant` | A page-action-compatible button variant. Media, field, row, tab, chip, card, and other non-page-action variants are excluded. |
| `disabled` | Disables the action. |
| `mainDisabled` | Disables only the main half of a split button. |
| `loading` | Displays the button's loading state. |
| `showOnlyMobile` | Excludes the action from desktop layouts while retaining it for mobile. |
| `iconOnlyOnDesktop` | Hides the label on desktop while preserving it in a mobile overflow menu. |
| `href` | Renders the main action as a link. |
| `prefetch` | Forwards link prefetch behavior when `href` is set. |
| `openInNewTab` | Opens a linked action in a new tab when supported by the shared button implementation. |
| `iconAction` | Adds a second, independent target and makes the action a split button. |
| `submenu` | Supplies submenu items and makes the action a single-target dropdown trigger. |
| `tooltip` | Adds a desktop hover tooltip. |
| `requires` | Describes a prerequisite such as a permission. Unmet requirements disable the action and expose the reason. |

`submenu` is mutually exclusive with `iconAction`, and submenu actions are not rendered as split buttons. A link or click handler is also not used as the submenu trigger's action because clicking the trigger opens the menu.

### `usePageActionsBottomPadding`

```typescript
usePageActionsBottomPadding(variant: PageActionsProps['variant']): string
```

This helper returns `pb-40 md:pb-0` for `primary-buttons` and `menu-primary`, and an empty string for `icon-buttons`. Pages should apply the returned class to content that must remain visible above the fixed mobile action bar.

## Action Rendering Modes

### Labeled Buttons

A labeled action becomes a shared `Button` with its label and optional icon. The action's `variant`, link properties, click handler, disabled state, and loading state are forwarded to that button.

### Icon-Only Buttons

An action without a label, or one rendered with `iconOnlyOnDesktop`, becomes an icon-sized button. Its accessible name is taken from `label` or `ariaLabel`. When `iconOnlyOnDesktop` is enabled, the full label remains available in the mobile overflow menu even though the desktop control displays only the icon.

### Split Buttons

When `iconAction` is present, the module renders `SplitButton`. The main half uses the action's main handler or link, while the icon half uses the independent `iconAction` handler or link. `mainDisabled` affects only the main half, and `iconAction.disabled` controls the secondary target.

### Submenus

When `submenu` contains items, the module renders an outline button with a trailing chevron. The entire button is one menu-opening target. On mobile, submenu children are flattened into sibling menu rows. If the parent has a label, that label is added as the child's secondary description rather than being packed into the child's label.

### Tooltips and Requirements

A caller-provided `tooltip` wraps the desktop action in a tooltip provider. Requirements are applied before layout selection. When a requirement is unmet, the action remains visible but is disabled, and the requirement reason replaces the ordinary tooltip. The same reason is carried into the secondary line of a disabled mobile menu row.

Filled variants such as `accent`, `destructive`, and `warning` can tint their icons for the button surface. When those icons move into the dark overflow menu, `menuRowIcon` retints them to the menu's secondary icon color so they remain legible.

## Responsive Variants

### `icon-buttons`

This is the default layout.

- On desktop, actions not marked `showOnlyMobile` render as icon-capable buttons in a horizontal row.
- Additional `menuActions` render in an overflow menu.
- On mobile, a single action without a submenu remains a single icon button.
- Multiple actions are merged into one overflow menu, along with `menuActions`.
- The optional `selector` is visible on desktop and hidden on mobile.
- If the action set is explicitly unknown and no menu content exists, an icon skeleton represents the future overflow control.

### `primary-buttons`

This layout emphasizes direct actions.

- On a regular desktop content width, visible actions render as labeled buttons.
- Actions are stable-sorted so an `accent` action appears last, normally making it the rightmost primary action.
- On a narrow content area inside a wide window, non-accent labeled actions fold into one overflow menu when more than one can be folded. Accent and icon-only actions remain inline.
- On mobile, all supplied actions render in a fixed bottom action bar.
- Labeled mobile actions stretch to share the available width; icon-only actions retain their intrinsic width.
- There is no overflow trigger in the normal desktop form of this variant.

### `menu-primary`

This layout combines an overflow menu with direct primary actions.

- On desktop, `menuActions` appear first, followed by direct actions.
- Direct actions default to the `accent` variant when no variant is specified.
- On mobile, direct actions and `menuActions` are merged into one overflow menu.
- If a `selector` is provided, it becomes the mobile menu header instead of disappearing.
- When the action set is explicitly unknown and no action or menu exists, an icon skeleton represents the future menu trigger.

## Responsive Layout Flow

```mermaid
flowchart LR
    ActionSet["Action Definitions"] --> Variant["Selected Variant"]
    Variant --> Width["Viewport and Content Width"]
    Width --> Desktop["Desktop Header Row"]
    Width --> Narrow["Narrow Content Row"]
    Width --> Mobile["Mobile Layout"]
    Desktop --> Direct["Direct Buttons and Links"]
    Desktop --> Overflow["Optional Overflow Menu"]
    Narrow --> Compact["Compact Primary Actions"]
    Compact --> Fold["Fold Multiple Secondary Actions"]
    Mobile --> Single["Single Icon Action"]
    Mobile --> Merged["Merged Overflow Menu"]
    Mobile --> Bottom["Fixed Bottom Action Bar"]
```

The layout uses content breakpoints as well as the viewport breakpoint. This distinction matters for `primary-buttons`: a wide browser window can still contain a narrow content region when a side panel is docked, so the actions compact without switching to the mobile bottom bar.

## Loading and Hydration Behavior

Page Actions Ui distinguishes between an action set that is known but rendered inside a loading scope and an action set that is not known yet.

### Known Actions in a Loading Scope

When `useLoadingScope()` or the component's `loading` state is active, actions already supplied by the caller are rendered with their real labels, icons, and geometry. `InertWhileLoading` prevents interaction so a user cannot trigger an action based on stale or incomplete page data. An explicitly empty but known action list remains empty.

### Unknown Action Set

The component's `loading` prop specifically means that the action set is still being resolved. When it is true and `actions` is empty, the component renders a shape-appropriate skeleton:

- `icon-buttons` and `menu-primary` use an icon-sized placeholder.
- `primary-buttons` uses a labeled placeholder on the regular desktop row and an icon placeholder in the compact row.
- The mobile bottom bar uses a full-width labeled placeholder.

This prevents a false empty state from being confused with a page that genuinely has no actions.

### Hydration-Safe Mobile Offset

The mobile bar reads the composer dock height, but it does not apply that measured bottom offset until after hydration. This keeps server markup and the first hydrated render consistent. Once hydrated, the bar moves above a dock when the dock has a positive height.

The bar reports its own height, so the surrounding application can reserve the correct amount of space. If another surface covers the bar, it becomes invisible while retaining its layout room.

## Action Data Flow

```mermaid
sequenceDiagram
    participant Page as Page Header
    participant PA as PageActions
    participant Req as Requirement Adapter
    participant Layout as Responsive Variant
    participant Control as Button or Menu
    participant Handler as Caller Handler
    Page->>PA: Provide actions, variant, and loading state
    PA->>Req: Apply action requirements
    Req-->>PA: Resolved action descriptors
    PA->>Layout: Select desktop, narrow, or mobile presentation
    Layout->>Control: Render button, split button, or menu row
    Control-->>Handler: Invoke click or navigation when enabled
    Handler-->>Page: Update page state or navigate
```

For menu presentation, action descriptors are converted into menu items. Mobile conversion preserves labels, icons, links, split-button secondary actions, disabled state, and requirement metadata. Submenu children become sibling rows so the mobile menu remains directly actionable.

## Layout And Interaction Invariants

- The action order supplied by the caller is preserved except for `primary-buttons`, where accent actions are moved to the end.
- `showOnlyMobile` affects desktop rendering but does not remove an action from mobile conversion.
- `iconOnlyOnDesktop` changes desktop presentation without discarding the action's full mobile label.
- A single action can avoid an unnecessary mobile overflow menu in `icon-buttons`.
- `menuActions` are independent of the primary `actions` list and are added to the relevant overflow menu groups.
- A selector is intentionally hidden on mobile for `icon-buttons`, but is promoted into the mobile menu header for `menu-primary`.
- Requirement failures are represented as disabled controls rather than silently removing actions.
- Loading makes controls inert; it does not replace known controls with generic skeletons.
- The fixed mobile bar is limited to `primary-buttons` and its associated bottom-padding helper behavior.

## Usage Guidance

Use `PageActions` when a page needs a header action set that must adapt consistently across desktop and mobile. Select the variant based on the desired interaction model:

- Choose `icon-buttons` for compact header controls and optional overflow actions.
- Choose `primary-buttons` when actions should remain prominent and available in a mobile bottom bar.
- Choose `menu-primary` when secondary actions belong in an overflow menu but one or more primary actions should remain prominent.

Set `loading` only while the page is determining which actions exist. If the action descriptors are already final while another part of the page loads, omit `loading` so the controls remain live. For `primary-buttons` and `menu-primary`, apply `usePageActionsBottomPadding` to the page content to avoid obscuring the final mobile rows.

## Source And Ownership

Page Actions Ui is implemented by the OpenFrame OSS Library and consumed by OpenFrame OSS Frontend as part of the `@flamingo-stack/openframe-frontend-core` package. The authoritative source for the exported component, types, responsive rules, loading behavior, and mobile-bar integration is [`page-actions.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/page-actions.tsx).
