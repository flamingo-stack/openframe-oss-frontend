# Ui Ticket Status Tag

The Ui Ticket Status Tag module provides the shared ticket-status presentation and inline status-transition control used by OpenFrame frontend applications. It normalizes status values from backend, chat, dialog, and HubSpot layers, maps them to consistent labels and visual variants, and renders either a static tag, a loading skeleton, or an option menu.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The documented source is [ticket-status-tag.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-status-tag.tsx).

## Purpose and Scope

Ui Ticket Status Tag separates status semantics from status presentation. Callers can provide a status in a layer-specific format without duplicating alias handling, color selection, icon selection, loading behavior, or dropdown behavior.

The module has four primary responsibilities:

- Resolve known status strings to the canonical `TicketStatus` union.
- Convert canonical statuses into a display label, tag variant, and optional icon.
- Support lifecycle records whose status kind and custom color are separate fields.
- Render an accessible, optionally interactive status control for ticket lists, detail views, boards, and approval-sensitive workflows.

It does not fetch ticket data or persist a status change. The parent feature supplies the option list, receives the selected option identifier, and performs the mutation.

## Module Architecture

The module is a presentation boundary between heterogeneous ticket data and shared UI primitives. Normalization happens before rendering, while mutation ownership remains with the caller.

```mermaid
flowchart LR
    Backend["Backend Status"] --> Normalize["Status Normalization"]
    Chat["Chat Status"] --> Normalize
    Dialog["Dialog Alias"] --> Normalize
    HubSpot["HubSpot Status"] --> Normalize
    Lifecycle["Lifecycle Fields"] --> LifecycleMap["Lifecycle Mapping"]
    Normalize --> Config["Display Configuration"]
    LifecycleMap --> Config
    Config --> Tag["Static Status Tag"]
    Config --> Dropdown["Inline Status Dropdown"]
    Config --> Skeleton["Loading Skeleton"]
    Dropdown --> Parent["Parent Mutation Handler"]
    Parent --> Backend
```

### Runtime Dependencies

The implementation is assembled from primitives in the same frontend-core artifact:

| Dependency | Responsibility |
| --- | --- |
| `Tag` and `tagVariants` | Render the status surface and reuse the shared visual variants. |
| `ActionsMenuDropdown` | Provide the inline option menu and menu item behavior. |
| `Button` | Supply the interactive trigger, focus behavior, and disabled state. |
| `ColorSwatch` | Show each selectable status option's configured color. |
| `useLoadingScope` | Inherit a page or region loading state. |
| `Tooltip`, `TooltipContent`, and `TooltipProvider` | Explain why a locked tag cannot be changed. |
| ODS color utilities | Derive hover and active colors and select readable foreground text for custom colors. |
| Generated icons | Provide the resolved checkmark and dropdown-chevron affordances. |
| `cn` | Merge utility classes and caller-provided classes. |

