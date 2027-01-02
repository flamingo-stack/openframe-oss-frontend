# Chat Approval Confirmation

## Overview

The Chat Approval Confirmation module provides the name-confirmation safeguard used by approval cards for destructive or otherwise sensitive tool calls. It extracts server-provided confirmation names from pending tool-call arguments, determines whether the technician's input satisfies the confirmation requirement, and produces the optional confirmation value that is sent with an approval action.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application. It is intentionally small: approval policy and server-side validation remain outside the presentation component, while this module keeps the client-side interaction and payload shaping consistent.

## Responsibilities

The Chat Approval Confirmation module has four responsibilities:

1. **Collect confirmation candidates** from the `confirmationNames` argument on one or more pending tool calls.
2. **Normalize candidate names** by trimming whitespace, removing empty values, and deduplicating results.
3. **Gate approval locally** by checking whether the typed value exactly matches one of the accepted names after trimming.
4. **Render and serialize the confirmation field** used above an approval card's Approve action.

A batch that does not provide confirmation names does not require a confirmation field to enable approval. A batch that does provide names asks the technician to type the first displayed name, while accepting any distinct name in the server-provided set.

## Architecture Overview

The module spans two library files:

- `approval-confirmation.tsx` contains the extraction helpers, approval predicates, option builder, prop contract, and `ApprovalConfirmationField` component.
- `required-mark.tsx` contains the shared `RequiredMark` design-system component. It is part of the surrounding UI vocabulary and is listed in the module tree, but the supplied `ApprovalConfirmationField` implementation does not render it directly.

The approval confirmation field is a presentation boundary. It receives already-derived names and controlled input state from its parent. It does not fetch data, mutate approval state, or perform the final server authorization.

```mermaid
flowchart TD
    ToolCalls["Pending tool calls"] --> Arguments["toolCallArguments"]
    Arguments --> Extract["confirmationNamesOf"]
    Extract --> Names["Unique trimmed names"]
    Names --> Field["ApprovalConfirmationField"]
    Field --> Typed["Controlled typed value"]
    Typed --> Check["isNameConfirmed"]
    Names --> Check
    Check --> Allowed{"Name confirmed?"}
    Allowed -->|"Yes"| Option["confirmationOption"]
    Allowed -->|"No"| Disabled["Keep Approve unavailable"]
    Option --> Approval["Approval options"]
    Approval --> Server["Approval request handling"]
```

## Component Relationships

```mermaid
flowchart LR
    Pending["PendingToolCallData"] --> Helper["confirmationNamesOf"]
    Helper --> Props["ApprovalConfirmationFieldProps"]
    Props --> Component["ApprovalConfirmationField"]
    Component --> Input["Shared Input"]
    Component --> Label["Shared Label"]
    Names["Names and typed value"] --> Predicate["isNameConfirmed"]
    Predicate --> Builder["confirmationOption"]
    Builder --> Request["Chat approval options"]
    Required["RequiredMark"] -.-> Design["Shared form design system"]
```

## Approval Confirmation Flow

1. A pending tool call may contain a `confirmationNames` argument populated by the server. The source comment gives a wipe operation as an example, where the values can include a device nickname, display name, and hostname.
2. `confirmationNamesOf` scans every tool call in the batch. It keeps only string entries, trims them, drops blank names, and returns unique values in first-seen order.
3. The parent renders `ApprovalConfirmationField` with the resulting names and a controlled `value`.
4. The field labels the input with the first name: `Type <first name> to approve`. The input disables browser autocomplete and spell checking because the value is an intentional exact-name confirmation.
5. The parent calls `isNameConfirmed` to decide whether the Approve action may proceed. With no names, the predicate returns `true`. With names, the trimmed input must be non-empty and match one of the names exactly, including case.
6. `confirmationOption` adds `{ confirmation: <trimmed input> }` only when the batch requires a name. For batches without names, it returns an empty object.
7. The resulting options are passed into the broader chat approval workflow, where the server remains the authority for accepting or rejecting the approval.

## Core API

### `confirmationNamesOf`

```typescript
confirmationNamesOf(
  toolCalls: readonly Pick<PendingToolCallData, 'toolCallArguments'>[],
): string[]
```

This helper reads `toolCallArguments.confirmationNames` from each tool call. Non-array values and non-string array members are ignored. Names are trimmed, blank results are removed, and duplicates are eliminated with a `Set` while preserving first-seen order.

### `isNameConfirmed`

```typescript
isNameConfirmed(typed: string, names: readonly string[]): boolean
```

The function treats an empty `names` list as confirmation-free and returns `true`. Otherwise, it trims the typed value, rejects an empty result, and checks membership in `names` using exact, case-sensitive comparison.

The trimming behavior means surrounding spaces do not affect the result. Case is deliberately preserved, so a technician must enter the server-provided spelling and capitalization.

