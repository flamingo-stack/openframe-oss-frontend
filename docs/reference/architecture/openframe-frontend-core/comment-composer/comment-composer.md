# Comment Composer

The Comment Composer is a reusable React client component from the `@flamingo-stack/openframe-frontend-core` library. It provides a consistent interface for entering and submitting comments across OpenFrame comment surfaces, including titled reviews and untitled discussion messages.

The component owns the editable draft, validates the minimum content required by the selected mode, exposes optional host controls, and clears the draft only after a successful submission. It is consumed by this repository's web application through the pinned frontend-core artifact.

## Source And Ownership

- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`comment-composer.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/comment-composer.tsx)
- **Runtime:** React client component
- **Primary export:** `CommentComposer`
- **Supporting exports:** `CommentComposerDraft`, `CommentComposerProps`

## Purpose And Design

Comment Composer centralizes the interaction pattern for a comment form:

1. Maintain independent title and body draft values.
2. Render either a body-only or title-and-body form.
3. Disable submission until the required fields contain non-whitespace content.
4. Prevent edits and duplicate submissions while a host operation is pending.
5. Pass a normalized draft to the host callback.
6. Preserve the draft when the host reports a failed submission.
7. Clear both fields after a successful submission.

This design prevents comment hosts from implementing different spacing, validation, loading, and draft-reset behavior. In particular, a titled comment remains represented as separate `title` and `body` values rather than as a single newline-joined string.

## Architecture Overview

Comment Composer is deliberately presentational and stateful only at the draft level. It does not perform network requests, select an API client, display server errors, or decide how a submitted comment is persisted. The host owns those responsibilities through `onSubmit` and `pending`.

```mermaid
flowchart LR
    Host["Comment Host"] -->|"props and callbacks"| Composer["Comment Composer"]
    Composer --> Draft["Local title and body draft"]
    Composer --> Controls["Input, textarea, and buttons"]
    Composer -->|"normalized draft"| Submit["onSubmit callback"]
    Submit --> Host
    Host -->|"pending state"| Composer
```

### Component Boundaries

| Responsibility | Owner | Details |
|---|---|---|
| Draft values | Comment Composer | Stores `title` and `body` with React state. |
| Required-field validation | Comment Composer | Requires a non-empty body and, when enabled, a non-empty title. |
| Trimming submitted values | Comment Composer | Trims both fields before invoking `onSubmit`. |
| Persistence and API calls | Host | Implements `onSubmit` and decides whether the operation succeeds. |
| Loading state | Host and Comment Composer | The host supplies `pending`; the composer disables controls and shows button loading. |
| Cancellation behavior | Host | Supplies `onCancel` when cancellation is supported. |
| Additional actions | Host | Supplies `extras`, such as comment-type chips. |

## Core Components

### `CommentComposerDraft`

`CommentComposerDraft` is the submission payload shape:

```typescript
interface CommentComposerDraft {
  title: string;
  body: string;
}
```

The object always contains both keys. In body-only mode, `title` is still supplied, but it is an empty string because no title field is rendered.

### `CommentComposerProps`

`CommentComposerProps` configures the form and defines the host integration contract.

| Prop | Type | Default | Purpose |
|---|---|---|---|
| `withTitle` | `boolean` | `false` | Renders and validates the title field when `true`. |
| `titleLabel` | `string` | `Title` | Visible title-field label. |
| `titlePlaceholder` | `string` | `Your comment title here` | Title input placeholder. |
| `titleRef` | `RefObject<HTMLInputElement \| null>` | None | Optional ref for focusing the title input from a host. |
| `bodyLabel` | `string` | `Description` | Visible body label in titled mode. |
| `placeholder` | `string` | `Write your comment...` | Body textarea placeholder. |
| `extras` | `ReactNode` | None | Additional controls rendered below the composer. |
| `submitLabel` | `string` | `Send` | Submit button text and fallback accessible name for the body control. |
| `cancelLabel` | `string` | `Cancel` | Cancel button text. |
| `onCancel` | `() => void` | None | Enables the cancel button when supplied. |
| `pending` | `boolean` | `false` | Disables editing and cancellation while submission is in progress. |
| `ariaLabel` | `string` | Derived | Explicit accessible name for the body textarea. |
| `onSubmit` | `(draft) => void \| boolean \| Promise<void \| boolean>` | Required | Receives the normalized draft and reports whether it should be cleared. |

### `CommentComposer`

`CommentComposer` renders the form and manages its local state. Its layout is a column containing a responsive form row and, when present, an extras row:

- On medium and larger layouts, the bordered editor and action buttons are arranged horizontally.
- On smaller layouts, the editor and actions stack vertically.
- The editor uses the shared `Input`, `Textarea`, `Label`, and `Button` primitives from the library's local UI exports.
- The editor is bordered and visually grouped as one surface.
- The action area contains Cancel, when configured, and Send.

## Submission Lifecycle

The submit path is intentionally small and deterministic.

```mermaid
flowchart TD
    Start["User activates Send"] --> Check{"Required values valid?"}
    Check -->|"No"| Stop["Ignore activation"]
    Check -->|"Yes"| Normalize["Trim title and body"]
    Normalize --> Callback["Await onSubmit"]
    Callback --> Result{"Callback returns false?"}
    Result -->|"Yes"| Keep["Keep current draft"]
    Result -->|"No"| Clear["Clear title and body"]
