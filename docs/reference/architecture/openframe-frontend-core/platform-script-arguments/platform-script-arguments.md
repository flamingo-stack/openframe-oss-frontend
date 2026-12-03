# Platform Script Arguments

The Platform Script Arguments module provides the reusable `ScriptArguments` React component for editing script arguments as ordered key-value pairs. It supports ordinary arguments, flag-style arguments, and environment-variable-like secrets whose stored values remain masked and whose names cannot be changed.

The component is supplied by the shared `@flamingo-stack/openframe-frontend-core` package and is consumed by applications in the OpenFrame OSS Frontend repository. The implementation source is [`ScriptArguments.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/platform/ScriptArguments.tsx).

## Purpose and Scope

Platform Script Arguments is a controlled form component. The parent owns the current argument list and receives a new list whenever a user edits, adds, or deletes an entry. The component is responsible for:

- Rendering one editable row per argument.
- Editing argument keys and values.
- Representing an empty value as a flag-style argument.
- Generating an identifier for newly added rows.
- Offering optional secret-argument creation.
- Masking the presence of an already stored secret without placing a fake value in state.
- Preventing renaming of stored secrets.
- Providing disabled, labeling, placeholder, and styling options.

It does not submit data, persist arguments, validate keys, serialize arguments for an API, or execute scripts. Those responsibilities remain with the consuming form or feature.

## Architecture Overview

The module is a presentation and interaction boundary between a parent form and the shared design-system controls used to edit each row.

```mermaid
flowchart TD
    ParentForm["Parent script form"] -->|"arguments and onArgumentsChange"| ScriptArguments["ScriptArguments component"]
    ScriptArguments -->|"renders"| ArgumentRows["Argument rows"]
    ArgumentRows --> KeyInput["Key input"]
    ArgumentRows --> ValueInput["Value input"]
    ArgumentRows --> DeleteButton["Delete button"]
    ScriptArguments --> AddControls["Add controls"]
    KeyInput --> SharedInput["Shared Input"]
    ValueInput --> SharedInput
    DeleteButton --> SharedButton["Shared Button"]
    AddControls --> SharedButton
    ScriptArguments --> SharedIcons["Shared icons and utility helpers"]
```

### Package Boundary

The component belongs to the shared frontend library rather than to an application-specific page. The frontend application consumes that library through the pinned package edge documented in the repository ecosystem facts:

- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`
- Implementation owner: OpenFrame OSS Library

The library source imports the shared `Input`, `Button`, and `Label` controls, generated lock and add icons, the `cn` class-name helper, and the `randomId` utility. The source link above is the authoritative implementation reference.

## Public API

### `ScriptArgumentsProps`

`ScriptArgumentsProps` defines the component contract:

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `arguments` | `ScriptArgument[]` | Required | Current rows rendered by the component. |
| `onArgumentsChange` | `(args: ScriptArgument[]) => void` | Optional | Receives the complete replacement list after a mutation. If omitted, controls do not mutate parent state. |
| `keyPlaceholder` | `string` | `Enter Key` | Placeholder for each key input. |
| `valuePlaceholder` | `string` | `Enter Value (empty=flag)` | Placeholder for ordinary value inputs. |
| `addButtonLabel` | `string` | `Add Script Argument` | Label for the ordinary-argument button. |
| `addSecretButtonLabel` | `string` | Omitted | When present, enables a second button that appends a secret row. |
| `disabled` | `boolean` | `false` | Disables inputs, buttons, and deletion. |
| `className` | `string` | Omitted | Additional classes applied to the outer container. |
| `titleLabel` | `string` | Required | Label displayed above the key field in the first row. |
| `labelVariant` | `'default' \| 'large'` | `default` | Selects the title label scale. |

`arguments` is intentionally a controlled value. Passing a new array from the parent is the mechanism by which edits become visible on the next render.

### `ScriptArgument`

Each row has the following shape:

| Property | Type | Description |
| --- | --- | --- |
| `id` | `string` | Stable row identity used for rendering, updates, and deletion. |
| `key` | `string` | Argument name or environment-variable name. |
| `value` | `string` | Argument value. An empty string represents a flag-style argument. |
| `secret` | `boolean` | Optional marker for secret rows. It adds a lock icon and password-input behavior. It is meaningful for environment variables. |
| `hasStoredValue` | `boolean` | Optional marker that the server has a secret value but does not return it to the client. It changes the row's masking and key-editing behavior when `secret` is also true. |

A newly added row always starts with an empty key and value. Ordinary rows preserve the historical object shape; `secret` is added only when the secret-add action is used.

## Rendering Model

The component renders an outer vertical flex container. Each argument is displayed as a horizontal row with two flexible columns:

1. The key column contains the title label on the first row and the key input.
2. The value column contains the value input and a delete button.
3. The add-control area follows the rows and wraps buttons when necessary.

Only the first row receives `titleLabel`. This avoids repeating the same heading for every row while still labeling the key column when rows exist.

```mermaid
flowchart LR
    Rows["Argument list"] --> Row["One argument row"]
    Row --> KeyColumn["Key column"]
    Row --> ValueColumn["Value column"]
    KeyColumn --> KeyField["Key field"]
    ValueColumn --> ValueField["Value field"]
    ValueColumn --> Delete["Delete action"]
    Rows --> AddArea["Add area"]
    AddArea --> NormalAdd["Ordinary add"]
    AddArea --> SecretAdd["Optional secret add"]
```

## State and Interaction Flow

The component does not maintain a local argument array. Each event derives a new array from the `arguments` prop and calls `onArgumentsChange`.

```mermaid
sequenceDiagram
    participant User
    participant Component as ScriptArguments
    participant Parent as Parent form
    User->>Component: Edit key or value
    Component->>Component: Map rows and replace matching id
    Component->>Parent: onArgumentsChange(updated rows)
    Parent-->>Component: Render with new arguments
    User->>Component: Add or delete row
    Component->>Component: Append new id or filter matching id
    Component->>Parent: onArgumentsChange(updated rows)
    Parent-->>Component: Render with new arguments
```

### Editing a Key

`handleKeyChange` maps over the current list and replaces only the row whose `id` matches the edited input. All other row objects remain unchanged by reference. Stored secret keys are rendered read-only, so the handler is not normally reachable for those rows through the UI.

### Editing a Value

`handleValueChange` uses the same identifier-based replacement strategy. For a stored secret, entering a value replaces the masked server-side value from the perspective of the pending form state. An empty value continues to mean “keep the stored value” for that row.

### Deleting a Row

`handleDelete` filters out the matching identifier. Deletion is available for ordinary and secret rows, including stored secrets. The delete button is a `type="button"` control so it does not accidentally submit a surrounding form.

### Adding an Ordinary Row

The ordinary add action creates:

```typescript
{
  id: randomId(),
  key: '',
  value: ''
}
```

The new object is appended to the current list. The generated identifier gives React a stable key and allows subsequent edits or deletion to target the new row precisely.

### Adding a Secret Row

The secret add action is rendered only when `addSecretButtonLabel` is supplied. It creates the same empty row and adds `secret: true`:

```typescript
{
  id: randomId(),
  key: '',
  value: '',
  secret: true
}
```

This opt-in API prevents secret-entry controls from appearing in contexts that do not support secret environment variables.

## Secret Handling

Secret handling is the module's most important behavioral distinction.

### Stored Secret Masking

A row is considered a stored secret when both `secret` and `hasStoredValue` are truthy. If that row's `value` is empty, the value input uses the placeholder `**********`. The mask is deliberately a placeholder rather than the input value:

- The parent state remains empty, which means “retain the server-side secret.”
- The mask cannot be mistaken for a value typed by the user.
- Typing a replacement naturally changes `value` and removes the mask.

The mask is styled as primary placeholder text so it visually reads as an existing concealed value rather than an instruction to fill in a field.

### Stored Secret Key Immutability

A stored secret's key input is read-only. The secret is bound to its server-side name; allowing a rename could leave the old name holding the stored secret while the new name has no value. The component supplies a title hint explaining that the user must delete the stored row and add a new one to change its name.

### New Secret Input Behavior

Every row marked `secret` uses:

- `type="password"` for the value field.
- `autoComplete="new-password"` to reduce the chance that a password manager fills a saved login into the field.
- A lock icon and accessible `Secret` label in the key field.

The component does not log, submit, persist, or otherwise expose secret values itself. Consumers should preserve that boundary when handling `onArgumentsChange`.

## Flags and Ordinary Values

An ordinary argument with `value: ''` is intentionally supported. The default value placeholder communicates this with `empty=flag`. The component does not transform the empty string into a boolean or another sentinel; it leaves interpretation to the script-execution or serialization layer.

This distinction allows a consumer to represent both of these cases without additional component-specific state:

- `key: 'verbose', value: ''` for a flag-style argument.
- `key: 'port', value: '3000'` for an argument with an explicit value.

## Dependency Relationships

```mermaid
flowchart TD
    Application["OpenFrame OSS Frontend application"] --> CorePackage["OpenFrame frontend core package"]
    CorePackage --> ScriptArguments["ScriptArguments"]
    ScriptArguments --> Input["Input control"]
    ScriptArguments --> Button["Button control"]
    ScriptArguments --> Label["Label control"]
    ScriptArguments --> RandomId["randomId utility"]
    ScriptArguments --> ClassNames["cn utility"]
    ScriptArguments --> Icons["Lock and add icons"]
```

The dependency graph is intentionally shallow. `ScriptArguments` coordinates form-row behavior but delegates visual controls, class composition, icons, and identifier generation to shared library primitives.

## Usage Pattern

A consuming form should keep the list in its own state and pass an update callback:

```tsx
import { useState } from 'react';
import { ScriptArguments } from '@flamingo-stack/openframe-frontend-core';

export function ScriptForm() {
  const [scriptArguments, setScriptArguments] = useState([
    { id: 'port-row', key: 'port', value: '3000' },
    { id: 'verbose-row', key: 'verbose', value: '' },
  ]);

  return (
    <ScriptArguments
      arguments={scriptArguments}
      onArgumentsChange={setScriptArguments}
      titleLabel="Arguments"
      addSecretButtonLabel="Add Secret"
    />
  );
}
```

The example demonstrates the controlled contract. In production, row identifiers should be stable for persisted rows; newly created rows are assigned by the component through `randomId()`.

## Disabled and Read-Only Behavior

`disabled` is applied to key inputs, value inputs, add buttons, and delete buttons. This makes the component suitable for loading, permission-restricted, or review-only states where no partial interaction should be possible.

Stored secret keys are read-only even when the component itself is not disabled. Their values remain editable so a user can replace the secret, while leaving the value empty preserves the existing server-side value.

## Accessibility and Interaction Details

The component includes several accessible interaction details:

- The first key field receives the supplied title label.
- Secret keys expose a lock icon with the accessible label `Secret`.
- Delete buttons expose the action through `aria-label="Delete argument"`.
- Buttons explicitly use `type="button"` to avoid unintended form submission.
- Stored secret keys expose an explanatory title when renaming is unavailable.
- Password-manager behavior is constrained for secret inputs with `new-password` autocomplete.

Consumers should provide a meaningful `titleLabel` and should preserve the supplied button labels when localization or product-specific terminology is required.

## Invariants and Maintenance Guidance

When changing this module, preserve the following invariants:

1. **Controlled state:** Do not introduce a second authoritative local copy of `arguments` without defining synchronization semantics.
2. **Identifier-based updates:** Continue targeting rows by `id`, not by array index, because rows can be deleted or reordered by consumers.
3. **Secret mask as placeholder:** Never put the secret mask into `value`; doing so could submit the mask as the replacement secret.
4. **Stored secret key binding:** Keep stored secret keys read-only unless the persistence contract changes to support safe renaming.
5. **Optional secret controls:** Keep secret creation opt-in through `addSecretButtonLabel`.
6. **Form-safe buttons:** Preserve `type="button"` on non-submit actions.
7. **Secret input protection:** Avoid changing secret fields back to ordinary text inputs or enabling ordinary password-manager autocomplete.
8. **Delegated styling:** Prefer the shared controls and `cn` helper so the component follows the shared library's design system.

## Testing Considerations

Tests or consuming-form checks should cover:

- Rendering zero, one, and multiple rows.
- Showing `titleLabel` only on the first row.
- Replacing only the matching key or value when an input changes.
- Appending an ordinary row with empty key and value.
- Appending a secret row only when the secret add label is supplied.
- Removing the correct row when duplicate keys exist but identifiers differ.
- Showing the stored-secret mask only for a secret with `hasStoredValue` and an empty value.
- Removing the mask when a replacement value is entered.
- Keeping a stored secret key read-only while allowing its value to change.
- Disabling every mutation control when `disabled` is true.
- Doing nothing when `onArgumentsChange` is omitted.

## Limitations

The component intentionally leaves several policy decisions to its caller:

- It does not reject empty keys or duplicate keys.
- It does not validate shell-specific quoting or argument syntax.
- It does not distinguish environment variables from command-line arguments beyond the optional secret marker.
- It does not serialize flags, values, or secrets for a backend request.
- It does not perform persistence or server-side secret retrieval.
- It does not reorder rows.

These limitations keep Platform Script Arguments reusable across script editors, schedule forms, and other platform surfaces with different validation and submission requirements.
