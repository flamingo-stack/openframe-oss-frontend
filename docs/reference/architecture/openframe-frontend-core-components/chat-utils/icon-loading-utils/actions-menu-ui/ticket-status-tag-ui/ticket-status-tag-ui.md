# Ticket Status Tag Ui

The Ticket Status Tag Ui module provides the shared ticket-status presentation and inline status-change control used by OpenFrame surfaces. It normalizes status values from backend, chat, dialog, and HubSpot-style integrations, maps them to consistent labels and visual variants, and renders either a static tag, a loading skeleton, a disabled control, or an interactive status dropdown.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository. The source file is [ticket-status-tag.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/ticket-status-tag.tsx).

## Module Purpose

Ticket Status Tag Ui establishes one presentation contract for ticket status across application layers. It solves four related problems:

- **Normalization:** Converts accepted aliases such as `active`, `ACTION_REQUIRED`, `OPEN`, and `closed` into canonical ticket statuses.
- **Presentation:** Associates each canonical status with a label, tag variant, and optional icon.
- **Lifecycle support:** Converts backend lifecycle fields, including custom status names and colors, into tag properties.
- **Interaction:** Optionally turns the tag into an inline status selector while preserving the status tag as the visual control.

The module is presentation-oriented. It does not persist a status, call an API, or select the next status itself. A parent supplies the available options and receives the selected option identifier through `onSelect`.

## Architecture Overview

```mermaid
flowchart TD
    InputSources["Backend, Chat, Dialog, Or Integration"] --> Normalizer["Status Normalization"]
    LifecycleFields["Status Kind, Name, And Color"] --> LifecycleResolver["Lifecycle Resolver"]
    Normalizer --> StatusConfig["Canonical Status Configuration"]
    LifecycleResolver --> StatusConfig
    StatusConfig --> TagRenderer["Ticket Status Tag Renderer"]
    TagRenderer --> StaticTag["Static Tag Or Loading Skeleton"]
    TagRenderer --> DisabledTag["Disabled Tag With Optional Tooltip"]
    TagRenderer --> DropdownTag["Inline Status Dropdown"]
    DropdownTag --> ParentCallback["Parent OnSelect Callback"]
```

The module sits at the boundary between ticket data and shared UI primitives. Its normalization and lifecycle helpers keep data-shape decisions out of individual ticket views, while the component delegates low-level styling and menu behavior to existing design-system components.

## Component Relationships

```mermaid
flowchart LR
    TicketStatusTag["Ticket Status Tag"] --> Tag["Tag"]
    TicketStatusTag --> LoadingScope["Loading Scope"]
    TicketStatusTag --> ActionsMenu["Actions Menu Dropdown"]
    TicketStatusTag --> Button["Button"]
    TicketStatusTag --> Tooltip["Tooltip"]
    ActionsMenu --> ColorSwatch["Color Swatch"]
    TicketStatusTag --> ColorUtilities["Color Utilities"]
    TicketStatusTag --> StatusConfig["Status Configuration"]
```

The direct UI dependencies have distinct responsibilities:

- **Tag:** Renders the ordinary status appearance and loading skeleton.
- **Loading Scope:** Lets page-level loading state make the tag non-interactive without requiring every caller to pass `loading` explicitly.
- **Actions Menu Dropdown:** Hosts the selectable status options.
- **Button:** Supplies the semantic focusable control when the tag is interactive.
- **Tooltip:** Explains why a disabled status cannot be changed.
- **Color Swatch:** Displays each option's configured color in the dropdown.
- **Color Utilities:** Derive readable foreground text and hover and active background colors for custom status colors.

## Canonical Status Model

The canonical `TicketStatus` union contains six values:

| Canonical Value | Default Label | Default Variant | Icon Behavior |
| --- | --- | --- | --- |
| `ACTIVE` | Active | `success` | No default icon |
| `AI_ASSISTANCE` | AI Handling | `outline` | No default icon |
| `TECH_REQUIRED` | Tech Required | `warning` | No default icon |
| `ON_HOLD` | On Hold | `error` | No default icon |
| `RESOLVED` | Resolved | `outline` | Check-circle icon |
| `ARCHIVED` | Archived | `grey` | No default icon |

