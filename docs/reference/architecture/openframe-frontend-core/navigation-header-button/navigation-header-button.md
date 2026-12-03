# Navigation Header Button

The Navigation Header Button module provides a reusable button primitive for OpenFrame navigation surfaces. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the web application through the library dependency. The primitive standardizes active-state styling, icon placement, unread indicators, disabled behavior, and responsive sizing for top navigation cells and compact sidebar controls.

## Module Scope

The module exposes one implementation and one public props contract:

- `HeaderButton`: the rendered button component.
- `HeaderButtonProps`: the TypeScript props interface extending the native React button attributes.

The implementation is located in the OpenFrame Frontend Core library:

- [Source File](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/header-button.tsx)

The module does not fetch data, perform navigation by itself, or own unread state. Callers provide the icon, active state, event handlers, and any data-dependent behavior.

## Architectural Role

`HeaderButton` is a presentation and interaction boundary between navigation containers and the shared UI button system. It delegates the base button behavior to `Button`, uses `cn` to compose conditional classes, and optionally places `UnreadDot` beside the supplied icon.

```mermaid
flowchart LR
    Caller["Navigation Consumer"] --> Header["HeaderButton"]
    Header --> Button["Shared Button"]
    Header --> ClassNames["Class Name Composer"]
    Header --> Dot["Unread Dot"]
    Header --> Browser["Native Button Behavior"]
```

The broader navigation system can use the same primitive for top-bar actions, notification affordances, account or utility actions, and compact sidebar footer controls. Specialized modules such as global search, the Mingo button, organization filtering, and notification controls can supply their own domain behavior while reusing this visual contract.

## Public API

### HeaderButtonProps

`HeaderButtonProps` extends `React.ButtonHTMLAttributes<HTMLButtonElement>`, so standard button attributes and event handlers remain available. The module adds the following props:

| Prop | Type | Default | Purpose |
| --- | --- | --- | --- |
| `isActive` | `boolean` | `false` | Sets `data-state="active"` when the control represents the active or pressed navigation state. |
| `icon` | `React.ReactNode` | Required | Content rendered as the button icon. |
| `showUnreadDot` | `boolean` | `false` | Adds the shared unread indicator at the icon's top-right corner. |
| `size` | `'cell' \| 'compact'` | `'cell'` | Selects full navigation-cell sizing or compact sidebar sizing. |
| `className` | `string` | Not set | Adds caller-supplied classes after the module's size-specific classes. |

Because native button attributes are forwarded, callers can provide `aria-label`, `title`, `disabled`, `onClick`, `type`, and other supported attributes. The component does not define a default `type`, so forms should pass `type="button"` when accidental form submission must be prevented.

## Rendering Behavior

The component normalizes three local values before rendering:

1. `isActive` defaults to `false`.
2. `showUnreadDot` defaults to `false`.
3. `size` defaults to `'cell'`.

It derives `compact` from `size === 'compact'`, then renders the shared `Button` with `variant="cell"`. When active, it adds `data-state="active"`; otherwise, the attribute is omitted.

```mermaid
flowchart TD
    Start["Receive HeaderButton Props"] --> Defaults["Apply Defaults"]
    Defaults --> Mode{"Compact Size?"}
    Mode -->|"No"| Cell["Use Top Navigation Cell Classes"]
    Mode -->|"Yes"| Compact["Use Sidebar Compact Classes"]
    Cell --> Indicator{"Show Unread Dot?"}
    Compact --> Indicator
    Indicator -->|"No"| Icon["Render Icon"]
    Indicator -->|"Yes"| Wrap["Wrap Icon in Relative Inline Flex"]
    Wrap --> Dot["Render Unread Dot"]
    Icon --> Output["Render Shared Cell Button"]
    Dot --> Output
```

## Size Modes

### Cell Mode

`cell` is the default mode for a top navigation bar. The button receives a width based on the `--top-nav-cell` custom property, with a `3.5rem` fallback for standalone use. The component therefore follows the enclosing top navigation shell when the shell provides its responsive cell size.

This mode is appropriate when the button should occupy a complete square-like navigation cell and align with neighboring top-bar controls.

### Compact Mode

`compact` is intended for a grouped navigation sidebar footer slot. Its base classes provide:

- A 44px height through `h-11`.
- Full available width.
- Left alignment and compact horizontal padding.
- A 20px icon size through descendant SVG rules.
- A minimum-height reset so the control does not stretch the sidebar rail.
- Disabled styling that prevents hover background changes.

At the `@[140px]/of-nav-sidebar` container breakpoint, the control becomes a 32px rounded icon button, centers its content, and removes horizontal padding. The intended icon size remains 20px. This lets the same component adapt from a narrow rail row to a wider sidebar footer control.

```mermaid
flowchart LR
    Rail["Sidebar Rail"] --> Base["44px Full-Width Row Cell"]
    Base --> Breakpoint{"Sidebar Width At Least 140px?"}
    Breakpoint -->|"No"| Row["Left-Aligned Icon Row"]
    Breakpoint -->|"Yes"| IconButton["32px Centered Rounded Icon Button"]
```

## Active State

The active state is represented semantically in the DOM through `data-state="active"`. The component does not maintain active state internally and does not infer it from the current route. A parent navigation component must determine whether the action is active and pass `isActive` accordingly.

This separation keeps route matching, selection state, and visual presentation independent:

- Navigation logic decides whether an item is active.
- `HeaderButton` exposes that decision as a data attribute.
- The shared button variant and surrounding styles determine the visual treatment.

When `isActive` is false, `data-state` is omitted rather than set to an inactive string. This allows CSS selectors to distinguish the active state without requiring an additional inactive state convention.

## Unread Indicator

When `showUnreadDot` is enabled, the icon is wrapped in a `relative inline-flex` span and `UnreadDot` is rendered alongside it. The wrapper establishes the positioning context used by the indicator, keeping dot placement coupled to the icon rather than to the outer navigation cell.

The indicator receives a mode based on the button size:

- `compact` mode passes `size="fixed"`, matching the sidebar's fixed dot treatment.
- `cell` mode passes `size="responsive"`, matching the top bar's responsive treatment.

The module does not calculate unread counts or decide when the dot is shown. Those responsibilities remain with the caller or a higher-level notification component.

```mermaid
sequenceDiagram
    participant Consumer as Navigation Consumer
    participant Header as Header Button
    participant Button as Shared Button
    participant Dot as Unread Dot
    Consumer->>Header: Pass icon and display state
    Header->>Button: Render cell variant and composed classes
    alt unread indicator enabled
        Header->>Dot: Render fixed or responsive dot
        Header-->>Consumer: Return button with icon and indicator
    else unread indicator disabled
        Header-->>Consumer: Return button with icon only
    end
```

## Disabled Behavior

Native disabled behavior comes from the underlying shared `Button` and forwarded button props. Compact mode adds explicit classes for a not-allowed cursor, reduced opacity, and a transparent hover background when disabled. Cell mode relies on the shared button styling for disabled presentation.

Callers should pass `disabled` whenever the action is unavailable. If the control is visually disabled but still interactive, it should not use this prop; instead, callers should provide an appropriate explanation and interaction policy.

## Class Composition And Extensibility

The component composes classes in this order:

1. Size-specific classes for `cell` or `compact` mode.
2. The caller's `className` value.
3. The resulting class list passed through `cn` to the shared `Button`.

This gives consumers a controlled extension point while preserving the module's layout defaults. Overrides should be narrowly scoped to the consuming layout. In particular, callers should avoid changing icon dimensions or positioning when `showUnreadDot` is enabled unless they also verify the indicator alignment.

## Interaction And Accessibility

`HeaderButton` inherits keyboard and pointer interaction from the underlying button implementation and native button attributes. Consumers are responsible for supplying an accessible name when the icon is not accompanied by visible text. Typical options include:

- `aria-label` for icon-only controls.
- `title` as supplemental hover text, not as the only accessibility strategy.
- `aria-pressed` when the action is a toggle whose pressed state should be announced.

`isActive` sets `data-state` for styling but does not automatically set `aria-current` or `aria-pressed`. The correct ARIA attribute depends on the control's meaning: navigation selection may use an appropriate current-state attribute, while a toggle should expose its pressed state explicitly.

The component does not render a tooltip, focus manager, menu, or dialog. Those behaviors belong to the consuming navigation feature.