```

### Validation Rules

The internal `canSubmit` condition is true only when all of the following are satisfied:

- The trimmed body has at least one character.
- If `withTitle` is enabled, the trimmed title has at least one character.
- `pending` is `false`.

The same condition guards the submit handler and controls the disabled state of the Send button. This means programmatic or repeated activation cannot submit an invalid or pending draft through the component's handler.

### Draft Preservation Contract

The `onSubmit` callback can return `false` synchronously or asynchronously to indicate that the draft must be retained. Any other result, including `undefined`, permits the component to clear both fields.

This contract lets a host preserve user input when its request fails or when it needs to reject the submission without implementing a second draft store. The component itself does not interpret an exception as a success; an exception interrupts the callback sequence before the clearing statements are reached, so the draft remains available to the user.

## Rendering Modes

### Body-Only Mode

Body-only mode is the default, because `withTitle` defaults to `false`.

- No title input is rendered.
- No visible body label is rendered by the component.
- The textarea receives `ariaLabel` when provided; otherwise it uses `submitLabel` as its accessible name.
- The submitted payload contains the trimmed body and an empty title.

This mode is appropriate for discussion messages where the surrounding feature supplies the context, such as a Slack-style design-document comment.

### Titled Mode

When `withTitle` is `true`:

- The title label and input render above the body field.
- The title and body are separated by a border inside the editor surface.
- The body label is rendered above the textarea.
- Both title and body must contain non-whitespace content before Send is enabled.
- The textarea's default accessible name becomes `bodyLabel` unless `ariaLabel` overrides it.
- `titleRef` can be used by the host to focus the title field, for example from an empty-state action.

This mode is appropriate for review-style comments where the backing API requires both a title and body.

## Interaction And State Model

```mermaid
stateDiagram-v2
    [*] --> Empty
    Empty --> Editing: "User enters body or title"
    Editing --> Editing: "User changes fields"
    Editing --> Submitting: "Send with valid draft"
    Submitting --> Editing: "onSubmit returns false"
    Submitting --> Empty: "onSubmit succeeds"
    Editing --> Editing: "Cancel invokes host callback"
```

The cancel action does not clear the local draft itself. It only invokes `onCancel`; the host decides whether cancellation means closing, resetting, navigating, or performing another action. While `pending` is true, the Cancel button and both editable controls are disabled.

## Data Flow Between Host And Component

```mermaid
sequenceDiagram
    participant Host as Comment Host
    participant Composer as Comment Composer
    participant User as User
    User->>Composer: Enter title and body
    Composer->>Composer: Store local draft values
    User->>Composer: Activate Send
    Composer->>Composer: Validate and trim values
    Composer->>Host: Call onSubmit with draft
    Host->>Host: Persist comment or reject request
    Host-->>Composer: Return result and update pending state
    Composer->>Composer: Preserve or clear draft
