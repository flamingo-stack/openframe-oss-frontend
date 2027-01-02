# Branding Draft Hooks Types

The Branding Draft Hooks Types module defines the `BrandPart` contract used by the branding draft save pipeline. The contract represents one independently persisted branding change, giving the `useBrandingDraft` hook a uniform way to save product-name, brand-color, and icon changes sequentially while reporting failures by user-facing label.

The module is a type-level slice of the Branding settings workflow rather than a standalone API or UI component. Its only documented core component is `BrandPart`, declared in [`use-branding-draft.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/branding/hooks/use-branding-draft.ts).

## Purpose And Scope

Branding edits can affect several independently stored resources. Product name, accent color, and each brand icon may have different persistence operations and failure modes. `BrandPart` normalizes those operations into a small contract:

- `label` identifies the part in success and error feedback.
- `save` performs the asynchronous persistence operation.
- A save operation resolves to `void` when successful and rejects when persistence fails.

The contract is consumed by the local `saveParts` helper. That helper processes parts in order, catches each failure, and continues with later parts. As a result, a failed part can be retried without repeating parts that were already saved.

## Module Position

The type belongs to the web application's Branding settings area and participates in the branding draft hook. It sits alongside branding data types, form validation, and brand-icon editing logic.

```mermaid
flowchart TD
    BrandingSettings["Branding Settings UI"] --> BrandingDraft["useBrandingDraft Hook"]
    BrandingDraft --> FormState["Branding Form State"]
    BrandingDraft --> IconState["Brand Icon State"]
    BrandingDraft --> BrandPart["BrandPart Contract"]
    BrandPart --> SaveParts["Sequential Save Pipeline"]
    SaveParts --> ProductName["Product Name Persistence"]
    SaveParts --> BrandColor["Brand Color Persistence"]
    SaveParts --> BrandIcons["Brand Icon Persistence"]
```

## Core Contract

### BrandPart

`BrandPart` is a non-exported interface in `use-branding-draft.ts`. It is intentionally minimal so that unrelated persistence mechanisms can participate in the same save pipeline.

```typescript
interface BrandPart {
  label: string;
  save: () => Promise<void>;
}
```

#### Properties

| Property | Type | Meaning |
| --- | --- | --- |
| `label` | `string` | Human-readable name used to identify the operation in failure notifications. |
| `save` | `() => Promise<void>` | Asynchronous operation that persists one branding part. Resolve for success and reject for failure. |

The interface does not describe the saved value, API response, cache key, or retry policy. Those concerns remain inside each operation assembled by `useBrandingDraft`.

## Save Pipeline

When the user submits the form, `useBrandingDraft` computes only the parts that differ from the saved state:

1. A product-name part is added when the submitted product name differs from the saved product name.
2. A brand-color part is added when the submitted color is not equivalent to the saved accent color.
3. One part is added for every changed icon.
4. The resulting parts are passed to `saveParts`.

This keeps the contract focused on orchestration. The hook decides which changes exist, while each part knows how to persist its own data.

```mermaid
flowchart TD
    Submit["Submit Branding Form"] --> CompareName["Compare Product Name"]
    Submit --> CompareColor["Compare Brand Color"]
    Submit --> CompareIcons["Collect Icon Changes"]
    CompareName --> BuildParts["Build BrandPart List"]
    CompareColor --> BuildParts
    CompareIcons --> BuildParts
    BuildParts --> SaveParts["saveParts"]
    SaveParts --> NextPart{{"More Parts?"}}
    NextPart -->|"Yes"| Execute["Await part.save()"]
    Execute --> Outcome{{"Save Succeeded?"}}
    Outcome -->|"Yes"| NextPart
    Outcome -->|"No"| RecordFailure["Record label and reason"]
    RecordFailure --> NextPart
    NextPart -->|"No"| Notify["Show Aggregate Result"]
```

## Sequential Persistence And Partial Failure

The save pipeline is deliberately sequential. Icon persistence reads and writes a complete branding record without a version check, so concurrent icon saves could overwrite one another even if both requests returned successfully. Running each `BrandPart.save` operation in order avoids that write race within one form submission.

The pipeline does not stop at the first rejection. `saveParts` records a failed part as a `FailedPart` value containing the part label and a normalized reason, then continues. This produces two useful behaviors:

- Successful parts remain persisted even when another part fails.
- The next submission can focus on the remaining unsaved differences because the hook refreshes or updates the relevant cached records after successful saves.

```mermaid
sequenceDiagram
    participant User as User
    participant Hook as useBrandingDraft
    participant Parts as saveParts
    participant Store as Branding Stores
    participant Toast as Toast System

    User->>Hook: Submit changed branding
    Hook->>Parts: Pass ordered BrandPart list
    Parts->>Store: Save first part
    Store-->>Parts: Resolve or reject
    Parts->>Store: Save next part
    Store-->>Parts: Resolve or reject
    Parts-->>Hook: Return failed parts
    Hook->>Toast: Report all failures or success
```

## Integration With The Branding Draft Hook

`BrandPart` is used only as an orchestration boundary inside `useBrandingDraft`:

- `saveName` updates the product-name record and its query cache.
- `saveColor` re-reads the client-view record immediately before writing, handles first-time client-view creation, updates the returned cache entry, and invalidates related entries.
- Icon changes come from `useBrandIcons`; each change supplies its own save operation and is wrapped as a labeled `BrandPart`.
- `saveParts` aggregates failures, and the hook converts them into success or destructive toast notifications.

The hook also uses the result of successful icon saves to refresh branding data. This ensures the saved preview and the next draft baseline reflect the persisted icon state.

```mermaid
flowchart LR
    Draft["Branding Draft"] --> NamePart["Product Name Part"]
    Draft --> ColorPart["Brand Color Part"]
    Draft --> IconParts["Changed Icon Parts"]
    NamePart --> Ordered["Ordered BrandPart List"]
    ColorPart --> Ordered
    IconParts --> Ordered
    Ordered --> Persistence["Sequential Persistence"]
    Persistence --> Cache["Query Cache Updates"]
    Persistence --> Failures["Failure Collection"]
    Cache --> Preview["Saved Preview Baseline"]
    Failures --> Feedback["Toast Feedback"]
```

## Failure Semantics

A `BrandPart.save` implementation should reject with an `Error` when possible. The pipeline uses the error message as the reason shown to the user. For non-`Error` rejection values, it falls back to `The save failed`.

Before displaying the aggregate result, the hook ensures each reason ends with sentence punctuation. The notification distinguishes between:

- All parts failing: `Branding was not saved`.
- Some parts failing: `Part of the branding was not saved`, followed by a statement that everything else was saved.
- No parts failing: `Branding saved`, after which the draft exits editing mode.

A part label must therefore be understandable without surrounding form context. Current labels include `Product Name`, `Brand Color`, and the configured display label for each brand icon.

## Ordering Guarantees

The order of the assembled list is stable:

1. Product name, if changed.
2. Brand color, if changed.
3. Changed icons in the order returned by the icon-change collection.

The interface itself does not enforce ordering. The caller owns that policy, while `saveParts` guarantees that the supplied order is respected and that no later part starts until the current part settles.

## State And Cache Coordination

`BrandPart` does not own React state or query-cache behavior. The surrounding hook coordinates those concerns:

- Form state is managed by React Hook Form and validated with the branding schema.
- The save button is disabled while a save is running or an icon is being checked.
- Product-name and client-view responses update their corresponding query entries.
- Successful icon saves trigger a branding refresh.
- Canceling the draft discards unsaved icon changes and leaves persisted records untouched.

This separation keeps `BrandPart` suitable for operations whose storage details differ while preserving one consistent save lifecycle.

## Extension Guidelines

When adding another branding field to the draft workflow:

1. Add the field to the branding form and saved-state comparison.
2. Implement a focused persistence function for the field.
3. Add a `BrandPart` only when the draft value differs from the saved value.
4. Give the part a concise, user-facing label.
5. Ensure the save function rejects on a real persistence failure.
6. Place the part deliberately in the ordered list if it can conflict with another write.
7. Confirm that successful persistence updates or invalidates the relevant query cache.
8. Preserve partial-failure behavior so independent changes are not discarded.

Avoid putting field-specific validation, cache mutation, or notification formatting into `BrandPart` itself. Those responsibilities belong to the form, persistence function, and draft hook respectively.

## Operational Summary

```text
Branding edit
  -> compare draft with saved records
  -> create one BrandPart per changed resource
  -> save parts sequentially
  -> retain successful cache updates
  -> collect failed labels and reasons
  -> notify the user
  -> retry only remaining differences on the next save
```

## Source Reference

- [`use-branding-draft.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/branding/hooks/use-branding-draft.ts) — declares `BrandPart` and uses it in the branding draft save pipeline.
