# Tickets Statuses

The Tickets Statuses module defines the data contracts and destructive-action interaction used to manage ticket status columns. It separates system-managed statuses from tenant-customizable statuses, validates custom status payloads, maps server definitions into editable or display-oriented models, and provides a confirmation dialog for deleting a status while reassigning its tickets.

The module is intentionally small but sits at an important boundary between the ticket-status API, shared OpenFrame UI primitives, and status-management forms. The status types file is the feature's single import surface for canonical status helpers and the `TicketStatusKind` type.

## Purpose and Responsibilities

The Tickets Statuses module is responsible for:

- Representing complete server-side status definitions, including ordering, system identity, status kind, and effective stale-ticket thresholds.
- Distinguishing system statuses from custom statuses.
- Converting status definitions into custom-editor models or system-status display models.
- Validating custom status names, colors, identifiers, and collection-level constraints.
- Providing metadata and canonical mappings for system status kinds.
- Confirming deletion of a status and requiring a replacement status before the destructive action can proceed.
- Preventing deletion confirmation while a mutation is pending.

It does not implement the persistence mutation itself. The dialog receives callbacks and state from its parent form or mutation layer, including replacement options, pending state, and the final confirmation handler.

## Module Structure

The module contains two focused implementation areas:

| Area | Source file | Responsibility |
| --- | --- | --- |
| Delete interaction | `apps/web/src/app/(app)/tickets/statuses/components/delete-status-dialog.tsx` | Renders the delete confirmation modal, replacement-status selector, and guarded action buttons. |
| Status contracts and mapping | `apps/web/src/app/(app)/tickets/statuses/types/ticket-statuses.types.ts` | Defines status models, validation schemas, system metadata, canonical mappings, and color-preset derivation. |

## Architecture Overview

The module has three logical layers. Shared UI and utility packages provide the status kind helpers, color presets, hexadecimal color pattern, and modal controls. The Tickets Statuses types layer translates server definitions into feature models. The delete dialog consumes a replacement-option model from the status form and reports the user's choice through a callback.

```mermaid
flowchart TD
    SharedCore["OpenFrame Shared Core"] --> StatusTypes["Status Contracts and Mappers"]
    SharedCore --> DeleteDialog["Delete Status Dialog"]
    ServerDefinition["Ticket Status Definition"] --> StatusTypes
    StatusTypes --> CustomModel["Custom Status Model"]
    StatusTypes --> SystemModel["System Status Model"]
    CustomModel --> StatusForm["Status Form or Editor"]
    SystemModel --> StatusDisplay["System Status Display"]
    StatusForm --> ReplacementOptions["Replacement Options"]
    ReplacementOptions --> DeleteDialog
    DeleteDialog --> ConfirmCallback["onConfirm Replacement ID"]
    ConfirmCallback --> StatusMutation["Parent Mutation Layer"]
```

## Status Domain Model

### Ticket Status Definition

`TicketStatusDefinition` is the broadest model in the module. It represents a status definition as resolved by the server:

- `id` identifies the persisted status.
- `name` is the human-readable label.
- `color` is the status color.
- `position` represents the status's board ordering value.
- `kind` identifies the system or custom category through the shared `TicketStatusKind` type.
- `isSystem` indicates whether the status is system-managed.
- `systemKey` optionally carries a backend system identifier.
- `staleAfterMinutes` contains the effective inactivity threshold for the status column. The server resolves this from the status override or tenant default, and the value is intended to drive stale-ticket indicators on board cards.

The inclusion of the resolved stale threshold keeps presentation code from having to repeat tenant-default resolution.

### Custom Ticket Status

`CustomTicketStatus` is the editable representation of a custom status. It always has `kind: 'custom'` and contains:

- `id`, which is the backend identifier for persisted rows or a temporary UUID for unsaved rows.
- `name`, which is the editable label.
- `color`, which is a six-digit hexadecimal color.
- `preset`, an optional color-preset key derived from the selected color.

The comments in the source establish an important save invariant: the form distinguishes persisted and unsaved rows by comparing IDs against the server snapshot's ID set. The temporary ID therefore needs to remain stable for the lifetime of an unsaved row.

### System Ticket Status

`SystemTicketStatus` is the display-oriented representation of a system status. In addition to identity, name, color, position, and kind, it contains:

- `statusKey`, the canonical ticket-status value used by downstream display or ticket logic.
- `tooltip`, which explains the operational meaning of the status.
- `tagVariant`, either `outline` or `primary`, which controls status-tag emphasis.

System status metadata is centralized in `SYSTEM_KIND_META`, avoiding repeated tooltip and tag-variant decisions in UI consumers.

