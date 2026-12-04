# Navigation Header Mingo Button

The Navigation Header Mingo Button is the reusable header control that launches or closes the Mingo AI drawer in an OpenFrame application. It is implemented by the shared `@flamingo-stack/openframe-frontend-core` library and consumed by applications such as `apps/web`.

The control combines the shared cell-style button contract with the Mingo agent mark and a responsive wordmark. Its state is exposed to assistive technology through `aria-pressed`, while its accessible label changes when the control acts as a close affordance.

## Module Scope

This module contains two public exports from the shared library:

| Export | Kind | Purpose |
| --- | --- | --- |
| `HeaderMingoButton` | React component | Renders the Mingo AI launcher or close control. |
| `HeaderMingoButtonProps` | TypeScript interface | Extends native button attributes with state and responsive-display options. |

The implementation source is in the [OpenFrame Frontend Core header-mingo-button source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/header-mingo-button.tsx). The frontend consumes the published `@flamingo-stack/openframe-frontend-core` preview artifact at version `0.0.977`.

## Architecture Overview

`HeaderMingoButton` is intentionally a presentational control. It does not own drawer state, perform navigation, or communicate with the Mingo service. The parent header or page owns those responsibilities and passes the current state through `isActive`.

```mermaid
flowchart LR
    Parent["App Header or Drawer Owner"] -->|"isActive and click handler"| MingoButton["HeaderMingoButton"]
    MingoButton --> CellButton["Shared Button with cell variant"]
    MingoButton --> AgentMark["Mingo Agent Mark"]
    MingoButton --> CloseIcon["Xmark Icon when closing"]
    CellButton --> HeaderSurface["Header cell surface and divider"]
```

### Shared Library Boundaries

The component is assembled from shared library primitives:

- `Button` supplies the `cell` visual variant and native button behavior.
- `AgentMark` renders the Mingo identity mark when the control is not displaying a close icon.
- `XmarkIcon` provides the active close affordance when the relevant responsive option is enabled.
- `cn` combines the responsive width class with any caller-provided `className`.

The component does not import an application-specific router, drawer implementation, API client, or state store. This keeps the control portable across header implementations.

## Component Contract

### HeaderMingoButtonProps

`HeaderMingoButtonProps` extends `React.ButtonHTMLAttributes<HTMLButtonElement>`. Therefore, callers can provide standard button properties such as `onClick`, `disabled`, `id`, `name`, `title`, and test selectors in addition to the module-specific options.

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `isActive` | `boolean` | `false` | Indicates that the Mingo drawer or surface is open. Sets `aria-pressed`. |
| `iconOnly` | `boolean` | `false` | Hides the `Mingo AI` wordmark and uses the compact header-cell width. |
| `closeWhenActive` | `boolean` | `false` | Allows the full wordmark control to show the close icon while active. |
| `className` | `string` | — | Adds caller-defined classes to the shared button. |
| Native button attributes | React button attributes | — | Forwarded to the underlying `Button`, including event handlers. |

### State Derivation

The rendered icon is controlled by one derived condition:

```typescript
const showClose = isActive && (iconOnly || closeWhenActive)
```

This produces the following behavior:

| Active state | Display mode | `closeWhenActive` | Icon | Visible label | Accessible label |
| --- | --- | --- | --- | --- | --- |
| Inactive | Full | Either | Mingo mark | `Mingo AI` | `Mingo AI` |
| Active | Full | `false` | Mingo mark | `Mingo AI` | `Mingo AI` |
| Active | Full | `true` | Close icon | `Mingo AI` | `Close Mingo AI` |
| Inactive | Icon-only | Either | Mingo mark | Hidden | `Mingo AI` |
| Active | Icon-only | Either | Close icon | Hidden | `Close Mingo AI` |

The component does not apply a separate active background. The pressed state is semantic and visualized primarily through the icon swap in close mode.

## Rendering Flow

The parent owns the drawer lifecycle. A click is forwarded through the native button contract; the parent changes `isActive`, and React re-renders the control with the corresponding icon and label.

```mermaid
sequenceDiagram
    participant User
    participant Header as App Header
    participant Button as HeaderMingoButton
    participant Drawer as Mingo Drawer

    User->>Button: Activates Mingo AI control
    Button->>Header: Invokes caller onClick handler
    Header->>Drawer: Opens or closes drawer
    Drawer-->>Header: Reports current open state
    Header->>Button: Renders with isActive
    Button-->>User: Updates aria-pressed, label, and icon
```

## Responsive Layout Behavior

The component supports two layout modes that match the header's cell geometry:

- Full mode uses `md:w-[140px]` from the medium breakpoint upward. This gives the right-side header cluster a predictable width and allows a loading placeholder to reserve the same space.
- Icon-only mode uses `w-[var(--top-nav-cell,3.5rem)]`. The CSS custom property aligns the compact control with the standard top-navigation cell, falling back to `3.5rem` when the variable is unavailable.
- The wordmark is rendered only when `iconOnly` is `false`.
- The icon remains `h-6 w-6 shrink-0` in both modes, preventing flexbox compression.

```mermaid
flowchart TD
    Start["Render HeaderMingoButton"] --> Mode{{"iconOnly?"}}
    Mode -->|"Yes"| Compact["Use top-navigation cell width"]
    Mode -->|"No"| Full["Use 140px width from md breakpoint"]
    Compact --> Active{{"isActive?"}}
    Full --> Active
    Active -->|"No"| Mingo["Show Mingo mark"]
    Active -->|"Yes and close mode"| Close["Show close X icon"]
    Active -->|"Yes without close mode"| Mingo
    Full --> Wordmark["Render Mingo AI wordmark"]
```

