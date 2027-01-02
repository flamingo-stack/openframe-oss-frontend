# Chat Approval Input Slot

The Chat Approval Input Slot module provides the per-tool-call bridge between an approval message and a host-supplied editor. It does not implement a particular input control. Instead, it discovers an optional approval-input renderer from the chat host, gives that renderer the pending tool call and approval context, and records the editor's state in the parent approval form.

The module contains one exported React component, `ApprovalInputSlot`, from the OpenFrame frontend core library. The frontend application consumes that library component at runtime through `@flamingo-stack/openframe-frontend-core`.

**Source:** [approval-input-slot.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/approval-input-slot.tsx)

## Purpose and Scope

Chat approvals can require additional values before a pending tool call is approved. Those values are host-specific: an embedding application may provide a form, picker, or another editor appropriate to the tool. Chat Approval Input Slot keeps the approval workflow generic by defining a narrow integration point:

- The approval surface supplies the approval request identifier and pending call.
- The chat host supplies an optional renderer through host extensions.
- The renderer reports `{ ready, input }` through a stable callback.
- The parent stores the result by the tool execution request identifier.

The component deliberately has no transport, persistence, validation, or approval-submission logic of its own. It only renders the host extension and synchronizes the extension's local state into the parent-owned input map.

## Architecture Overview

```mermaid
flowchart LR
    ApprovalSurface["Approval Surface"] -->|"approvalRequestId, call, disabled"| Slot["ApprovalInputSlot"]
    Slot -->|"useChatHostExtensions()"| HostContext["Chat Host Extensions"]
    HostContext -->|"optional approvalInput renderer"| Slot
    Slot -->|"render({ approvalRequestId, call, disabled, onChange })"| Editor["Host Approval Editor"]
    Editor -->|"ApprovalInputState"| Slot
    Slot -->|"setInputs by toolExecutionRequestId"| ParentState["Parent Approval Input State"]
    ParentState --> ApprovalSubmit["Approval Submission"]
```

`ApprovalInputSlot` is an adapter at the boundary between shared chat UI and application-specific behavior. The shared component owns callback identity and state deduplication; the host owns the editor's presentation and input semantics; the parent owns the complete set of call inputs and eventual submission.

## Exported Component

### `ApprovalInputSlot`

`ApprovalInputSlot` is a client-side React component with the following props:

| Prop | Type | Description |
| --- | --- | --- |
| `approvalRequestId` | `string` | Identifier for the approval request being edited. Passed unchanged to the host renderer. |
| `call` | `PendingToolCallData` | Pending tool execution request. Its `toolExecutionRequestId` is the storage key for the editor state. |
| `disabled` | `boolean` | Approval-editor availability flag. Passed unchanged to the host renderer. |
| `setInputs` | `Dispatch<SetStateAction<Record<string, ApprovalInputState>>>` | Parent state setter used to store the current state for this call. |

The component returns either:

- `null` when the host has not registered an `approvalInput` renderer; or
- a full-width `div` containing the host-rendered editor.

The component does not expose a ref, submit handler, error boundary, or default editor.

## Supporting Contracts

### `PendingToolCallData`

The call object identifies and describes the operation awaiting approval. Chat Approval Input Slot uses only `call.toolExecutionRequestId` internally, but forwards the complete object to the host editor. The forwarded data can include the tool name, title, explanation, type, arguments, approval requirements, policy review information, and allowed standing-approval scopes.

Using the complete call object lets a host editor choose controls based on tool metadata without requiring the slot to understand every tool's schema.

### `ApprovalInputState`

The host editor reports an `ApprovalInputState` value:

| Field | Type | Meaning |
| --- | --- | --- |
| `ready` | `boolean` | Whether the call has enough editor input to proceed. A value of `false` represents an incomplete or empty required field. |
| `input` | `ChatApprovalInputValues \| undefined` | Values to send as the call's `toolCallInputs`. When `undefined`, the backend retains the input it originally proposed for the call. |

