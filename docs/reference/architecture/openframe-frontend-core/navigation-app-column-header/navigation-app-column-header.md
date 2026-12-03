# Navigation App Column Header

The Navigation App Column Header module provides the reusable 56-pixel header for a work-area column in OpenFrame. It combines a title with optional back navigation, host-provided leading content, contextual actions, split-layout control, and close behavior. The component is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed by applications such as `apps/web`.

The implementation is intentionally presentational: it renders controls and invokes callbacks supplied by its host. Work-area layout state, routing, page history, and column lifecycle remain outside the component.

## Module Scope

The module contains one public component contract:

| Component | Responsibility |
| --- | --- |
| `AppColumnHeaderProps` | Defines the title, optional navigation controls, layout action, close action, labels, and styling extension points accepted by the header. |
| `AppColumnHeader` | Renders the header surface and its ordered cells. |

The implementation source is available in the [OpenFrame frontend core library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/app-column-header.tsx).

## Architectural Role

A work-area column is a focused surface such as a chat column or page column. The header is the column's chrome rather than page content. It establishes a consistent horizontal contract while allowing the host application to supply domain-specific content and behavior.

```mermaid
flowchart LR
    Host["Work-area host"] --> Header["AppColumnHeader"]
    Header --> Title["Title region"]
    Header --> Back["Optional back cell"]
    Header --> Leading["Optional leading content"]
    Header --> Actions["Optional action cells"]
    Header --> Layout["Optional layout button"]
    Header --> Close["Optional close button"]
    Header --> Callbacks["Host callbacks"]
```

The module sits between layout orchestration and reusable navigation primitives:

```mermaid
flowchart TD
    Layout["App layout and work area"] --> Column["Chat or page column"]
    Column --> Header["Navigation App Column Header"]
    Header --> Button["HeaderButton"]
    Header --> BackType["ColumnBack contract"]
    Header --> Squeeze["Work-area squeeze tokens"]
    Button --> ButtonBase["Cell button primitive"]
```

`AppColumnHeader` does not own the work-area divider or decide when a column is squeezed. It responds to the `squeezed` data state placed on an ancestor by the surrounding work-area layout.

## Rendered Structure

The header renders a single `div` with `data-column-header` and the following order:

1. The optional back button.
2. The optional leading region.
3. The flexible, truncating title region.
4. Optional host actions.
5. The optional full-screen or restore-split button.
6. The optional close button.

```mermaid
flowchart LR
    Start["Header surface"] --> Back["Back"]
    Back --> Leading["Leading"]
    Leading --> Title["Flexible title"]
    Title --> Actions["Host actions"]
    Actions --> Layout["Layout action"]
    Layout --> Close["Close"]
```

Optional cells are omitted rather than rendered disabled. In particular, `layoutAction` controls whether a layout button exists, while `onClose` controls whether a close button exists.

## Public API

### `AppColumnHeaderProps`

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `title` | `ReactNode` | Required | Content shown in the flexible title region. The rendered text is constrained to one line and truncated when necessary. |
| `back` | `ColumnBack \| null` | Omitted | Adds a leading back button. `ColumnBack` provides `onClick` and an optional accessible `label`. |
| `leading` | `ReactNode` | Omitted | Adds host-owned content before the title, after the back cell. It is kept visible while squeezed. |
| `actions` | `ReactNode` | Omitted | Adds host-owned cells after the title. The supplied content is hidden while squeezed. |
| `layoutAction` | `'fullscreen' \| 'restore-split'` | Omitted | Selects the layout glyph and semantic default label. |
| `onLayoutAction` | `() => void` | Omitted | Called when the layout button is activated. The host decides whether to enter full screen or restore the split. |
| `layoutActionLabel` | `string` | Action-specific default | Overrides the accessible name and tooltip for the layout button. |
| `onClose` | `() => void` | Omitted | Adds a close button and calls the callback on activation. |
| `closeLabel` | `string` | `Close` | Overrides the accessible name and tooltip for the close button. |
| `className` | `string` | Omitted | Adds classes to the outer header surface. |

The `ColumnBack` contract is small by design:

```typescript
interface ColumnBack {
  label?: string;
  onClick: () => void;
}
```

## Layout Actions

The layout action is a semantic state rather than a direct layout command:

| Value | Icon | Default label | Expected host behavior |
| --- | --- | --- | --- |
| `fullscreen` | `Expand01Icon` | `Full screen` | Make the current column occupy the work area and hide the other column. |
| `restore-split` | `Collapse02Icon` | `Show side by side` | Restore the hidden column beside the current column. |

The component does not toggle this value internally. A parent should update `layoutAction` after handling `onLayoutAction` so the icon and accessible label reflect the new state.

```mermaid
stateDiagram-v2
    [*] --> SplitView
    SplitView --> FullscreenView: fullscreen action
    FullscreenView --> SplitView: restore-split action
```

If `layoutActionLabel` is provided, it is used for both the button's `aria-label` and its `title`. If it is omitted, the component uses the default associated with the action value.

## Responsive And Squeezed Behavior

The work area can fold a column's divider, leaving only a constrained visible width. The header uses shared squeeze classes to preserve the controls that let a user navigate away or change the layout:

- The outer header becomes sticky for a squeezed chat column and uses `--work-area-visible-width`.
- The back cell, leading content, layout cell, and close cell can shrink and lose horizontal padding.
- The title has `min-w-0`, `flex-1`, and `truncate`, so it yields space before fixed controls do.
- Host `actions` receive `SQUEEZED_HIDDEN`, so contextual actions disappear when the column is squeezed.
- `HeaderButton` supplies square cells using `--top-nav-cell`, with a 56-pixel fallback for standalone use.

```mermaid
flowchart TD
    Normal["Normal column width"] --> Squeezed["Ancestor marks column squeezed"]
    Squeezed --> Sticky["Header stays visible at visible width"]
    Squeezed --> Keep["Back, leading, layout, and close remain available"]
    Squeezed --> Hide["Host action cells are hidden"]
    Squeezed --> Truncate["Title gives up space and truncates"]
```

This behavior protects the primary escape and layout controls. A back button is treated as a way out of the column rather than as optional decoration, so it remains available under pressure.

## Component Interaction

The following sequence describes a typical user interaction. The host owns state transitions; the header only emits events.

```mermaid
sequenceDiagram
    participant User
    participant Header as AppColumnHeader
    participant Host as Work-area host
    participant Layout as Work-area layout
    User->>Header: Activates layout button
    Header->>Host: Calls onLayoutAction
    Host->>Layout: Updates column visibility and action state
    Layout-->>Header: Renders new layoutAction
    User->>Header: Activates close or back
    Header->>Host: Calls onClose or back.onClick
    Host->>Layout: Navigates or removes the column
```

For an action supplied through `actions`, the header renders the host content without inspecting or handling its events. Each action is expected to provide its own button semantics and cell border, consistent with `HeaderButton`.

## Styling And Accessibility

The outer surface uses the OpenFrame design-system classes for:

- Fixed header height through `h-14`.
- Panel background and panel-border colors.
- Viewport-layer typography and spacing behavior.
- A bottom divider separating chrome from column content.

Interactive controls use `HeaderButton`, which delegates button behavior to the shared cell-button primitive. The component supplies accessible names and tooltip text for the built-in controls:

- Back: the `ColumnBack.label`, or `Back`.
- Layout: `layoutActionLabel`, or `Full screen` / `Show side by side`.
- Close: `closeLabel`, or `Close`.

The title is content, not an interactive control. Because it truncates visually, hosts should provide a meaningful full title and avoid relying on the truncated rendering as the only available identifier.

## Data Flow And Ownership

```mermaid
flowchart TD
    Props["AppColumnHeader props"] --> Render["Render header cells"]
    BackProp["ColumnBack"] --> BackCell["Back HeaderButton"]
    LayoutProp["layoutAction"] --> LayoutCell["Layout HeaderButton"]
    CloseProp["onClose"] --> CloseCell["Close HeaderButton"]
    HostActions["actions ReactNode"] --> ActionRegion["Host action region"]
    Render --> BackCell
    Render --> ActionRegion
    Render --> LayoutCell
    Render --> CloseCell
    BackCell --> BackCallback["back.onClick"]
    LayoutCell --> LayoutCallback["onLayoutAction"]
    CloseCell --> CloseCallback["onClose"]
```

Ownership boundaries are important:

- **The header owns:** ordering, conditional rendering, labels for built-in controls, icons, cell styling, truncation, and squeezed-state CSS.
- **The host owns:** navigation, routing, column state, split/full-screen transitions, close behavior, action contents, and the current prop values.
- **The shared library owns:** `HeaderButton`, design-system tokens, icon definitions, and work-area squeeze class constants.

## Usage Pattern

A host can compose the header from application state without embedding layout policy in the header itself:

```tsx
<AppColumnHeader
  title={pageTitle}
  back={columnBack}
  leading={<StatusIndicator status={status} />}
  actions={<HeaderActions />}
  layoutAction={isFullscreen ? 'restore-split' : 'fullscreen'}
  onLayoutAction={toggleColumnLayout}
  onClose={closeColumn}
/>
```

When a custom label is needed, pass it explicitly:

```tsx
<AppColumnHeader
  title="Device details"
  layoutAction="fullscreen"
  layoutActionLabel="Expand device details"
  onLayoutAction={expandDetails}
  closeLabel="Close device details"
  onClose={closeDetails}
/>
```

## Process Flow For Adding A Header

1. Determine the column title and pass it through `title`.
2. Pass a `ColumnBack` object when the column has a meaningful return action.
3. Put persistent identity content, such as an avatar or status, in `leading`.
4. Put secondary contextual controls in `actions`; ensure those controls are safe to hide when squeezed.
5. Set `layoutAction` only when the column supports switching between split and full-screen modes.
6. Provide `onLayoutAction` and update the action value from the host's resulting state.
7. Set `onClose` only when the column can be dismissed.
8. Override labels when the default wording does not describe the host's context.

## Failure Modes And Considerations

| Situation | Result | Recommendation |
| --- | --- | --- |
| `layoutAction` is set without `onLayoutAction` | The button renders, but activation has no host transition. | Supply the callback whenever the control is shown. |
| `onClose` is omitted | No close cell is rendered. | Use this for non-dismissible root columns. |
| `back` is present but its callback does not navigate | The back button still renders and appears actionable. | Ensure `back.onClick` performs the expected navigation or state change. |
| A long title is supplied | The title truncates to one line. | Use a meaningful title and provide a separate detail surface if the full value must remain visible. |
| Too many leading or action cells are supplied | Available title width decreases, especially in a split view. | Keep `leading` compact and make nonessential controls part of a menu. |
| A custom action assumes it is always visible | It may be removed by `SQUEEZED_HIDDEN`. | Treat `actions` as secondary and provide an alternate access path when required. |

## Testing Guidance

Tests for a host integration should verify:

- The title is rendered and truncation classes are present.
- Back, layout, and close controls are conditionally rendered.
- Default and custom accessible labels are applied to both `aria-label` and tooltip title attributes.
- `fullscreen` uses the expand icon and `restore-split` uses the collapse icon.
- Activating each built-in control calls only its corresponding callback.
- Host actions are rendered in normal width and receive the squeeze-hiding behavior.
- The `data-column-header` marker is available for structural queries.
- A squeezed ancestor preserves the expected navigation and layout cells while allowing the title to shrink.

## Related Module Boundaries

The Navigation App Column Header is closely related to, but distinct from, these module responsibilities in the supplied module tree:

- **Navigation App Header:** owns the broader application header and its cells.
- **Navigation App Layout:** owns the page and chat column arrangement.
- **Navigation App Layout Work Area:** owns work-area column sizing and squeeze state.
- **Navigation App Layout Context:** coordinates drawer and composer layout state.
- **Navigation Header Button:** supplies the reusable interactive cell primitive.
- **Layout Column Back Slot:** defines the back-navigation value consumed by this header.
- **Navigation Work Area Squeeze:** supplies the shared responsive class constants used by the header.

These boundaries keep the header reusable across page and chat columns while allowing each host to supply its own navigation and lifecycle behavior.

## Dependency Summary

| Dependency | Role |
| --- | --- |
| `cn` utility | Merges static, responsive, and caller-provided class names. |
| Generated navigation icons | Renders back, expand, collapse, and close glyphs. |
| `ColumnBack` | Describes the optional back action and accessible label. |
| `HeaderButton` | Provides the interactive square header-cell behavior. |
| Work-area squeeze constants | Coordinate sticky positioning, cell preservation, and action hiding. |

The module has no network, persistence, or data-fetching responsibilities. Its runtime behavior is determined by props, ancestor data attributes, and the shared design-system primitives.