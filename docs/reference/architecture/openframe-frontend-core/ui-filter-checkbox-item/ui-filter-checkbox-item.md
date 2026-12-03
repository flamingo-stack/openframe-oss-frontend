# Ui Filter Checkbox Item

The Ui Filter Checkbox Item module provides a reusable, accessible row for selecting one value in a filter facet. It combines a Radix checkbox, a label, an optional result count, disabled-state behavior, and a loading representation that preserves the row's layout while the facet is being read.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository's web application. Its implementation is in [`filter-checkbox-item.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/filter-checkbox-item.tsx).

## Purpose And Scope

Ui Filter Checkbox Item is the item-level presentation and interaction primitive for a checkbox-based filter list. It does not own a collection of selected values, fetch facet data, or perform navigation. The parent filter surface supplies the current `checked` state and receives the next state through `onChange`.

The component supports two render modes:

- **Interactive mode:** renders a clickable row containing a checkbox, label, and optional localized count.
- **Loading mode:** renders a non-interactive skeleton row with the same core spacing and dimensions.

```mermaid
flowchart TD
    Parent["Filter Surface"] --> Item["FilterCheckboxItem"]
    Item --> Checkbox["Radix Checkbox"]
    Item --> Label["Label Content"]
    Item --> Count["Optional Count"]
    Item --> Loading["Loading Scope"]
    Loading --> Skeleton["Filter Checkbox Item Skeleton"]
```

## Architecture Overview

The module is a thin UI boundary around several shared primitives from the frontend-core library:

- `FilterCheckboxItem` owns row composition, click behavior, visual states, and mode selection.
- `FilterCheckboxItemProps` defines the public contract used by callers.
- Radix UI Checkbox supplies controlled checkbox behavior and the checkbox indicator state.
- `CONTROL_SIZE.selection` supplies the shared selection-control size.
- `cn` combines the fixed classes, state classes, and caller-provided `className`.
- `CheckboxCheckmarkIcon` supplies the checked-state glyph.
- `useLoadingScope` selects skeleton rendering when the containing page or facet is loading.
- `loadingItemProps` carries loading markers onto either the interactive row or its skeleton.
- `TextLineSkeleton` supplies placeholder bars for an unknown label and count.

```mermaid
flowchart LR
    Props["FilterCheckboxItemProps"] --> Component["FilterCheckboxItem"]
    Component --> Scope["useLoadingScope"]
    Scope -->|"Interactive"| Row["Filter Row"]
    Scope -->|"Loading"| Skeleton["Skeleton Row"]
    Row --> Radix["Radix Checkbox Root"]
    Radix --> Icon["Checkbox Checkmark Icon"]
    Skeleton --> TextSkeleton["Text Line Skeleton"]
    Component --> Classes["Shared Size And Class Utilities"]
```

## Public Components And Types

### Filter Checkbox Item Props

`FilterCheckboxItemProps` has the following fields:

| Field | Type | Required | Behavior |
| --- | --- | --- | --- |
| `label` | `ReactNode` | Yes | Visible text or richer content such as an icon, word, and tooltip. |
| `ariaLabel` | `string` | No | Accessible name used when `label` is not plain text. |
| `checked` | `boolean` | Yes | Controlled selection state. |
| `onChange` | `(checked: boolean) => void` | Yes | Called when the row or checkbox requests a state change. |
| `count` | `number` | No | Optional facet count, formatted with `toLocaleString()`. |
| `disabled` | `boolean` | No | Prevents selection changes and presents a waiting state. |
| `className` | `string` | No | Additional classes applied to the row. |

The component is controlled: callers must update `checked` after handling `onChange`. The item itself does not maintain selection state.

## Rendering And Layout

The item uses a shared row structure in both modes:

1. A selection box appears first.
2. The label occupies remaining width through a flexible text slot.
3. When `count` is defined, the count remains fixed-width at the trailing edge.
4. A bottom border separates adjacent items, except for the last item in the list.
5. Padding changes when a count is present: counted rows use horizontal and vertical padding, while rows without a count use uniform padding.

The label accepts any `ReactNode`, but the accessible name fallback only derives a name automatically when the label is a string. Rich labels should therefore provide `ariaLabel`.

```mermaid
flowchart LR
    Row["Filter Row"] --> Box["Selection Box"]
    Row --> Label["Flexible Label"]
    Row --> HasCount{{"Count Provided?"}}
    HasCount -->|"Yes"| Count["Localized Count"]
    HasCount -->|"No"| End["Row Complete"]
    Count --> End
```

## Interaction Model

The row and the checkbox both expose selection behavior, but they use different event paths:

- Clicking the row calls `onChange(!checked)` unless the item is disabled.
- Clicking the checkbox stops propagation so the row handler does not also run.
- Radix reports its checked state through `onCheckedChange`; the component normalizes that value to a boolean by accepting only `true` as checked.
- The controlled `checked` prop is passed back to Radix, so the visual state follows the parent state.
- Disabled items receive the native checkbox disabled state and the row ignores click changes.

```mermaid
sequenceDiagram
    participant User as User
    participant Row as FilterCheckboxItem
    participant Checkbox as Radix Checkbox
    participant Parent as Parent Filter
    User->>Row: Click row
    Row->>Parent: onChange(!checked)
    Parent-->>Row: Updated checked prop
    User->>Checkbox: Click checkbox
    Checkbox-->>Row: onCheckedChange(value)
    Row->>Parent: onChange(value === true)
    Parent-->>Row: Updated checked prop
```

The row uses a waiting cursor and reduced opacity while disabled. In the enabled state it uses a pointer cursor, a hover background, and a transition for color changes.

## Accessibility Behavior

The checkbox receives an accessible name as follows:

1. Use `ariaLabel` when supplied.
2. Otherwise, use `label` when `label` is a string.
3. Otherwise, do not synthesize a name from arbitrary rich content; callers should provide `ariaLabel`.

The checkbox also exposes a visible focus ring through `focus-visible` styling. The skeleton is marked `aria-hidden` because it is a visual loading placeholder rather than an interactive control.

## Loading Behavior

`useLoadingScope()` determines whether the component renders its loading representation. In loading mode, `FilterCheckboxItem` returns `FilterCheckboxItemSkeleton` instead of a live checkbox row.

The skeleton preserves the item geometry by reusing the row, box, label, and count classes:

- The checkbox is represented by an unchecked bordered box.
- A string label is retained when available, allowing a known label to remain readable during loading.
- When no label is available, a `TextLineSkeleton` represents the label.
- When `count` is present, a short inline text skeleton represents the count.
- Loading markers from `loadingItemProps` are attached to the skeleton row, matching the interactive-row behavior.

```mermaid
stateDiagram-v2
    [*] --> ScopeCheck
    ScopeCheck --> Interactive: Loading scope is inactive
    ScopeCheck --> Skeleton: Loading scope is active
    Interactive --> Selected: checked is true
    Interactive --> Unselected: checked is false
    Selected --> Interactive: Parent updates state
    Unselected --> Interactive: Parent updates state
    Skeleton --> [*]
```

## Styling And Visual States

The implementation centralizes its layout classes in four constants and one padding helper:

- `ITEM_ROW_CLASS` defines flex alignment, spacing, border, card background, and last-row border behavior.
- `ITEM_BOX_CLASS` applies the shared selection size, shrink behavior, rounding, and border width.
- `ITEM_LABEL_CLASS` makes the label flexible and applies primary text styling.
- `ITEM_COUNT_CLASS` keeps the count from shrinking and applies secondary text styling.
- `itemPaddingClass` chooses padding based on whether a count is rendered.

The checkbox has two principal visual states:

| State | Box styling | Indicator |
| --- | --- | --- |
| Checked | Accent border and accent background | Accent-contrast checkmark icon |
| Unchecked | Secondary-text border and card background | No indicator |

The focus state adds an accent-colored two-pixel ring. The row-level `className` is merged after the component's default classes, allowing consumers to extend or override styling according to the application's class-merging rules.

## Data And Control Flow

Ui Filter Checkbox Item does not transform filter data. Its data flow is intentionally small:

1. A parent computes the facet label, selection state, optional count, and disabled state.
2. The item renders those values.
3. A user activates the row or checkbox.
4. The item emits the requested boolean through `onChange`.
5. The parent applies the selection to its filter state, query parameters, or navigation flow.
6. The updated `checked` value causes the item to render the new visual state.

```mermaid
flowchart TD
    State["Parent Filter State"] --> Inputs["Label, Checked, Count, Disabled"]
    Inputs --> Item["FilterCheckboxItem"]
    Item --> Event["Selection Event"]
    Event --> Handler["Parent onChange Handler"]
    Handler --> State
    State --> Results["Filtered Results"]
```

## Integration Guidance

Use Ui Filter Checkbox Item when a filter surface needs a single selectable facet row and already owns the surrounding list and filter state.

Recommended integration practices:

- Keep `checked` controlled by the parent.
- Make `onChange` update the same filter state that produced `checked`.
- Pass `ariaLabel` for labels that contain icons, tooltips, or other non-string content.
- Pass `count` only when the count is meaningful; its presence also changes row padding and enables the count skeleton.
- Set `disabled` while a selection-triggered navigation or filter operation must not be interrupted.
- Place multiple items in a parent list; the component provides row-level borders but does not render list semantics or manage sibling items.

## Boundaries And Non-Responsibilities

The module does not:

- fetch or calculate facet counts;
- serialize filters into URLs;
- coordinate multiple checkbox selections;
- perform routing or navigation;
- provide an indeterminate state;
- expose a separate loading prop;
- render a parent heading, filter menu, or empty state.

Those responsibilities belong to the consuming filter surface and its surrounding application or library modules.

## Dependency And Delivery Context

The current repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The component therefore runs as library code inside the web application rather than as a locally implemented component in this repository.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core"]
    Package --> Module["Ui Filter Checkbox Item"]
    Module --> Runtime["Web Application Runtime"]
```

The implementation source is maintained in the OpenFrame OSS Library at [`filter-checkbox-item.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/filter-checkbox-item.tsx).