The slot treats this value as opaque. It does not validate, normalize, merge, or transform `input`.

### Host Extension Contract

`useChatHostExtensions()` reads the chat host extension context. The slot expects that context to optionally expose `approvalInput`, whose `render` function receives:

```typescript
render({
  approvalRequestId,
  call,
  disabled,
  onChange,
})
```

The exact editor element and editor-specific behavior belong to the host. If the extension is absent, the slot is intentionally inert rather than rendering a fallback control.

## Rendering and State Flow

```mermaid
sequenceDiagram
    participant Parent as Approval Parent
    participant Slot as ApprovalInputSlot
    participant Context as Host Extension Context
    participant Editor as Host Editor

    Parent->>Slot: Render approvalRequestId, call, disabled, setInputs
    Slot->>Context: Read approvalInput
    alt No approvalInput renderer
        Slot-->>Parent: Render null
    else Renderer available
        Slot->>Editor: render context and onChange callback
        Editor-->>Slot: onChange(state)
        Slot->>Parent: setInputs(current => update call key)
        Parent-->>Slot: Re-render with parent state
    end
```

The state flow is keyed by `call.toolExecutionRequestId`, not by the approval request identifier. This allows one approval request to contain multiple pending calls while retaining an independent input state for each call.

## Callback Identity and Deduplication

The slot creates `onChange` with `useCallback` and captures `id` plus `setInputs` as dependencies. For the lifetime of a given call identifier and setter, the callback identity remains stable. This supports host editors that report their initial state from an effect depending on `onChange`.

State updates use a functional setter so the slot reads the latest parent map even when several editors report close together. Before allocating a new map, it compares the existing entry with the reported state:

- `ready` is compared by boolean equality.
- `input` is compared with `Object.is`.
- If both values are unchanged, the existing map is returned.
- Otherwise, a new map is created with the call's identifier mapped to the new state.

This prevents redundant parent renders when an editor repeats an identical report and avoids stale-closure updates when multiple approval slots are mounted.

```mermaid
flowchart TD
    Report["Editor reports ApprovalInputState"] --> Lookup["Read current state for call id"]
    Lookup --> Compare["Compare ready and input with Object.is"]
    Compare -->|"No change"| Keep["Return existing map"]
    Compare -->|"Changed"| Replace["Copy map and replace call entry"]
    Keep --> Parent["Parent state remains stable"]
    Replace --> Parent2["Parent receives updated state"]
```

## Detailed Processing Flow

1. React renders `ApprovalInputSlot` with the approval context, pending call, disabled state, and parent setter.
2. The component reads `approvalInput` from `useChatHostExtensions()`.
3. It derives the per-call key from `call.toolExecutionRequestId`.
4. It creates a memoized `onChange` callback for that key.
5. If no host renderer is registered, it returns `null` and performs no state update.
6. If a renderer exists, it invokes `approvalInput.render` with the approval request ID, complete call object, disabled flag, and callback.
7. When the editor reports state, the callback compares it to the current entry in the parent map.
8. The callback preserves the existing map for an equivalent state, or writes the new state under the call key.
9. The parent approval workflow can use the resulting map when constructing an approval response.

## Integration Responsibilities

### Approval Surface or Parent

The parent component should:

- Maintain a `Record<string, ApprovalInputState>` keyed by `toolExecutionRequestId`.
- Pass the same `setInputs` setter to the slots belonging to one approval surface.
- Decide how `ready` affects the Approve action.
- Convert collected `input` values into the approval response or tool-call input payload.
- Handle calls that have no editor state, including the meaning of an absent entry.

### Host Application

The host application should:

- Register `approvalInput` in the chat host extension context when a custom editor is needed.
- Render controls based on the complete `PendingToolCallData` object.
- Honor the supplied `disabled` value.
- Call `onChange` whenever the editor's readiness or values change.
- Use `input: undefined` when the backend-proposed values should remain unchanged.
- Keep editor-specific validation inside the editor or its supporting host logic.

### Chat Approval Input Slot