## System Status Semantics

The module defines metadata for four non-custom kinds:

| Kind | Operational meaning | Tag variant |
| --- | --- | --- |
| `AI_ASSISTANCE` | New tickets where the AI assistant manages the conversation. | `outline` |
| `TECH_REQUIRED` | The AI assistant needs approval to run a command, so technician attention is required. | `primary` |
| `RESOLVED` | The ticket is completed and its conversation is closed. | `outline` |
| `ARCHIVED` | The ticket is closed and hidden from the active board. | `outline` |

`mapDefinitionToSystem` protects against a custom definition being passed to the system mapper. When the incoming kind is `CUSTOM`, it falls back to `AI_ASSISTANCE` for canonical-status and metadata lookup while preserving the original `kind` field in the returned object. Callers should still pass definitions to the mapper that match their intended category.

## Mapping and Normalization

The types layer exposes two mapping functions:

### `mapDefinitionToCustom`

This function creates a `CustomTicketStatus` from a complete definition. It copies the identifier, name, and color, and derives the optional preset using `derivePreset`.

### `mapDefinitionToSystem`

This function creates a `SystemTicketStatus` from a complete definition. It:

1. Normalizes the kind used for metadata lookup.
2. Converts the normalized kind to a canonical status through the shared `kindToCanonicalStatus` helper.
3. Falls back to `ACTIVE` if no canonical value is returned.
4. Adds the tooltip and tag variant from `SYSTEM_KIND_META`.
5. Preserves the definition's identity, display fields, position, and original kind.

The mapping boundary means the rest of the feature can work with UI-ready models without duplicating shared-library status logic.

```mermaid
flowchart LR
    Definition["Ticket Status Definition"] --> KindCheck{{"Custom kind?"}}
    KindCheck -->|"Yes"| CustomMap["Custom Model Mapping"]
    KindCheck -->|"No"| SystemKind["System Kind Normalization"]
    SystemKind --> Canonical["Canonical Status Helper"]
    SystemKind --> Metadata["System Kind Metadata"]
    Canonical --> SystemMap["System Model Mapping"]
    Metadata --> SystemMap
    CustomMap --> CustomOutput["Custom Ticket Status"]
    SystemMap --> SystemOutput["System Ticket Status"]
```

## Validation Rules

The module uses Zod schemas to validate custom status data before it is submitted:

### Individual Status Validation

`customTicketStatusSchema` requires:

- A literal `kind` value of `custom`.
- A non-empty `id`.
- A trimmed `name` between 1 and 50 characters.
- A `color` matching the shared `HEX_PATTERN`, described by the error message as a six-digit hexadecimal color.
- An optional string `preset`.

Because the name is trimmed before the minimum-length check, whitespace-only names are rejected.

### Collection Validation

`ticketStatusesSchema` requires a `customStatuses` array containing at least one item. This prevents a save operation from removing every custom status. Individual entries are validated by `customTicketStatusSchema`.

```mermaid
flowchart TD
    Payload["Ticket Statuses Payload"] --> CollectionSchema["Collection Schema"]
    CollectionSchema --> CountCheck{{"At least one custom status?"}}
    CountCheck -->|"No"| CollectionError["Reject Empty Collection"]
    CountCheck -->|"Yes"| ItemSchema["Custom Status Schema"]
    ItemSchema --> FieldChecks["Validate ID, Name, Kind, and Color"]
    FieldChecks --> ItemResult{{"Every item valid?"}}
    ItemResult -->|"No"| ItemError["Reject Invalid Payload"]
    ItemResult -->|"Yes"| ValidPayload["Accept Payload"]
```

## Delete Status Interaction

`DeleteStatusDialog` is a client-side modal component that makes status deletion explicit and safe. It receives the following props:

| Prop | Role |
| --- | --- |
| `isOpen` | Controls whether the modal is visible. |
| `onClose` | Closes the modal without deleting the status. |
| `statusName` | Identifies the status in the reassignment warning. |
| `options` | Supplies replacement statuses, including their IDs, names, and colors. |
| `onConfirm` | Receives the selected replacement status ID. |
| `isPending` | Disables cancellation and confirmation while deletion is being processed. |

The dialog renders a destructive footer with Cancel and Delete actions. The replacement selector displays each option with a color swatch and status name. Delete remains disabled until a replacement ID exists and no deletion is pending.

### Open Transition Behavior

The replacement selection is seeded when the dialog transitions from closed to open. The component tracks the prior `isOpen` value and initializes the selection from the first available replacement option on the opening transition.

