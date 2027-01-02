# Ticket Status Config Row Ui

The Ticket Status Config Row Ui module provides a reusable React row for configuring ticket statuses. It presents the status name, optional color controls, a live status preview, reordering controls, and either system-status information or custom-status deletion controls.

The component is published by the OpenFrame OSS Library as part of the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications in the OpenFrame frontend ecosystem.

## Source And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in this application. The source file is [`ticket-status-config-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/ticket-status-config-row.tsx).

The module exports two public symbols:

- `TicketStatusConfigRow`: the client-side React component.
- `TicketStatusConfigRowProps`: the TypeScript contract for configuring the row.

## Purpose And Responsibilities

Ticket Status Config Row Ui centralizes the presentation and interaction rules for one status configuration entry. Its responsibilities are to:

- Render editable custom status names and read-only system status names.
- Render status colors through a preset selector and, for custom colors, a color input.
- Render a `TicketStatusTag` preview using the current status key, name, color, and display variant.
- Support desktop drag handles and touch-oriented move buttons for custom rows.
- Show an informational affordance for system rows.
- Allow custom rows to be deleted, including disabled-delete explanations.
- Preserve the row layout while read operations are loading.
- Adapt the arrangement of fields and controls across mobile, tablet, and desktop breakpoints.

The component does not own the list, persistence, status ordering, or server-side mutation lifecycle. Those concerns are supplied by the host through props and surrounding list or form logic.

## Architecture Overview

The row is a presentation and interaction boundary between a host configuration screen and shared OpenFrame UI primitives. The host supplies the status data and callbacks, while the row delegates specialized rendering to shared controls.

```mermaid
flowchart LR
    Host["Status Configuration Host"] --> Row["Ticket Status Config Row"]
    Row --> Name["Name Input"]
    Row --> Color["Color Preset Select"]
    Row --> Hex["Color Picker Input"]
    Row --> Preview["Ticket Status Tag"]
    Row --> Reorder["Reorder Controls"]
    Row --> Delete["Delete Button"]
    Row --> Loading["Loading Scope"]
```

### Library Boundaries

The component assembles the following primitives from the OpenFrame OSS Library:

- `useReorderControls` determines whether the row should expose a drag rail or button-based movement controls.
- `cn` combines conditional utility classes.
- `DraggerIcon`, `TrashIcon`, and `InfoCircleIcon` provide the row's visual affordances.
- `Button`, `Input`, and `Label` provide the basic form and action controls.
- `ColorPresetSelect` and `ColorPickerInput` provide color configuration.
- `LoadingWhen`, `InertWhileLoading`, `LOADING_NOOP`, and `useLoadingScope` coordinate loading behavior.
- `TicketStatusTag` renders the status preview and its loading representation.
- `TouchFriendlyTooltip` exposes contextual information for system status and disabled deletion.

## Component Contract

### `TicketStatusConfigRowProps`

| Property | Type | Role |
|---|---|---|
| `variant` | `'system' \| 'custom'` | Selects the system or custom row behavior. |
| `statusKey` | `string` | Canonical key for a system status, or the unique identifier for a custom status. It is forwarded to `TicketStatusTag`. |
| `name` | `string` | Status name shown in the name field and preview chip. |
| `onNameChange` | `(value: string) => void` | Receives custom name edits. It is not used to edit system rows. |
| `color` | `string` | Current custom status color. |
| `presetKey` | `string` | Identifies the selected color preset. Its absence marks a custom color for custom rows. |
| `onColorChange` | `(next: { color: string; preset?: string }) => void` | Receives color or preset changes. |
| `systemTooltip` | `string` | Tooltip and accessible label for the system-status information button. |
| `systemTagVariant` | `'outline' \| 'primary'` | Overrides the preview variant used by a system row. |
| `onDelete` | `() => void` | Deletes a custom status when deletion is enabled. |
| `deleteDisabled` | `boolean` | Disables custom deletion and suppresses the delete callback. |
| `deleteDisabledReason` | `string` | Tooltip content explaining why deletion is disabled. |
| `dragHandleProps` | `SortableDragHandleProps` | Props supplied by the sortable-list host for a custom drag handle. |
| `isDragging` | `boolean` | Applies the dragged-row background, opacity, and shadow treatment. |
| `moveButtons` | `ReactNode` | Touch replacement for the drag handle, rendered beside custom deletion controls. |
| `loading` | `boolean` | Adds row-level loading behavior in addition to any active loading scope. |