The slot itself is responsible for:

- Connecting the optional host renderer to the approval UI.
- Passing through approval and call context without interpretation.
- Providing a stable per-call change callback.
- Updating only the entry associated with the current tool execution request.
- Avoiding state updates for unchanged reports.

## Multiple Calls and Keying

For an approval message containing several pending calls, the parent can render one slot per call. Each slot uses its own `toolExecutionRequestId` key:

```text
inputs = {
  "tool-call-1": { ready: true, input: ... },
  "tool-call-2": { ready: false, input: ... }
}
```

The example is illustrative rather than a wire-format guarantee. The important invariant is that a report from one editor cannot overwrite another call's entry unless the calls share the same execution request identifier.

## Absence and Disabled Behavior

### No Host Renderer

When `approvalInput` is missing from the host context, the component returns `null`. This is an explicit optional-integration behavior. It avoids imposing a generic editor on applications that do not support custom approval input.

Because no renderer is called, no initial state is reported and `setInputs` is not invoked by this component. The parent must define how an absent entry is interpreted.

### Disabled State

The slot does not disable or filter events itself. It passes `disabled` to the host renderer. The host editor is responsible for presenting a disabled control and for deciding whether disabled controls should emit state reports.

## Dependency Relationships

The module's direct relationships are intentionally small:

```mermaid
flowchart TD
    Slot["ApprovalInputSlot"] --> React["React useCallback"]
    Slot --> Extensions["useChatHostExtensions"]
    Slot --> State["ApprovalInputState"]
    Slot --> CallType["PendingToolCallData"]
    Extensions --> Renderer["Host approvalInput renderer"]
    CallType --> ApprovalFlow["Chat approval workflow"]
    State --> ParentMap["Record keyed by tool execution request id"]
```

- **React:** supplies the client component runtime and memoized callback.
- **Chat host extensions:** supplies the optional renderer integration point.
- **Chat message types:** supplies `PendingToolCallData` and the editor state contract.
- **Parent approval workflow:** owns aggregation and submission; the slot only contributes one call's state.

The component is part of the `@flamingo-stack/openframe-frontend-core` library consumed by this frontend. The repository ecosystem records the frontend-core package at `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Operational Considerations

- **Stable identifiers:** `toolExecutionRequestId` must remain stable for the call's lifetime. Changing it intentionally creates a new state key and a new callback identity.
- **Immutable parent state:** the slot expects the supplied setter to follow React state semantics and returns a new map only when a value changes.
- **Opaque values:** the slot does not inspect `ChatApprovalInputValues`; schema validation belongs to the host editor or approval backend.
- **Optional rendering:** a missing host extension is valid and produces no visible output.
- **Approval semantics:** `ready` is a readiness signal, not an approval decision. The parent still controls whether approval can be submitted.
- **Backend retention:** `input: undefined` has a distinct meaning from an empty input object: the backend keeps the proposed values rather than receiving replacement values.

## Testing Guidance

Tests for integrations around Chat Approval Input Slot should cover:

1. The component renders `null` when the host context has no `approvalInput` renderer.
2. The renderer receives the original `approvalRequestId`, complete `call`, and `disabled` value.
3. A reported state is stored under `call.toolExecutionRequestId`.
4. An update for one call preserves entries for other calls.
5. Repeating an equivalent state does not replace the parent map.
6. Changing either `ready` or `input` does replace the relevant entry.
7. A renderer can report initial state from an effect that depends on `onChange` without receiving a new callback on every render for the same call.
8. `input: undefined` is preserved as `undefined` rather than being converted to an empty object.

## Limitations

Chat Approval Input Slot is an integration primitive, not a complete approval form. It does not:

- define the approval request schema;
- render tool-specific fields itself;
- submit approval responses;
- perform server-side validation;
- resolve policy or approval scopes;
- manage loading, error, or retry states; or
- decide whether a call is safe to approve.

Those responsibilities remain with the surrounding approval components, host extensions, chat message model, and backend protocol.