The repository consumes this library through the pinned package reference `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Status Model

### Canonical Statuses

`TicketStatus` is the module's single canonical status vocabulary:

| Canonical value | Default label | Default variant | Default icon |
| --- | --- | --- | --- |
| `ACTIVE` | Active | `success` | None |
| `AI_ASSISTANCE` | AI Handling | `outline` | None |
| `TECH_REQUIRED` | Tech Required | `warning` | None |
| `ON_HOLD` | On Hold | `error` | None |
| `RESOLVED` | Resolved | `outline` | Green checkmark |
| `ARCHIVED` | Archived | `grey` | None |

The variant is the fallback presentation. A caller can override it with `TicketStatusTagProps.variant`, and a caller-provided color can replace the variant fill while retaining the status icon.

### Accepted Aliases

`resolveTicketStatus` accepts known values from multiple producers:

| Input family | Accepted values | Canonical result |
| --- | --- | --- |
| Backend enum | `ACTIVE`, `AI_ASSISTANCE`, `TECH_REQUIRED`, `ON_HOLD`, `RESOLVED`, `ARCHIVED` | Same value |
| Chat lowercase values | `active`, `ai_assistance`, `tech_required`, `on_hold`, `resolved`, `archived` | Matching uppercase value |
| Dialog alias | `ACTION_REQUIRED` and `action_required` | `TECH_REQUIRED` |
| HubSpot values | `OPEN` and `open` | `ACTIVE` |
| HubSpot values | `CLOSED` and `closed` | `RESOLVED` |

Unknown values are not rejected by the renderer. They remain available to the UI as a human-readable fallback label, with underscores replaced by spaces and the `outline` variant selected.

## Core API

### `resolveTicketStatus`

`resolveTicketStatus(status: string): TicketStatus | null` resolves a known alias to its canonical value. It returns `null` for an unknown string. This is the appropriate function when a caller needs to branch on status semantics rather than render a tag.

### `getTicketStatusConfig`

`getTicketStatusConfig(status: string): TicketStatusConfig` returns the display configuration for a status. The returned configuration contains:

- `label`, the default user-facing label.
- `variant`, a valid `Tag` variant.
- `icon`, when the status has a status-specific icon.

For an unknown status, the function returns a transformed label and the `outline` variant.

### `getTicketStatusTag`

`getTicketStatusTag(status: string)` is a small compatibility utility that returns the label, variant, and optional icon needed by callers that already render their own `Tag` component. It is the drop-in replacement for the similarly named utility in the older frontend implementation.

### `TicketStatusTag`

`TicketStatusTag` is the main React component. Its behavior is determined by status presentation inputs and interaction inputs:

| Prop | Type | Behavior |
| --- | --- | --- |
| `status` | `string` | Required status value in any recognized format. |
| `loading` | `boolean` | Displays the tag skeleton and suppresses the menu. |
| `label` | `string` | Replaces the default status label. |
| `color` | `string` | Supplies a custom hex color and derives readable text, hover, and active colors. |
| `variant` | `Tag` variant | Replaces the status's default variant. |
| `className` | `string` | Adds classes to the rendered tag or trigger. |
| `showIcon` | `boolean` | Controls display of the status-specific icon; defaults to `true`. |
| `options` | `TicketStatusTagOption[]` | Defines selectable status choices. |
| `onSelect` | `(id: string) => void` | Receives the selected option identifier. |
| `isPending` | `boolean` | Disables the trigger and menu items while a change is in flight. |
| `disabled` | `boolean` | Keeps the tag static even when options are supplied. |
| `disabledReason` | `string` | Adds a tooltip explaining the locked state. |

A dropdown is rendered only when `options` is non-empty and `onSelect` is provided, and the tag is neither loading nor disabled. This guard prevents a visually interactive control from appearing without a usable transition handler.

### `TicketStatusTagOption`

Each option has the following shape:

| Field | Type | Purpose |
| --- | --- | --- |
| `id` | `string` | Stable value passed to `onSelect`. |
| `name` | `string` | Display text in the menu. |
| `color` | `string` | Color rendered by the option's `ColorSwatch`. |

The option identifier is intentionally independent from the displayed name. This allows a parent to submit a backend identifier while showing a localized or administrator-defined label.

## Lifecycle Status Support

Some ticket records expose a legacy status, a backend status kind, a custom display name, and a custom color as separate fields. The lifecycle helpers adapt that shape to the tag component.

```mermaid
flowchart TD
    Input["Ticket Status Input"] --> Kind["Inspect Status Kind"]
    Kind --> Canonical["System Kind"]
    Kind --> Custom["Tech Required or Custom"]
    Canonical --> CanonicalStyle["Canonical Label and Variant"]
    Custom --> CustomStyle["Status Name and Backend Color"]
    Legacy["Legacy Status"] --> Fallback["Fallback Status"]
    CanonicalStyle --> Output["Ticket Status Tag Props"]
    CustomStyle --> Output
    Fallback --> Output
```

### `TicketStatusInput`

`TicketStatusInput` contains:

- `status`, an optional legacy enum value.
- `statusKind`, such as `AI_ASSISTANCE`, `TECH_REQUIRED`, `RESOLVED`, `ARCHIVED`, or `CUSTOM`.
- `statusName`, an optional custom display name.
- `statusColor`, an optional custom hex color.

### Lifecycle Mapping Rules

`kindToCanonicalStatus` maps system kinds to canonical statuses. `CUSTOM` and unknown kinds do not map to a canonical status.

`usesCanonicalStatusStyle` identifies kinds that should use system styling. `AI_ASSISTANCE`, `RESOLVED`, and `ARCHIVED` use their canonical presentation. `TECH_REQUIRED` and custom statuses use the backend-provided color instead. This preserves administrator-defined colors for statuses that represent a configurable workflow state.

`resolveStatusTagProps` produces a compact `{ status, label, color }` object for passing into `TicketStatusTag`:

- A canonical system kind becomes the `status`, with no custom color.
- A custom or `TECH_REQUIRED` kind uses the legacy status where available and passes through `statusColor`.
- `statusName` becomes the explicit label when present.
- Missing values degrade to an empty status string or an omitted optional property rather than throwing.

## Rendering States

The component has four meaningful rendering modes.

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Static: "Loading complete"
    [*] --> Static
    Static --> Interactive: "Options and onSelect available"
    Interactive --> Pending: "isPending is true"
    Pending --> Interactive: "Change settles"
    Static --> Locked: "disabled is true"
    Locked --> Static: "disabled is false"
    Locked --> TooltipLocked: "disabledReason is provided"
    TooltipLocked --> Locked: "Tooltip dismissed"
```

### Loading

Loading is true when either the local `loading` prop or the surrounding `useLoadingScope` reports loading. The tag renders its skeleton and never opens a status menu. This avoids exposing a stale or incomplete status during page-level loading.

### Static

A static tag is rendered when there are no valid interaction inputs. It is also the normal mode for read-only ticket surfaces.

### Interactive

When options and `onSelect` are present, the tag becomes the visual surface of a glyph-style button. The trigger adds click handling, focus behavior, menu semantics, and a separated chevron section without adding a second button surface.

Each menu entry displays its name and color swatch. Selecting an entry calls `onSelect` with the option's `id`; mutation, error handling, and refresh remain outside this module.

### Locked

