# Ui Ticket Status Config Row

The Ui Ticket Status Config Row module provides the reusable row used to display and edit one ticket-status configuration. It is implemented by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application. The row supports both immutable system statuses and editable custom statuses, including color selection, deletion, drag-and-drop ordering, touch-friendly movement controls, status previews, and loading states.

The implementation is defined in [`ticket-status-config-row.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-status-config-row.tsx) in the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose And Scope

Ui Ticket Status Config Row is a presentation and interaction boundary for a single configured ticket status. It does not own the list, persistence, or ordering model. Instead, its parent supplies the current status data and receives changes through callbacks.

The row is responsible for:

- Rendering a status name field and a `TicketStatusTag` preview.
- Distinguishing system statuses from custom statuses.
- Rendering color controls for recolorable custom statuses.
- Exposing a delete action for custom statuses.
- Rendering a system-status information action and optional tooltip.
- Connecting custom rows to sortable-list drag handles and touch move controls.
- Preserving row structure while read-only data is loading.
- Aligning fields and preview chips across responsive breakpoints.

The row is not responsible for saving configuration, validating a complete status list, deciding whether a status may be deleted, or performing the reorder operation itself.

## Architectural Context

The module belongs to the user-interface layer of OpenFrame Frontend Core. The application that consumes the library supplies status configuration data and callbacks, while the row composes lower-level controls from the same library.

```mermaid
flowchart LR
    Host["Status Configuration Host"] --> Row["TicketStatusConfigRow"]
    Row --> Tag["TicketStatusTag Preview"]
    Row --> Color["ColorPresetSelect and ColorPickerInput"]
    Row --> Fields["Input and Label"]
    Row --> Actions["Delete, Info, and Move Controls"]
    Row --> Loading["Loading Scope and Skeleton States"]
    Row --> Drag["Sortable Drag Handle Contract"]
    Row --> Host
```

The host owns the state boundary. The row translates user interactions into callback events and renders the supplied state immediately. When it is nested in a loading scope, the row combines that scope with its explicit `loading` prop.

## Component Contract

### TicketStatusConfigRow

`TicketStatusConfigRow` is a client-side React component. It generates a stable identifier for the name field with `useId`, reads the shared loading scope, and uses the shared drag-and-drop capability gate before rendering the row.

The component accepts the following props:

| Prop | Type | Description |
| --- | --- | --- |
| `variant` | `'system' \| 'custom'` | Selects immutable system-status behavior or editable custom-status behavior. |
| `statusKey` | `string` | Canonical key for a system status, or the unique identifier for a custom status. It is forwarded to `TicketStatusTag`. |
| `name` | `string` | Current visible status name and preview label. |
| `onNameChange` | `(value: string) => void` | Optional callback for name edits. It is not used to edit system rows because those rows are disabled and read-only. |
| `color` | `string` | Current custom color value. |
| `presetKey` | `string` | Optional color-preset identifier. Its absence on an editable custom row identifies a custom hex color. |
| `onColorChange` | `(next: { color: string; preset?: string }) => void` | Optional callback for color or preset changes. Its presence enables the color column for custom rows. |
| `systemTooltip` | `string` | Tooltip and accessible label for the system-status information button. |
| `systemTagVariant` | `'outline' \| 'primary'` | Optional visual variant for a system preview chip. |
| `onDelete` | `() => void` | Callback invoked when an enabled custom-row delete button is clicked. |
| `deleteDisabled` | `boolean` | Disables deletion for a custom row. |
| `deleteDisabledReason` | `string` | Explanation shown in the tooltip when deletion is disabled and the row is not loading. |
| `dragHandleProps` | `SortableDragHandleProps` | Drag-handle properties supplied by the sortable-list parent. |
| `isDragging` | `boolean` | Applies the elevated, opaque dragged-row appearance. |
| `moveButtons` | `ReactNode` | Touch replacement controls supplied by the sortable-list parent. |
| `loading` | `boolean` | Explicitly marks the row as loading while preserving its layout and static controls. |

### TicketStatusConfigRowProps

`TicketStatusConfigRowProps` is the public TypeScript contract for the row. It makes the distinction between system and custom behavior explicit through `variant`, while leaving persistence and policy decisions to the caller.

The color callback returns an object rather than a bare string so callers can preserve whether the selected color came from a named preset. A custom hex input deliberately sends `preset: undefined` to clear any previous preset association.

## System And Custom Rows

The component uses `variant === 'system'` as the central behavior switch.

| Capability | System Row | Custom Row |
| --- | --- | --- |
| Name editing | Disabled and read-only | Enabled when `onNameChange` is supplied |
| Preview icon | Shown | Hidden |
| Preview default | Uses the configured system tag variant | Uses the `primary` tag variant unless overridden by the system-only option |
| Color picker | Not rendered | Rendered when color editing is available and the row has a color or is loading |
| Custom hex field | Not rendered | Rendered when the row has an editable, non-preset color |
| Delete action | Replaced by an information action | Rendered as a delete button |
| Drag handle | Visual, non-editable dragger | Interactive sortable drag handle when enabled |
| Touch movement controls | Not rendered by this component | Rendered from `moveButtons` |

System rows remain visible in the same structural layout as custom rows, but their controls communicate that the status is managed by the platform. Custom rows expose the editing and removal affordances needed for user-defined workflow states.

## Rendering And Layout

The outer row is a full-width bordered flex container. Its background is transparent during normal rendering. While dragging, it receives an opaque background, reduced opacity, and shadow so it remains visually separated from neighboring rows.

The inner content uses responsive layout rules:

- System rows use a wrapping flex layout so the name and status chip remain associated across widths.
- Custom rows use a two-column grid on small screens, with fields in the first column and controls or the preview in the second.
- At medium widths, custom rows switch to a wrapping flex layout and place the preview on its own full-width row.
- At large widths, the name, color, reserved activity slot, preview chip, and controls occupy aligned column slots.
- Invisible spacer cells preserve column alignment when a row does not use a particular field.
- The drag rail, preview, and action controls use a shared top offset so they align with labeled fields rather than with the top of the label block.

```mermaid
flowchart TD
    Outer["Bordered Row"] --> Rail["Optional Drag Rail"]
    Outer --> Content["Responsive Content Area"]
    Content --> Name["Status Name Field"]
    Content --> ColorColumn["Optional Color Column"]
    Content --> Reserved["Reserved Desktop Slot"]
    Content --> Preview["Status Preview Chip"]
    Content --> Controls["System Info or Custom Actions"]
```

The fixed delete-button size class keeps the custom action box stable while the button and its loading treatment are rendered together. This prevents layout movement when the data transitions into or out of a loading state.

## Status Preview Flow

The preview is always built through `TicketStatusTag`. For system rows, the preview does not receive the custom color value and displays the system icon. For custom rows, the current color is passed through and the preview defaults to a filled primary tag.

```mermaid
flowchart TD
    Input["Status Key and Name"] --> Kind{{"System or Custom?"}}
    Kind -->|"System"| SystemPreview["System Tag Variant and Icon"]
    Kind -->|"Custom"| CustomPreview["Primary Tag and Custom Color"]
    SystemPreview --> Tag["TicketStatusTag"]
    CustomPreview --> Tag
    Tag --> User["Visible Status Preview"]
```

An empty name is converted to a single-space label for the preview. This keeps the chip's shape present while the name is empty or being read, rather than collapsing the preview area.

## Editing And Action Flow

The row is callback-driven. Input and color controls report changes upward, while deletion is guarded locally by the `deleteDisabled` flag. When deletion is disabled, the button has no click handler and its tooltip can explain the restriction.

```mermaid
sequenceDiagram
    participant User
    participant Row as TicketStatusConfigRow
    participant Host as Status Configuration Host
    User->>Row: Edit name or color
    Row->>Host: Invoke change callback
    Host-->>Row: Render updated props
    User->>Row: Request delete
    alt Delete enabled
        Row->>Host: Invoke onDelete
        Host-->>Row: Render updated list state
    else Delete disabled
        Row-->>User: Show disabled reason when available
    end
```

A system row's information action is intentionally informational. It uses `TouchFriendlyTooltip` and a button label derived from `systemTooltip`, falling back to `System status` when no tooltip text is supplied.

## Ordering And Drag Interaction

The row does not implement sorting. It accepts the sortable-list contract supplied by its parent:

1. `dragHandleProps` are spread onto the custom-row drag button.
2. `moveButtons` are rendered beside custom-row actions as a touch-oriented alternative.
3. `useDragAndDropEnabled` controls whether the drag rail appears at all.
4. System rows render a muted dragger icon rather than an interactive drag button.
5. `isDragging` changes only the row presentation; the parent remains responsible for the actual reorder state.

This allows standalone system rows to answer whether a drag rail should be visible while still using the same media capability gate as the surrounding sortable list.

## Loading Behavior

Loading is resolved from two sources:

```text
loading = useLoadingScope() || Boolean(loadingProp)
```

When loading is active:

- The name input is replaced by the loading form supplied by `LoadingWhen`.
- The color select is replaced by its loading form.
- The custom color input keeps its position and draws its own loading state.
- The status chip renders its loading representation through `TicketStatusTag`.
- The delete button remains present so the row does not change height, but `InertWhileLoading` prevents interaction.
- A disabled-delete tooltip reason is suppressed while loading.

This design separates read-state placeholders from structural controls. The user sees a stable row while status data is being read, and the host does not need a separate loading-row component.

## Color Editing Rules

The color column is shown only for custom rows when `onColorChange` is available and either a color is known or the row is loading. Within that column:

- `ColorPresetSelect` receives the current color and optional preset key.
- If the row has a color but no `presetKey`, `ColorPickerInput` is rendered below the preset selector.
- Selecting a preset sends the selected color and preset key through `onColorChange`.
- Editing a custom hex value sends the new color with `preset: undefined`.
- During a color read, the select and hex input preserve their allocated space while showing loading forms.

The component therefore treats preset selection and arbitrary hex editing as two views of the same callback contract.

## Accessibility Considerations

The implementation includes several accessibility-oriented details:

- The generated name-field identifier connects the `Status Name` label to its input.
- The drag button has the accessible label `Drag to reorder`.
- The delete button has the accessible label `Delete status`.
- The system information button uses the provided tooltip as its accessible label when available.
- Decorative drag icons and hidden spacer cells are marked as not meaningful to assistive technology.
- Touch-friendly tooltips are used for compact controls and disabled-delete explanations.
- System name inputs are both disabled and read-only, clearly communicating that they are not editable.

## Integration Responsibilities

A parent integration should:

- Provide a stable `statusKey` for every row.
- Keep `name`, `color`, and `presetKey` synchronized with the authoritative configuration state.
- Supply `onNameChange`, `onColorChange`, and `onDelete` only when the corresponding operation is allowed.
- Pass sortable-list drag properties and touch movement controls for custom rows when ordering is supported.
- Set `deleteDisabledReason` when a disabled custom status needs an explanation.
- Use either the explicit `loading` prop or a surrounding loading scope consistently with the page's data-fetching lifecycle.

The row itself should not be used as the persistence boundary. Callback handlers should validate and save changes in the host or in the configuration-management layer.

## Dependency Map

The implementation composes the following library capabilities:

| Dependency | Role In This Module |
| --- | --- |
| `useDragAndDropEnabled` | Determines whether a drag rail should be displayed. |
| `cn` | Combines conditional row and layout classes. |
| `SortableDragHandleProps` | Types the sortable-list drag handle contract. |
| `DraggerIcon` | Displays the drag affordance. |
| `TrashIcon` | Displays the custom-status delete affordance. |
| `InfoCircleIcon` | Displays the system-status information affordance. |
| `Button` | Provides drag, information, and delete button surfaces. |
| `ColorPresetSelect` | Selects a named color preset for custom statuses. |
| `ColorPickerInput` | Edits a custom hexadecimal color. |
| `Input` and `Label` | Render the status name field and its label. |
| `InertWhileLoading`, `LoadingWhen`, and `useLoadingScope` | Coordinate stable loading behavior and interaction suppression. |
| `TagProps` | Restricts supported system tag variants to `outline` and `primary`. |
| `TicketStatusTag` | Renders the status preview and its loading form. |
| `TouchFriendlyTooltip` | Makes compact actions and disabled reasons discoverable on touch devices. |

These dependencies are supplied by `@flamingo-stack/openframe-frontend-core`, which this application consumes at the pinned package URL recorded for the repository's frontend-core dependency.

## Maintenance Notes

When changing this module, preserve the following invariants:

- Keep system rows non-editable and informational rather than destructive.
- Preserve the stable row structure during loading so lists do not jump.
- Keep custom color edits distinguishable from preset selection by clearing `preset` for hex edits.
- Do not move sorting state into the row; sortable-list ownership belongs to the parent.
- Maintain the responsive column slots so system and custom rows remain aligned in the same configuration list.
- Keep accessible labels synchronized with any changes to compact controls.
- Update the library source documentation link if the implementation source location or commit reference changes.