## Accessibility Behavior

The component provides an accessible button rather than relying on an icon-only visual cue:

- `type="button"` prevents accidental form submission when the control is placed inside a form.
- `aria-pressed={isActive}` communicates the drawer's toggle state to assistive technologies.
- The accessible name is `Mingo AI` in launcher mode and `Close Mingo AI` when the icon represents a close action.
- In icon-only mode, the visible wordmark is omitted but the accessible label remains available through `aria-label`.
- The close icon is decorative from the control's perspective because the button itself supplies the accessible name.

Callers should keep `isActive` synchronized with the actual drawer state. The component does not infer state from DOM presence or manage focus restoration after the drawer closes.

## Visual Composition

The control uses the shared `Button` with `variant="cell"`, preserving the header's common surface and interaction contract. The implementation comments identify the intended visual relationship:

- Resting surface: `ods-card`.
- Hover surface: `ods-bg-hover`.
- Header divider: supplied by the surrounding `AppHeader` `divide-x` layout.
- Mingo mark: the outer frame follows the button text color, while the eyes and corner block use the OpenFrame Design System cyan treatment.
- Close icon: uses the secondary text color and matches other header icon sizing.

These details are deliberately delegated to shared primitives and header layout styles wherever possible, rather than duplicated in this component.

## Integration Model

A typical integration connects the button to an application-owned drawer state:

```tsx
<HeaderMingoButton
  isActive={isMingoOpen}
  iconOnly={isNarrowViewport}
  onClick={() => setMingoOpen((open) => !open)}
/>
```

The example illustrates the contract rather than prescribing a particular state-management library. The parent may use React state, a context, or an application store, provided that it passes the resulting boolean back as `isActive`.

For a compact header control that doubles as the drawer close affordance, set `iconOnly` to `true`. For a full-width wordmark control that should show a close icon while the drawer is open, set `closeWhenActive` to `true`.

## Interaction States

| State | Layout | Semantics | Expected user action |
| --- | --- | --- | --- |
| Inactive full | Mingo mark plus `Mingo AI` | `aria-pressed="false"`, label `Mingo AI` | Open the Mingo drawer. |
| Active full, launcher treatment | Mingo mark plus `Mingo AI` | `aria-pressed="true"`, label `Mingo AI` | Toggle the active Mingo surface through the parent handler. |
| Active full, close treatment | Close icon plus `Mingo AI` | `aria-pressed="true"`, label `Close Mingo AI` | Close the Mingo drawer. |
| Inactive compact | Mingo mark only | `aria-pressed="false"`, label `Mingo AI` | Open the Mingo drawer from a narrow header. |
| Active compact | Close icon only | `aria-pressed="true"`, label `Close Mingo AI` | Close the Mingo drawer. |

There is no component-level loading, error, or disabled-state policy beyond the native button attributes accepted by `HeaderMingoButtonProps`. Applications that need to disable the control can pass `disabled` and should ensure the surrounding drawer state remains consistent.

## Data And Control Flow

No domain data crosses this component. The only application-controlled value is the boolean active state, while the click event is forwarded to the parent.

```mermaid
flowchart LR
    User["User interaction"] --> Event["Native button click event"]
    Event --> Owner["Application state owner"]
    Owner --> State["Mingo drawer open state"]
    State --> Active["isActive prop"]
    Active --> Semantics["aria-pressed and accessible label"]
    Active --> Presentation["Mingo mark or close icon"]
    Active --> Geometry["Full or compact header width"]
```

## Testing Considerations

Tests for consumers of this module should verify observable behavior rather than implementation details:

1. The inactive control exposes the `Mingo AI` accessible name and `aria-pressed="false"`.
2. Passing `isActive` changes `aria-pressed` to `true`.
3. `iconOnly` removes the visible `Mingo AI` wordmark while retaining an accessible name.
4. `iconOnly` plus `isActive` exposes `Close Mingo AI` and renders the close affordance.
5. `closeWhenActive` changes the full-width active control to the close affordance without hiding the wordmark.
6. Native props such as `onClick` and `disabled` reach the underlying button.
7. The control does not submit a surrounding form because its type is `button`.

The shared library source is the authoritative location for implementation-level details. Consumer tests should avoid asserting generated CSS internals unless the header layout contract itself is under test.

## Maintenance Notes

When changing this module, preserve the following contracts:

- Keep the component controlled through `isActive`; do not introduce an internal drawer state without a deliberate API change.
- Keep `aria-pressed` synchronized with the value that determines the drawer state.
- Preserve the accessible label distinction between opening Mingo AI and closing it.
- Maintain the compact width fallback so the icon-only control remains aligned in headers that do not define `--top-nav-cell`.
- Forward native button props after the component's required defaults so callers can continue to customize standard behavior.
- Keep shared visual primitives such as `Button`, `AgentMark`, and `XmarkIcon` as the source of common styling and iconography.

## Related Shared Concepts

The module participates in the broader navigation layer through the shared `AppHeader`, `HeaderButton`, and Mingo AI navigation primitives. Those components define the surrounding header composition, general cell behavior, and higher-level assistant-opening conventions. This module remains focused on the specialized Mingo header affordance and does not duplicate those responsibilities.