```

The host should set `pending` while its asynchronous operation is active. This gives the component an immediate, consistent response to the request: editing and cancellation are disabled, and the Send button displays its loading state.

## Accessibility Behavior

Comment Composer supports host-specific accessibility requirements without requiring the host to replace the controls:

- The title field uses the supplied `titleLabel` through the shared `Label` primitive.
- In titled mode, the body field uses `bodyLabel` as its visible label and default accessible name.
- In body-only mode, `ariaLabel` can provide a meaningful name when no visible body label is shown.
- If `ariaLabel` is omitted in body-only mode, the component falls back to `submitLabel` for the textarea's `aria-label`.
- Disabled controls communicate the pending state through native control behavior.
- The title ref supports focus management initiated by a host empty state.

Hosts should provide an explicit `ariaLabel` in body-only contexts when the submit button text is not an appropriate description of the text area.

## Styling And Layout

The component uses the library's OpenFrame Design System tokens and shared UI primitives:

- `border-ods-border` and `bg-ods-bg` define the editor surface.
- `text-ods-text-secondary` styles labels.
- `--spacing-system-xsf` and `--spacing-system-sf` provide spacing between controls.
- The editor has rounded corners and hides the individual input borders so it reads as one bordered box.
- The button group is aligned to the top of the editor and wraps naturally with the responsive layout.
- The extras row wraps controls and uses the same compact spacing token.

Because the visual structure is implemented once in the shared library, comment hosts do not need to duplicate responsive layout or control styling.

## Integration Guidance

A host integrating Comment Composer should:

1. Choose body-only mode unless its persistence model requires a title.
2. Provide `onSubmit` that maps `CommentComposerDraft` to the host API payload.
3. Set `pending` for the complete asynchronous submission interval.
4. Return `false` from `onSubmit` when the draft must remain visible after a rejected or failed operation.
5. Supply `onCancel` only when the host has a meaningful cancellation action.
6. Use `extras` for host-specific controls rather than modifying the editor surface.
7. Provide `titleRef` when an empty state should focus the title field.
8. Provide `ariaLabel` for body-only forms when the submit label is not a suitable accessible name.

A minimal body-only integration looks like this:

```tsx
<CommentComposer
  onSubmit={async draft => {
    const result = await createComment({ body: draft.body });
    return result.ok ? undefined : false;
  }}
  pending={isCreating}
/>
```

A titled integration can enable the title field and keep the draft on failure:

```tsx
<CommentComposer
  withTitle
  titleLabel="Review title"
  bodyLabel="Review details"
  onSubmit={async draft => {
    const result = await createReview(draft);
    return result.ok ? undefined : false;
  }}
  pending={isCreating}
  extras={commentTypeControls}
/>
```

The examples show the component contract; the concrete persistence functions belong to the consuming feature and are not part of Comment Composer.

## Error And Edge-Case Behavior

| Situation | Result |
|---|---|
| Body contains only whitespace | Send remains disabled. |
| Titled mode has an empty or whitespace-only title | Send remains disabled. |
| `pending` is true | Send, Cancel, title input, and body textarea are disabled. |
| `onSubmit` returns `false` | Title and body remain unchanged. |
| `onSubmit` returns `undefined` or another non-`false` value | Title and body are cleared. |
| `onSubmit` rejects or throws | Clearing is not reached, so the existing draft remains available. |
| `onCancel` is omitted | No Cancel button is rendered. |
| `extras` is omitted | No extras row is rendered. |
| Body-only mode submits | Payload still includes `title: ''`. |

## Testing Considerations

Tests for hosts using Comment Composer should verify the integration contract rather than re-test the component's internal markup:

- A valid draft is mapped to the expected host payload.
- The host exposes its pending state during the request.
- Failed persistence returns `false` so user-entered content is preserved.
- Successful persistence allows the component to clear its draft.
- Titled and body-only modes are selected consistently with the backend contract.
- Host-specific extras and cancellation behavior work without changing the shared editor.
- Body-only forms have an appropriate accessible name.

When changing Comment Composer itself, cover both rendering modes, whitespace validation, asynchronous submission, the `false` preservation result, pending control disabling, optional cancel behavior, and ref forwarding to the title input.

## Relationship To Nearby Comment Components

The module tree also contains `Comment Card` and `Comment Thread` components in the same frontend-core library. Comment Composer is responsible for creating draft content; comment display and thread composition are separate concerns. A host can combine the composer with those components without making the composer responsible for fetching, rendering, or mutating an existing thread.

## Summary

Comment Composer is the shared comment-entry boundary for OpenFrame. Its key guarantees are consistent presentation, mode-aware required-field validation, normalized submissions, pending-state protection, and draft preservation when a host returns `false` or fails before completion. Persistence, error presentation, cancellation semantics, and feature-specific extras remain with the consuming host.
