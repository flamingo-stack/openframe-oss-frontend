# Ui Hover Dropdown

The Ui Hover Dropdown module provides a reusable, portal-based dropdown for presenting related actions or links when a trigger is hovered or clicked. It is implemented by the OpenFrame Frontend Core library and consumed by this frontend through the `@flamingo-stack/openframe-frontend-core` artifact.

The component is intentionally presentation-focused. It renders links, buttons, labels, optional icons, and an optional secondary action, while allowing callers to supply the anchor implementation needed for application-aware navigation.

## Module Scope

The Ui Hover Dropdown module contains one source file and three documented public identities:

- `HoverDropdown`: the interactive dropdown component.
- `HoverDropdownItem`: the item data shape used to describe each row.
- `HoverDropdownRenderAnchorArgs`: the argument shape passed to a custom anchor renderer.

The implementation is located in the [OpenFrame Frontend Core hover dropdown source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/hover-dropdown.tsx).

## Architectural Role

The module sits at the UI boundary between a trigger and a list of contextual actions. It does not fetch data, own application navigation, or apply business rules to links. Instead, it coordinates interaction state, DOM measurement, portal placement, and row rendering.

```mermaid
flowchart LR
    Trigger["Trigger content"] --> Dropdown["HoverDropdown"]
    Dropdown --> State["Open state and hide timer"]
    Dropdown --> Placement["Viewport placement"]
    Dropdown --> Portal["Portal host"]
    Portal --> Panel["Fixed dropdown panel"]
    Panel --> Rows["Link, button, or label rows"]
    Rows --> Renderer["Optional renderAnchor"]
    Renderer --> Navigation["Caller-owned navigation"]
```

### Runtime Dependency Boundary

The source is part of the `@flamingo-stack/openframe-frontend-core` package consumed by the frontend. The package supplies the component implementation and its shared UI dependencies, including the button, link shim, layout-effect hook, and React portal integration.

The repository ecosystem records the package as an npm dependency at the preview version URL below:

`https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

The component itself has no network, GraphQL, NATS, or persistent-storage responsibilities.

## Component API

### HoverDropdown

`HoverDropdown` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `React.ReactNode` | Required | Trigger content. The dropdown is positioned relative to this content. |
| `items` | `HoverDropdownItem[]` | Required | Rows displayed in the panel. An empty array disables the wrapper and returns the children directly. |
| `side` | `'top' \| 'bottom'` | `'top'` | Preferred fallback direction when the panel cannot fit beside the trigger. |
| `hideDelay` | `number` | `200` | Delay in milliseconds before closing after the pointer leaves the trigger or panel. |
| `className` | `string` | Unset | Additional classes appended to the fixed panel. |
| `renderAnchor` | `(args: HoverDropdownRenderAnchorArgs) => React.ReactNode` | Internal default anchor | Optional renderer for rows with an `href`. Use this to integrate application-specific navigation. |

The component's props interface is internal to the source file, but the exported `HoverDropdown` function is the public rendering entry point.

### HoverDropdownItem

Each item can contain the following fields:

| Field | Type | Description |
| --- | --- | --- |
| `label` | `string` | Visible row text. It is truncated when it exceeds the available row width. |
| `icon` | `React.ReactNode` | Optional leading icon. SVG descendants receive a small icon size through the row classes. |
| `href` | `string` | When present, the primary action is rendered through `renderAnchor`. |
| `targetPlatform` | `string \| null \| undefined` | Platform information forwarded to the custom anchor renderer. |
| `path` | `string \| null \| undefined` | Optional in-application document path forwarded to the custom anchor renderer. |
| `alwaysNewTab` | `boolean \| undefined` | Deprecated caller-side hint. The dropdown forwards it but does not enforce a target policy. |
| `onClick` | `() => void` | Primary callback for items without an `href`. |
| `secondaryAction` | `{ icon, label, onClick }` | Optional independent icon-button action rendered at the right edge of the row. |

`icon` is a React node. The `secondaryAction.icon` is also a React node, while `secondaryAction.label` is used for both the accessible label and the browser tooltip.

### HoverDropdownRenderAnchorArgs

A custom anchor renderer receives:

| Field | Type | Description |
| --- | --- | --- |
| `href` | `string` | The item destination. |
| `targetPlatform` | `string \| null \| undefined` | Caller-defined platform routing context. |
| `path` | `string \| null \| undefined` | Caller-defined in-app document path. |
| `alwaysNewTab` | `boolean \| undefined` | Deprecated compatibility field. |
| `className` | `string` | Classes required for the primary row action layout. |
| `children` | `React.ReactNode` | Prepared icon and label content. |

The renderer must return the interactive anchor or navigation element. The dropdown does not inspect or alter the returned element.

## Rendering Modes

The row mode is selected from the item fields in this order:

1. An item with `href` uses the custom renderer, or the default internal link component when no renderer is supplied.
2. An item without `href` and without `onClick` renders a non-interactive label.
3. An item without `href` but with `onClick` renders a button.
4. Any row may independently render a secondary icon-button action.

```mermaid
flowchart TD
    Item["Dropdown item"] --> HasHref{{"Has href?"}}
    HasHref -->|"Yes"| Anchor["Render anchor primary action"]
    HasHref -->|"No"| HasClick{{"Has onClick?"}}
    HasClick -->|"Yes"| Button["Render button primary action"]
    HasClick -->|"No"| Label["Render non-interactive label"]
    Anchor --> Secondary{{"Has secondary action?"}}
    Button --> Secondary
    Label --> Secondary
    Secondary -->|"Yes"| SecondaryButton["Render independent icon button"]
    Secondary -->|"No"| Complete["Complete row"]
    SecondaryButton --> Complete