This is intentionally done during render rather than in an effect. The source comment explains the reason: an effect could briefly paint a previous selection before correcting it, and a background refresh of the options should not overwrite what the user has already typed while the modal remains open.

### Deletion Flow

```mermaid
sequenceDiagram
    participant Parent as "Status Form"
    participant Dialog as "Delete Status Dialog"
    participant User
    participant Mutation as "Parent Mutation Layer"

    Parent->>Dialog: Open with status name and replacement options
    Dialog->>Dialog: Seed first replacement on open transition
    Dialog-->>User: Show reassignment warning and selector
    User->>Dialog: Choose replacement status
    Dialog-->>User: Enable Delete when selection is valid
    User->>Dialog: Confirm deletion
    Dialog->>Parent: onConfirm replacement ID
    Parent->>Mutation: Delete status and reassign tickets
    Mutation-->>Parent: Update pending state and result
    Parent->>Dialog: Close or retain modal based on result
```

The dialog does not itself reassign tickets, call an API, or decide how errors are displayed. Those responsibilities remain with the parent form and mutation layer. Its contract is limited to collecting a valid replacement choice and forwarding that identifier.

## Shared Dependencies

The module consumes shared functionality from the OpenFrame frontend core package:

- UI primitives: `Button`, `ColorSwatch`, `Label`, `Select`, and related select subcomponents.
- Status domain helpers: `kindToCanonicalStatus`, `TICKET_STATUS_COLOR_PRESETS`, `TicketStatus`, `TicketStatusKind`, and `usesCanonicalStatusStyle`.
- Validation utility: `HEX_PATTERN`.

It also uses the local `SimpleModal` component for modal composition and the local status-form `ReplacementOption` type for replacement choices. The module re-exports the canonical status helpers and `TicketStatusKind` so consumers can use one feature-level import surface rather than importing status concepts from multiple locations.

## State and Data Flow

```mermaid
flowchart TD
    Server["Server Status Snapshot"] --> Definition["Ticket Status Definitions"]
    Definition --> Mapping["Feature Mapping Functions"]
    Mapping --> FormState["Custom Status Form State"]
    FormState --> Validation["Zod Validation"]
    Validation --> Save["Parent Save Mutation"]
    Definition --> SystemView["System Status Presentation"]
    FormState --> DeleteOptions["Replacement Options"]
    DeleteOptions --> DialogState["Dialog Selection State"]
    DialogState --> DeleteConfirm["Replacement ID Callback"]
    DeleteConfirm --> DeleteMutation["Parent Delete Mutation"]
```

The module maintains a clear separation between server representation, editable form state, display metadata, and transient dialog state. This reduces the chance that a temporary form ID, canonical system status, or replacement selection is accidentally treated as the same kind of value.

## Invariants and Edge Cases

- At least one custom status must remain in a valid `TicketStatusesPayload`.
- Custom status names cannot be blank after trimming and cannot exceed 50 characters.
- Custom colors must match the shared hexadecimal color pattern.
- An unsaved custom status uses a temporary UUID-like ID, while persisted status identity comes from the server.
- The delete action requires a replacement status ID.
- A pending delete disables both Cancel and Delete to avoid conflicting interactions.
- Opening the dialog with no replacement options leaves the replacement ID empty, so confirmation stays disabled.
- A color preset is optional and is derived only when the status color matches a known preset, case-insensitively.
- System canonical mapping falls back to `ACTIVE` if the shared helper does not return a canonical value.

## Extension Guidance

When extending the module:

1. Add new system kinds to the shared `TicketStatusKind` domain before adding local metadata.
2. Add tooltip and tag-variant metadata to `SYSTEM_KIND_META` for every non-custom kind.
3. Keep server-to-feature conversion in the mapping functions rather than spreading normalization across components.
4. Preserve the collection-level rule that at least one custom status must remain unless the product behavior changes intentionally.
5. Keep deletion mutation behavior outside `DeleteStatusDialog`; pass new mutation state through props instead of coupling the dialog to a data-fetching implementation.
6. If replacement options change while the dialog is open, avoid resetting the current selection unless the selected option has become invalid. The current open-transition behavior is designed to preserve user input during background refreshes.

## Summary

Tickets Statuses is a contract-and-interaction module for the ticket workflow. Its type layer turns server definitions into safe custom and system models, applies consistent status semantics and validation, and exposes canonical helpers through a feature-local boundary. Its delete dialog enforces reassignment before deletion while leaving persistence and error handling to the parent workflow. Together, these pieces provide a small, predictable foundation for status configuration and ticket-board behavior.