## Data And Control Flow

The module is intentionally data-free. Its runtime flow is local to the render operation:

```mermaid
flowchart TD
    Props["Native Button Props Plus Header Props"] --> State["Derive Active, Compact, and Indicator Modes"]
    State --> Classes["Compose Variant and Layout Classes"]
    State --> Content["Choose Icon or Icon Plus Dot"]
    Classes --> Shared["Shared Button Component"]
    Content --> Shared
    Shared --> DOM["Interactive Button Element"]
```

No API request, subscription, router call, storage access, or global state update originates in this module. Any such operation occurs in the consumer's event handler or in a parent feature component.

## Integration Guidance

Use `HeaderButton` when an action needs the visual and layout contract of a navigation cell. A consumer should:

1. Choose `cell` for a top-bar control and `compact` for a sidebar footer control.
2. Supply an icon with dimensions compatible with the selected mode.
3. Supply an accessible name for icon-only buttons.
4. Pass `isActive` from the navigation or route state when applicable.
5. Pass `showUnreadDot` only when the parent has an unread condition to communicate.
6. Forward action behavior through normal button props such as `onClick`, `disabled`, and `type`.
7. Use `className` only for layout-specific refinements that do not conflict with the primitive's sizing contract.

A conceptual usage shape is shown below. The example is illustrative and does not prescribe a particular icon library or navigation route.

```tsx
<HeaderButton
  type="button"
  aria-label="Open notifications"
  icon={<NotificationIcon />}
  isActive={notificationsOpen}
  showUnreadDot={hasUnreadNotifications}
  onClick={openNotifications}
/>
```

For a compact sidebar footer action:

```tsx
<HeaderButton
  type="button"
  size="compact"
  aria-label="Open account menu"
  icon={<AccountIcon />}
  onClick={openAccountMenu}
/>
```

## Related Navigation Responsibilities

The module should remain focused on the button surface. Related concerns belong in their respective navigation features:

- Top navigation layout determines `--top-nav-cell` and surrounding alignment.
- Sidebar layout determines the `of-nav-sidebar` container breakpoint.
- Navigation matching determines `isActive`.
- Notification features determine unread state.
- Account, search, Mingo, and organization controls determine click behavior and overlays.
- The shared button implementation determines the base `cell` variant, focus treatment, and common disabled behavior.

Keeping these responsibilities separate prevents the button primitive from becoming coupled to a specific route, overlay, notification source, or account model.

## Testing Considerations

Tests for consumers and the shared primitive should verify behavior rather than implementation details wherever possible:

- The default mode renders the shared cell variant and the supplied icon.
- `isActive` adds `data-state="active"` and the default state does not add the attribute.
- `size="compact"` applies compact layout behavior.
- `showUnreadDot` renders one unread indicator and preserves the icon.
- Compact unread indicators use the fixed dot mode; cell indicators use the responsive mode.
- Native attributes and event handlers are forwarded.
- Disabled compact controls expose disabled behavior and the compact disabled styling.
- Icon-only uses include an accessible name.
- Caller class names are preserved alongside the module's classes.

Responsive tests should exercise the compact control both below and at the 140px sidebar container breakpoint. Visual regression coverage is especially useful for verifying icon alignment, dot placement, and the transition from a full-width rail row to a 32px centered button.

## Design Constraints And Maintenance Notes

- Keep `HeaderButton` stateless; active and unread state belongs to callers.
- Preserve the `variant="cell"` contract unless the shared button API changes intentionally.
- Preserve the `--top-nav-cell` fallback so standalone rendering remains usable.
- Treat the 20px compact icon size and 32px wide-sidebar control as coordinated values.
- Keep the unread wrapper positioned relative so the shared dot remains anchored to the icon.
- Avoid adding route, data-fetching, or notification-store dependencies to this low-level primitive.
- When changing class names, validate both top navigation and sidebar consumers because the same component serves both layouts.

## Summary

Navigation Header Button is a small shared primitive with a deliberately narrow responsibility: render a consistent, accessible navigation button surface while allowing consumers to control state and behavior. Its two size modes cover top-bar cells and compact sidebar footer controls; its active data attribute supports navigation styling; and its optional unread indicator centralizes notification-dot placement without embedding notification logic.