```

## Interaction Lifecycle

The dropdown supports both pointer hover and click toggling:

- Entering the trigger calls `show`, cancels any pending hide timer, selects a portal host, and opens the panel.
- Leaving the trigger schedules closure after `hideDelay`.
- Entering the panel calls `show` again, keeping the panel open while the pointer travels from the trigger into the portal.
- Leaving the panel schedules closure using the same delay.
- Clicking the trigger stops propagation, cancels a pending hide, selects the portal host, and toggles the open state. This gives touch-oriented users a way to open the menu even though touch devices do not provide hover.
- Clicking a secondary action prevents the row's default behavior and stops propagation before invoking its callback.

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Trigger
    participant Dropdown as HoverDropdown
    participant Panel as Portal panel
    User->>Trigger: Pointer enters
    Trigger->>Dropdown: show()
    Dropdown->>Dropdown: Cancel hide timer
    Dropdown->>Dropdown: Select portal host and open
    Dropdown->>Panel: Render panel
    User->>Panel: Pointer enters
    Panel->>Dropdown: show()
    User->>Panel: Pointer leaves
    Panel->>Dropdown: hide()
    Dropdown->>Dropdown: Wait hideDelay
    Dropdown->>Panel: Close panel
```

## Portal And Placement Strategy

The panel is rendered with `createPortal`, and its CSS position is `fixed`. This prevents local `overflow: hidden` containers, message lists, sheets, and similar stacking contexts from clipping the dropdown.

### Portal Host Selection

When opening, the component selects one of two hosts:

- The page body for ordinary surfaces.
- The nearest active modal dialog when `document.body.style.pointerEvents` is `none` and the trigger is inside an element with `role="dialog"`.

The modal check reflects the application's modal behavior: a modal can disable pointer events outside the dialog, so a panel portaled to the body would become unreachable while the pointer moves from the trigger to the panel.

```mermaid
flowchart TD
    Open["Dropdown opens"] --> ModalCheck{{"Body pointer events are none?"}}
    ModalCheck -->|"No"| Body["Use document body"]
    ModalCheck -->|"Yes"| DialogCheck{{"Trigger is inside role dialog?"}}
    DialogCheck -->|"Yes"| Dialog["Use nearest dialog"]
    DialogCheck -->|"No"| Body
    Body --> Portal["Create portal"]
    Dialog --> Portal
```

### Viewport-Fit Placement

A layout effect measures the live trigger and panel rectangles before paint. The panel's measured dimensions are therefore available before its first visible frame, avoiding a visible position jump.

Placement follows this policy:

1. Prefer the right side of the trigger when there is at least an eight-pixel margin for the panel.
2. Otherwise use the left side when it fits.
3. If neither side fits, align near the trigger's left edge and place above or below according to `side` and available vertical space.
4. Clamp fallback coordinates to an eight-pixel viewport margin.
5. If the portal host is transformed and `fixed` coordinates resolve against that surface rather than the viewport, measure the panel after placement and correct the coordinate by the observed offset.

The right and left side preference is deliberate: `side` controls the fallback above-or-below decision, not the first placement attempt.

```mermaid
flowchart TD
    Measure["Measure trigger and panel"] --> Right{{"Panel fits right?"}}
    Right -->|"Yes"| PlaceRight["Place four pixels right"]
    Right -->|"No"| Left{{"Panel fits left?"}}
    Left -->|"Yes"| PlaceLeft["Place four pixels left"]
    Left -->|"No"| Vertical["Choose above or below"]
    PlaceRight --> Correct["Correct transformed-host offset"]
    PlaceLeft --> Correct
    Vertical --> Clamp["Clamp to viewport margins"]
    Clamp --> Correct
    Correct --> Visible["Panel is visible"]
```

## Styling And Layout

The panel has these built-in layout characteristics:

- Fixed positioning with a high stacking order.
- Maximum height of 420 pixels with vertical scrolling.
- Minimum width of 220 pixels and maximum width of 340 pixels.
- Rounded border, card background, border color, and shadow classes from the design system.
- One-pixel internal padding.

Rows use a flex layout with a growing primary action and an optional fixed-width secondary action. The primary label is truncated rather than allowed to expand the panel indefinitely. The component accepts `className` for additional panel classes, but callers should avoid overriding the positioning model because `left` and `top` are controlled by the layout effect.

## Navigation Integration

The default anchor renderer uses the package's link shim and passes the item `href` and computed row classes through. This is suitable for ordinary links.

Consumers that need runtime-aware navigation can provide `renderAnchor`. The component forwards `targetPlatform`, `path`, and `alwaysNewTab` without deciding whether navigation should occur in the same tab, a new tab, an embedded surface, or an in-page document tree. This keeps routing policy in the consuming application and allows the same dropdown to be used in chat and non-chat surfaces.

A typical usage shape is:

```tsx
<HoverDropdown
  items={[
    { label: 'Open record', href: '/records/42', targetPlatform: 'openframe' },
    {
      label: 'Ask about record',
      secondaryAction: {
        icon: <AskIcon />,
        label: 'Ask about record',
        onClick: openAssistant,
      },
    },
  ]}
  renderAnchor={({ href, className, children, path, targetPlatform }) => (
    <RuntimeAwareAnchor
      href={href}
      path={path}
      targetPlatform={targetPlatform}
      className={className}
    >
      {children}
    </RuntimeAwareAnchor>
  )}
>
  <span>Related records</span>
</HoverDropdown>
```

The example illustrates the contract rather than prescribing a specific application anchor. The actual anchor implementation must be supplied by the consuming surface.

## Empty-State Behavior

When `items` is empty, the component returns `children` directly and does not render its wrapper, event handlers, portal, or panel. This is useful when item data is loaded asynchronously or filtered down to no results. It also means the trigger does not gain dropdown interaction behavior until at least one item exists.

All hooks are declared before this conditional return. Consequently, changing the item list between empty and populated states does not change the number or ordering of hooks rendered by the component.

## Event Isolation

The component deliberately prevents unrelated ancestor interactions in two places:

- Trigger clicks call `stopPropagation`, preventing a parent message or chip click handler from reacting to the dropdown toggle.
- Secondary action clicks call both `preventDefault` and `stopPropagation`, ensuring that the secondary action does not navigate through the primary row action or trigger an ancestor action.

The primary link or button action is otherwise left to the supplied item callback or anchor renderer.

## Accessibility Considerations

The implementation provides useful native interaction semantics for row actions:

- Link rows use an anchor-like renderer.
- Callback rows use a button.
- Secondary actions are buttons with an `aria-label` and `title` from `secondaryAction.label`.
- Non-action rows are explicitly rendered as spans.

The component does not add a menu role, keyboard navigation model, focus management, escape-key handling, or an explicit accessible relationship between the trigger and panel. Consumers that require those behaviors should wrap or extend the component at the application level, and trigger content should remain accessible on its own.

## Operational And Maintenance Notes

- The component is a client component because it uses React state, refs, browser measurements, portals, and pointer events.
- `useIsomorphicLayoutEffect` is used for placement so browser measurement occurs before paint while remaining safe for environments that render on the server.
- The hide timer is cleared whenever the dropdown is shown or toggled, reducing accidental closure during pointer travel.
- `alwaysNewTab` is retained for compatibility but is not interpreted by the dropdown. New-tab behavior belongs to `renderAnchor`.
- Array indexes are used as row keys. If the surrounding data can reorder while the panel is open, callers should consider whether stable item ordering is sufficient for their use case.
- The panel's placement is recalculated by the layout effect after commits. Window resize and scroll do not have explicit event listeners in this component, so callers should account for those constraints when embedding it in highly dynamic surfaces.

## Data And Control Flow Summary

```mermaid
flowchart LR
    Data["Item data"] --> Branch["Select row mode"]
    Trigger["Trigger pointer or click"] --> OpenState["Open state"]
    OpenState --> Host["Select body or dialog host"]
    Host --> Portal["Render through portal"]
    Portal --> Measure["Measure trigger and panel"]
    Measure --> Position["Set fixed coordinates"]
    Branch --> Panel["Render panel rows"]
    Position --> Panel
    Panel --> Action["Anchor, button, label, or secondary action"]
    Action --> Caller["Caller callback or navigation policy"]
```

## Source And Ownership

The Ui Hover Dropdown implementation is owned by the OpenFrame OSS Library repository and is assembled into this frontend through the OpenFrame Frontend Core package. Changes to the component's behavior should therefore be made in the library source, then consumed here through the repository's pinned dependency workflow.