`disabled` prevents the dropdown even when options are present. When `disabledReason` is supplied, the tag is wrapped in a tooltip trigger with a not-allowed cursor. This supports workflows such as pending approval transitions where the user should understand why the status cannot be changed.

## Color and Accessibility Behavior

A custom color is applied through CSS variables rather than a fixed inline background. The module derives separate hover and active colors so interaction states remain visible. It also calculates a readable text color from the custom background.

For canonical colors, the shared `Tag` variant system controls the visual treatment. For custom colors, the module combines the custom background variables with the chosen or canonical variant classes. The resolved status icon is preserved independently of the custom color.

The interactive trigger exposes the accessible name `Change status`. Pending state disables the trigger, and disabled state prevents the menu from being presented. The resolved status checkmark is supplementary visual information and can be hidden with `showIcon={false}`.

## Data and Interaction Flow

```mermaid
sequenceDiagram
    participant Surface as "Ticket Surface"
    participant Tag as "Ticket Status Tag"
    participant Menu as "Actions Menu"
    participant Handler as "Parent Mutation Handler"
    participant Service as "Ticket Service"
    Surface->>Tag: Provide status and optional lifecycle fields
    Tag->>Tag: Resolve alias and display configuration
    Tag-->>Surface: Render label, variant, color, and icon
    Surface->>Tag: Provide options and onSelect
    Tag->>Menu: Open status choices
    Menu-->>Tag: Return selected option identifier
    Tag->>Handler: Call onSelect(id)
    Handler->>Service: Persist status change
    Service-->>Handler: Return mutation result
    Handler-->>Surface: Update ticket data and pending state
```

The module has no direct network edge. The parent is responsible for setting `isPending` during the service call and for supplying refreshed status data after the mutation completes.

## Usage Pattern

The following example demonstrates the intended ownership boundary. The status tag owns presentation and selection signaling; the parent owns persistence.

```tsx
<TicketStatusTag
  status={ticket.status}
  label={ticket.pipeline_stage_label}
  options={statusOptions}
  isPending={isUpdating}
  onSelect={statusId => updateTicketStatus(ticket.id, statusId)}
/>
```

For lifecycle data, resolve the fields before rendering so the shared canonical styles are applied consistently.

```tsx
const tagProps = resolveStatusTagProps({
  status: ticket.status,
  statusKind: ticket.status_kind,
  statusName: ticket.status_name,
  statusColor: ticket.status_color,
});

<TicketStatusTag {...tagProps} />
```

The examples show component boundaries, not a prescribed import path. Applications should import the public exports from the version of `@flamingo-stack/openframe-frontend-core` configured in their build.

## Integration Guidance

### Read-Only Surfaces

Pass only `status`, plus `label`, `color`, or `variant` when the source requires an override. Do not provide an empty `options` array merely to indicate read-only behavior; omission communicates intent more clearly.

### Status Change Controls

Provide stable option identifiers and a real `onSelect` handler. Set `isPending` before starting the mutation and clear it after success or failure. The parent should refresh or reconcile the ticket record so the tag reflects the server result.

### Custom Workflow States

Use lifecycle helpers when backend records separate status kind, name, and color. Do not manually recreate the special handling for system kinds, because that can make `AI_ASSISTANCE`, `RESOLVED`, or `ARCHIVED` inconsistent across surfaces.

### Approval or Transition Locks

Use `disabled` when a transition is blocked by an external condition, and provide `disabledReason` when the user needs an explanation. Do not use `isPending` as a permanent business-rule lock; `isPending` communicates an in-flight change and disables menu actions temporarily.

## Failure and Fallback Behavior

| Condition | Result |
| --- | --- |
| Unknown status string | Humanized label with the `outline` variant. |
| Missing lifecycle fields | Legacy status is used when available; otherwise an empty status is rendered through normal fallback behavior. |
| Loading scope active | Skeleton tag with no menu. |
| Empty options | Static tag. |
| Options without `onSelect` | Static tag, preventing a dead control. |
| Disabled with no reason | Static non-interactive tag without a tooltip. |
| Pending interaction | Trigger and option items are disabled until the parent clears the pending state. |
| Custom color with poor contrast | Foreground color is derived by the ODS color utility rather than trusting the caller's text color. |

## Maintenance Considerations

- Treat `TicketStatus` and `STATUS_ALIASES` as compatibility-sensitive contracts. Adding an alias can affect every frontend surface that consumes this library.
- Keep labels and variants in `STATUS_CONFIG` synchronized with the shared design system.
- Preserve the separation between display and mutation. Network calls do not belong in `TicketStatusTag`.
- When adding a new lifecycle kind, decide explicitly whether it uses canonical styling or backend-provided color.
- Test unknown values, lowercase aliases, HubSpot values, loading scope behavior, disabled tooltips, custom-color contrast, and pending menu behavior.
- Keep the source implementation and consuming package version aligned. The source file is maintained in the OpenFrame OSS Library, while this frontend repository runs the published frontend-core artifact.

## Source and Ownership

The implementation belongs to the OpenFrame OSS Library rather than this application's local source tree. Use the verified source file for implementation-level changes: [openframe-frontend-core ticket-status-tag.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/ticket-status-tag.tsx).