The status configuration is the single source of truth for the default label, tag variant, and optional status icon. Callers may override the label and variant at render time, but the canonical mapping remains stable across consumers.

## Status Alias Resolution

`resolveTicketStatus(status)` returns a canonical `TicketStatus` for a recognized string and `null` for an unknown value. It intentionally accepts multiple representations because ticket status values can originate from different layers:

| Input Family | Examples | Canonical Result |
| --- | --- | --- |
| Backend enum | `ACTIVE`, `TECH_REQUIRED`, `RESOLVED` | Matching canonical value |
| Chat lowercase | `active`, `tech_required`, `on_hold`, `resolved`, `archived` | Matching canonical value |
| Dialog alias | `ACTION_REQUIRED`, `action_required` | `TECH_REQUIRED` |
| HubSpot-style values | `OPEN`, `open` | `ACTIVE` |
| HubSpot-style values | `CLOSED`, `closed` | `RESOLVED` |
| AI assistance alias | `AI_ASSISTANCE`, `ai_assistance` | `AI_ASSISTANCE` |

Resolution is an exact lookup. Unknown strings are not guessed or coerced into a known status. This prevents a newly introduced backend value from silently receiving an incorrect lifecycle meaning.

## Display Configuration

`getTicketStatusConfig(status)` combines alias resolution with the canonical configuration:

1. Resolve the input through the alias table.
2. Return the configured label, variant, and optional icon when a canonical value is found.
3. For an unknown value, create a fallback label by replacing underscores with spaces and use the `outline` variant.

For example, an unknown value such as `WAITING_FOR_VENDOR` is displayed as `WAITING FOR VENDOR` with an outline appearance. The helper does not discard the unknown value, making the fallback useful while a new status is being integrated.

`getTicketStatusTag(status)` is a smaller compatibility helper. It returns the same label, variant, and optional icon fields in a shape suitable for callers that only need to configure a lower-level `Tag` component.

## Lifecycle And Custom Statuses

The lifecycle helpers support ticket systems that provide both a legacy status and a newer status-definition model.

### Lifecycle Kinds

The supported `TicketStatusKind` values are:

- `AI_ASSISTANCE`
- `TECH_REQUIRED`
- `RESOLVED`
- `ARCHIVED`
- `CUSTOM`

`kindToCanonicalStatus(kind)` maps the four system kinds to canonical ticket statuses. `CUSTOM` and unknown kinds return `undefined` because they have no canonical system styling.

`usesCanonicalStatusStyle(kind)` identifies whether the status should use the canonical status variant rather than a backend-provided color. Canonical styling is used for `AI_ASSISTANCE`, `RESOLVED`, and `ARCHIVED`. `TECH_REQUIRED` is intentionally excluded so that it can use the backend color, and `CUSTOM` also uses its backend color.

### Lifecycle Resolution Flow

```mermaid
flowchart TD
    LifecycleInput["Ticket Status Input"] --> KindCheck{{"Uses Canonical Style?"}}
    KindCheck -->|"Yes"| KindMapping["Map Status Kind To Canonical Status"]
    KindCheck -->|"No"| BackendFields["Use Legacy Status And Backend Color"]
    KindMapping --> CanonicalProps["Status Without Custom Color"]
    BackendFields --> CustomProps["Status Name And Optional Custom Color"]
    CanonicalProps --> ResolvedProps["Resolved Status Tag Props"]
    CustomProps --> ResolvedProps
```

`resolveStatusTagProps(input)` accepts a `TicketStatusInput` object with these fields:

| Field | Purpose |
| --- | --- |
| `status` | Legacy enum status, which may be empty or null during lifecycle migration |
| `statusKind` | Backend lifecycle kind |
| `statusName` | Custom display name |
| `statusColor` | Custom hexadecimal color |

The helper returns `{ status, label?, color? }`:

- For canonical lifecycle kinds, `status` is the mapped canonical value and `color` is omitted.
- For `TECH_REQUIRED`, `CUSTOM`, or an unknown kind, the legacy `status` is retained and the backend color is passed through when present.
- `statusName` becomes the display label when supplied.
- Missing values are represented conservatively rather than inferred.

This allows a caller to resolve lifecycle data once and pass the resulting properties to `TicketStatusTag`.

## Rendering Modes

`TicketStatusTag` chooses one of four rendering modes.

### Static Mode

Static mode is used when no selectable options are supplied, when `onSelect` is absent, or when the component is loading. The component renders a `Tag` with:

- The configured or overridden label.
- The configured or overridden variant.
- The configured icon when `showIcon` is enabled.
- A `w-fit shrink-0` layout class.
- A loading skeleton when loading is active.

### Loading Mode

Loading is active when either the `loading` prop is true or the surrounding loading scope reports loading. In this mode the tag is always non-interactive, even if options and an `onSelect` callback are present. This prevents a user from changing status while the current status is not yet reliable.

### Disabled Mode

When `disabled` is true, the tag remains static even if options are provided. If `disabledReason` is also present, the tag is wrapped in a tooltip with a not-allowed cursor. If no reason is supplied, the tag is returned without the tooltip wrapper.

### Interactive Mode

Interactive mode requires all of the following:

- `options` is present and contains at least one option.
- `onSelect` is provided.
- The component is not loading.
- The component is not disabled.

The tag becomes the visual surface of a glyph-style button. A separated chevron area communicates that the control opens a menu. The dropdown items display a color swatch and option name, and selecting an item calls `onSelect(option.id)`.

## Interactive Status Flow

```mermaid
sequenceDiagram
    participant Parent as Parent View
    participant Tag as Ticket Status Tag
    participant Menu as Actions Menu Dropdown
    participant Callback as Parent Callback
    Parent->>Tag: Provide status, options, and onSelect
    Tag->>Tag: Resolve status configuration
    Tag->>Menu: Render tag as custom trigger
    Parent->>Tag: Click status control
    Tag->>Menu: Open option menu
    Menu-->>Tag: Select option
    Tag->>Callback: Call onSelect with option id
    Callback-->>Parent: Persist or refresh ticket status
```

The component does not optimistically update its own `status` prop. The parent remains responsible for persistence, pending state, error handling, and supplying the updated status on the next render.

## Props Reference

### `TicketStatusTagProps`

| Prop | Type | Description |
| --- | --- | --- |
| `status` | `string` | Required status in any recognized format |
| `loading` | `boolean` | Renders a loading tag and suppresses the dropdown |
| `label` | `string` | Overrides the configured label |
| `color` | `string` | Custom color, typically a hexadecimal color |
| `variant` | `TagVariant` | Overrides the default tag variant |
| `className` | `string` | Adds classes to the tag or interactive trigger |
| `showIcon` | `boolean` | Controls display of the configured status icon; defaults to true |
| `options` | `TicketStatusTagOption[]` | Selectable statuses for inline status changes |
| `onSelect` | `(id: string) => void` | Receives the selected option identifier |
| `isPending` | `boolean` | Disables the trigger and each menu item during a change |
| `disabled` | `boolean` | Prevents status changes while preserving tag presentation |
| `disabledReason` | `string` | Tooltip text explaining the disabled state |

### `TicketStatusTagOption`

Each dropdown option contains:

| Field | Type | Description |
| --- | --- | --- |
| `id` | `string` | Identifier passed to `onSelect` |
| `name` | `string` | User-facing option label |
| `color` | `string` | Color shown by the option's `ColorSwatch` |

## Custom Color Behavior

When `color` is supplied, the component uses CSS custom properties for the background states:

- `--tag-bg` stores the supplied color.
- `--tag-bg-hover` stores a derived hover color.
- `--tag-bg-active` stores a derived active color.
- The text color is calculated with `getReadableTextColor` for contrast.

The derived colors are applied through classes rather than a single inline background declaration. This preserves hover and active behavior. The canonical status icon, if one exists, is preserved even when the background color is overridden.

In interactive mode, the same custom color style is applied to the tag-shaped trigger. The chevron occupies a separate section with a border seam, while the status label section retains the configured color treatment.