All callback props are optional. When a callback is absent, the associated control is not interactive or, for color configuration, is not rendered.

## System And Custom Rows

The `variant` prop determines the row's behavior and visual contract.

### System Rows

System rows represent predefined statuses:

- The name input is disabled and read-only.
- The color column is not rendered.
- A drag icon is shown as a non-interactive visual element when the drag rail is present.
- The status preview uses the supplied `systemTagVariant`, or the default behavior of `TicketStatusTag`.
- The preview displays its status icon.
- An information button is rendered with `systemTooltip` as its tooltip and accessible label.
- No custom delete action is rendered.

### Custom Rows

Custom rows represent statuses managed by the host:

- The name input is editable when `onNameChange` is supplied.
- The color column appears only when `onColorChange` exists and a color is known, or while the color is loading.
- A preset selector is rendered for the current color.
- A `ColorPickerInput` is rendered when the row has a color callback, a known color, and no preset key.
- The status preview uses the filled `primary` variant by default.
- Move buttons may be rendered for touch interaction.
- The delete button invokes `onDelete` unless deletion is disabled.

## Rendering And Layout

The outer row is a full-width bordered container with rounded corners and spacing controlled by OpenFrame design tokens. When `isDragging` is true, it receives an opaque background, reduced opacity, and an elevated shadow so that it remains visually distinct while moving over neighboring rows.

The inner content uses different layout strategies based on row type and breakpoint:

- System rows use a wrapping flex layout so the status name and preview remain aligned.
- Mobile custom rows use a two-column grid. The fields occupy the first column, while controls and the preview occupy the second column.
- Tablet custom rows use wrapping flex content, with the preview placed on a separate row and aligned to the card edge.
- Desktop custom rows place the preview in a dedicated column before the trailing controls.
- A reserved desktop slot maintains column alignment for content that a row does not use, such as the system-only or custom-only cells.

The component applies a shared vertical offset to the drag rail, preview, and trailing controls. This aligns those elements with the input control rather than with the visible field label above it.

```mermaid
flowchart TD
    Start["Render Row"] --> Kind{{"System or Custom?"}}
    Kind -->|"System"| SystemFields["Read-Only Name and Status Preview"]
    Kind -->|"Custom"| CustomFields["Editable Name and Optional Color Fields"]
    CustomFields --> CustomActions["Move Controls and Delete Action"]
    SystemFields --> SystemActions["Info Action"]
    SystemActions --> Layout["Apply Responsive Layout"]
    CustomActions --> Layout
    Layout --> Output["Bordered Status Configuration Row"]
```

## Status Preview

Every row creates a `TicketStatusTag` preview with these values:

- `status`: the supplied `statusKey`.
- `label`: the supplied `name`, or a single space when the name is empty so the layout remains stable.
- `color`: the custom color for custom rows and `undefined` for system rows.
- `variant`: the configured system variant, or `primary` for custom rows.
- `showIcon`: enabled only for system rows.
- `loading`: derived from the active loading scope or the row's `loading` prop.

The preview is constrained to the available width with `max-w-full`, allowing long labels to remain inside the row's column.

## Color Configuration Flow

A color column is shown only for custom rows when `onColorChange` is available and either a color is already known or the row is loading. The selector receives the current color, optional preset key, and a callback that forwards the next color selection to the host.

When `presetKey` is absent, the row treats the color as a custom color and renders a second `ColorPickerInput` below the preset selector. Changes from that input are normalized into the callback shape with `preset: undefined`.

```mermaid
sequenceDiagram
    participant Host as Configuration Host
    participant Row as Ticket Status Config Row
    participant Select as Color Preset Select
    participant Picker as Color Picker Input

    Host->>Row: Provide color, preset key, and change callback
    Row->>Select: Render current color and preset
    Select-->>Row: Return next color and optional preset
    Row-->>Host: Invoke onColorChange(next)
    alt Custom color without preset
        Row->>Picker: Render direct color input
        Picker-->>Row: Return next color
        Row-->>Host: Invoke onColorChange with undefined preset
    end
```

## Reordering Behavior

`useReorderControls` determines whether the row uses a drag rail or button-oriented movement controls.

When the result is not `buttons`, the row renders a leading reorder area. For custom rows, the area contains a button with `dragHandleProps`, an accessible `Drag to reorder` label, and a grab cursor. For system rows, it renders only a subdued dragger icon because system rows do not receive the custom drag-handle interaction.