### `confirmationOption`

```typescript
confirmationOption(
  typed: string,
  names: readonly string[],
): Pick<ChatApprovalOptions, 'confirmation'>
```

When names are required, the function returns a `confirmation` property containing the trimmed input. When no names are required, it returns `{}` rather than adding an unnecessary confirmation field.

This helper shapes the client payload; it does not validate authorization or replace server-side checks.

### `ApprovalConfirmationField`

```typescript
interface ApprovalConfirmationFieldProps {
  names: readonly string[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}
```

`ApprovalConfirmationField` is a controlled client component. It creates a stable React-generated identifier with `useId`, connects the label to the input through `htmlFor`, and forwards input changes through `onChange`.

The rendered input has the following behavior:

- The label displays the first value in `names`.
- The placeholder is `Name`.
- `autoComplete` is disabled.
- `spellCheck` is disabled.
- The `disabled` prop is forwarded to the input.
- The current text is always controlled by `value`.

The component assumes that the caller supplies a non-empty `names` array when the field is displayed. The module's helper functions support an empty array for approval flows that do not need name confirmation.

### `RequiredMark`

```typescript
RequiredMark(): JSX.Element
```

`RequiredMark` renders the design system's accent asterisk with `aria-hidden`. Its accessibility contract intentionally leaves required semantics to the associated form control through `required` or `aria-required`. The supplied confirmation field does not currently use this component, so adding it would require an explicit product or accessibility decision rather than being inferred from the module.

## Data and Validation Semantics

| Input or output | Behavior |
| --- | --- |
| `confirmationNames` | Read from each pending tool call's arguments when it is an array. |
| Candidate entries | Only string entries are retained. |
| Whitespace | Trimmed before blank filtering, deduplication, and comparison. |
| Duplicate names | Removed while preserving the first occurrence. |
| Empty name list | Approval is considered name-confirmed without typed input. |
| Typed value | Must be non-empty after trimming when names are required. |
| Case | Comparison is case-sensitive. |
| Approval option | Includes `confirmation` only for name-confirmed batches. |
| Server validation | Remains authoritative even after the local predicate succeeds. |

## State Ownership and Integration Boundary

The module deliberately keeps state ownership outside the field. The parent approval message or approval-card workflow owns the current text and supplies the `onChange` callback. This makes the field reusable for different approval surfaces and keeps the approval action's enabled state in the same owner that assembles the complete approval request.

The expected integration pattern is:

```typescript
const names = confirmationNamesOf(toolCalls);
const confirmed = isNameConfirmed(typedName, names);
const options = confirmationOption(typedName, names);

return {
  names,
  confirmed,
  options,
};
```

The field can then be rendered with the controlled value and callback, while `confirmed` controls the surrounding Approve action. The exact approval transport is outside the supplied module and should be documented with the owning chat approval workflow.

## Accessibility and Interaction Notes

- The generated identifier connects the visible label to the text input.
- The field's disabled state is passed directly to the native input control.
- The input does not rely on browser autocomplete or spell correction, both of which could interfere with exact device-name confirmation.
- `RequiredMark` hides its decorative asterisk from assistive technology because required semantics belong on the control, not the visual mark.
- The current implementation does not set `required` or `aria-required` on `ApprovalConfirmationField` itself. Callers should not assume that the visual presence of the field automatically supplies native form validation.

## Failure Modes and Defensive Behavior

- If a tool call has no arguments, no `confirmationNames` property, or a non-array `confirmationNames` value, that call contributes no names.
- If an array contains numbers, objects, or other non-string values, those entries are ignored.
- If all candidates become blank after trimming, the resulting list is empty and the flow behaves as confirmation-free.
- If the technician enters only whitespace while names are required, approval remains unconfirmed.
- If the technician uses different capitalization, approval remains unconfirmed.
- If the typed value has leading or trailing spaces, those spaces are removed for both the local check and the generated approval option.
- A locally successful match does not guarantee that the server will accept the request. The server-provided approval contract remains the final authority.

## Source Files

The implementation belongs to the OpenFrame OSS Library artifact consumed by this repository:

- [`approval-confirmation.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/approval-confirmation.tsx)
- [`required-mark.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/required-mark.tsx)

## Maintenance Guidance

When changing this module, keep the following contracts aligned:

1. Update the extraction and comparison rules together if the server changes the shape or case policy of `confirmationNames`.
2. Preserve trimming and deduplication unless the approval protocol explicitly changes.
3. Keep `confirmationOption` consistent with `isNameConfirmed` so the serialized value matches the value that enabled approval.
4. Treat server-side validation as authoritative; client checks are for interaction feedback and accidental-misentry prevention.
5. Preserve the controlled-input contract so approval-card owners can coordinate text state, button state, and request construction.