## State And Interaction Rules

```mermaid
flowchart TD
    Start["Render Ticket Status Tag"] --> LoadingCheck{{"Loading Scope Or Loading Prop?"}}
    LoadingCheck -->|"Yes"| LoadingRender["Render Loading Tag Without Menu"]
    LoadingCheck -->|"No"| DisabledCheck{{"Disabled?"}}
    DisabledCheck -->|"Yes"| DisabledRender["Render Static Tag And Optional Tooltip"]
    DisabledCheck -->|"No"| OptionsCheck{{"Options And OnSelect Available?"}}
    OptionsCheck -->|"No"| StaticRender["Render Static Tag"]
    OptionsCheck -->|"Yes"| InteractiveRender["Render Tag-Shaped Dropdown Trigger"]
    InteractiveRender --> PendingCheck{{"Pending?"}}
    PendingCheck -->|"Yes"| BlockSelection["Disable Trigger And Menu Items"]
    PendingCheck -->|"No"| AllowSelection["Allow Option Selection"]
```

Important precedence rules are:

1. Loading takes precedence over every interactive path.
2. Disabled takes precedence over options and callbacks.
3. Missing options or `onSelect` results in a static tag.
4. `isPending` does not change the visual status; it only blocks trigger and item interaction.
5. `showIcon` controls the configured icon in both static and interactive rendering.

## Integration Guidance

A ticket view should generally follow this sequence:

1. Obtain the ticket's legacy status and, when available, lifecycle fields.
2. Call `resolveStatusTagProps` if lifecycle data needs to be combined.
3. Build options from the parent view's allowed status transitions.
4. Pass the resolved status, optional label and color, options, and `onSelect` to `TicketStatusTag`.
5. Set `isPending` while the parent persists the selection.
6. Use `disabled` and `disabledReason` when another workflow, such as an approval request, blocks the transition.

The parent should treat option identifiers as domain values and should not depend on the option display name. It should also refresh or update the input status after a successful change because the component is controlled by its props.

## Error And Unknown-Value Behavior

The module is deliberately tolerant of unrecognized status strings:

- `resolveTicketStatus` returns `null`.
- `getTicketStatusConfig` returns the original value with underscores replaced by spaces and uses the outline variant.
- `TicketStatusTag` still renders a usable tag rather than throwing.

This behavior supports forward compatibility, but unknown statuses should still be monitored. A fallback outline tag may hide a missing configuration if a backend adds a new lifecycle value without updating the shared alias and configuration tables.

## Dependency Boundaries

The module depends on shared UI primitives and utilities from the OpenFrame frontend core library. It does not own any ticket API or persistence dependency. The runtime boundary is therefore:

```mermaid
flowchart LR
    TicketView["Ticket View"] --> Resolver["Lifecycle And Status Helpers"]
    Resolver --> TicketStatusTag["Ticket Status Tag"]
    TicketStatusTag --> DesignSystem["Shared Tag, Menu, Button, Tooltip, And Color Primitives"]
    TicketView --> TicketMutation["Ticket Mutation Or Command"]
    TicketMutation --> TicketView
```

The source implementation is part of `openframe-oss-lib`, while this repository's application surfaces consume the published `@flamingo-stack/openframe-frontend-core` artifact. Changes to status aliases, canonical styles, or props should therefore be coordinated at the library boundary and validated by every consuming ticket surface.

## Maintenance Considerations

When adding or changing a status:

1. Add the canonical value to `TicketStatus` when it is a system status.
2. Add its default label, variant, and optional icon to `STATUS_CONFIG`.
3. Add every supported input spelling to `STATUS_ALIASES`.
4. Decide whether the value participates in lifecycle canonical styling.
5. Confirm custom-color contrast and hover behavior.
6. Verify static, loading, disabled, pending, and interactive rendering.
7. Check callers that build `TicketStatusTagOption` arrays so transition identifiers remain compatible.

Status aliases should remain explicit. Avoid broad case conversion or fuzzy matching because status strings can represent different domain semantics, especially across dialog, chat, and external ticketing integrations.