When the result is `buttons`, the leading drag rail is omitted. Custom rows can instead receive `moveButtons` from the sortable host, and those buttons are placed beside the delete action. This supports touch layouts where the drag rail is hidden.

The row itself does not reorder data. It only renders the interaction surface and forwards sortable props supplied by the host.

## Deletion Behavior

Deletion is available only for custom rows. The delete button:

- Uses the `Delete status` accessible label.
- Calls `onDelete` when `deleteDisabled` is false.
- Does not attach a click callback when deletion is disabled.
- Uses `deleteDisabledReason` as tooltip content when the action is disabled and the row is not loading.
- Remains visibly present while loading, but is made inert through `InertWhileLoading`.
- Uses a fixed size class so its box remains stable between normal and loading states.

System rows replace deletion with an information button. Its tooltip content comes from `systemTooltip`, and its accessible label falls back to `System status` when no tooltip is supplied.

## Loading Behavior

The effective loading state is the logical combination of the ambient loading scope and the row's `loading` prop:

```text
loading = useLoadingScope() || Boolean(loadingProp)
```

Loading behavior is deliberately granular. The row keeps its layout, labels, and delete button while the name, color, and preview controls render their own loading forms. This avoids layout shifts and preserves the structure users need to understand which configuration is being read.

The color selector uses `LOADING_NOOP` when no real color callback is available during loading. The delete action remains present but inert, preventing mutations while status data is still being read.

## Accessibility Considerations

The component includes several accessibility-oriented details:

- The status name label is associated with its input through a generated `useId` value.
- The custom drag handle has the accessible label `Drag to reorder`.
- The delete control has the accessible label `Delete status`.
- The system information control uses the supplied tooltip as its accessible label when available.
- Decorative drag icons and layout spacer elements are hidden from assistive technology with `aria-hidden`.
- Disabled deletion can expose a reason through a touch-friendly tooltip.
- System status names are read-only rather than editable, matching their non-custom nature.

## Data And Event Flow

The component follows a controlled-component pattern. The host owns the current status values and updates them in response to callbacks.

```mermaid
flowchart LR
    State["Host Status State"] --> Props["Row Props"]
    Props --> Render["Ticket Status Config Row"]
    Render --> NameEvent["Name Change"]
    Render --> ColorEvent["Color Change"]
    Render --> DeleteEvent["Delete Request"]
    Render --> MoveEvent["Reorder Interaction"]
    NameEvent --> State
    ColorEvent --> State
    DeleteEvent --> State
    MoveEvent --> State
```

The row does not fetch status data, persist changes, validate server rules, or determine whether a status may be deleted. Those policies remain with the configuration host and its status-management hooks or services.

## Integration Guidance

A host integrating Ticket Status Config Row Ui should:

1. Supply a stable `statusKey` for each row.
2. Use `variant: 'system'` for immutable predefined statuses and `variant: 'custom'` for user-managed statuses.
3. Keep `name`, `color`, and `presetKey` controlled by host state.
4. Provide `onNameChange` and `onColorChange` for editable custom fields.
5. Provide sortable drag-handle props or touch move buttons according to the surrounding list implementation.
6. Gate deletion with `deleteDisabled` and provide `deleteDisabledReason` when a user-facing explanation is needed.
7. Use `loading` or an enclosing loading scope while status data is being read.
8. Keep callback updates authoritative so the preview reflects the latest accepted host state.

## Module Relationships

Ticket Status Config Row Ui is a leaf-level UI module in the OpenFrame frontend component library. It is closely related to the following concepts in the supplied module tree:

- Ticket status tags provide the row's visual status preview and status-resolution behavior.
- Sortable-list and drag-and-drop utilities provide reorder interaction contracts.
- Loading-scope primitives provide consistent read-state rendering.
- Color and form controls provide the editable configuration fields.
- Ticket status hooks and ticket utilities are potential host-side integration points for fetching, validating, and persisting status configuration, but those behaviors are not implemented by this row.

No additional module documentation links are included because the supplied input does not verify generated documentation files for those neighboring modules. This avoids creating links to paths that may not exist.

## Operational Summary

Ticket Status Config Row Ui is a controlled, responsive configuration row with two explicit modes:

- System rows are immutable, informational, and preview-oriented.
- Custom rows are editable, recolorable, reorderable, and optionally deletable.

Its main design guarantee is stable, responsive structure: field labels, previews, action controls, and loading states remain aligned while the host controls all status data and mutations.
