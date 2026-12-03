# Script Editing

The Script Editing module provides the shared editing and presentation primitives for OpenFrame scripts. It combines a CodeMirror-based source editor, reusable argument and environment-variable rows, and a translation layer between the form model and the GraphQL script model.

The module is located under `apps/web/src/app/(app)/scripts/shared/` and is shared by script creation, script editing, and script-detail surfaces. Its main responsibility is to keep UI-friendly values stable while preserving backend enum semantics, secret handling, platform compatibility, and editor behavior.

## Responsibilities

- Render scripts with syntax highlighting, folding, search, history, bracket matching, and keyboard shortcuts.
- Keep the editor mounted while its shell, read-only state, or external value changes.
- Preserve the bound script's line-ending convention when changes are emitted.
- Present arguments and environment variables consistently, including flags, empty values, truncation, loading states, and secrets.
- Convert between lowercased UI identifiers and generated GraphQL enums.
- Convert form data into create or update payloads.
- Convert a relay or GraphQL script node back into edit-form values.

## Architecture Overview

```mermaid
flowchart TD
    Form["Script Create or Edit Form"] --> Mapper["Script Mappers"]
    Mapper --> GraphQL["GraphQL Script Model"]
    GraphQL --> Mapper
    Mapper --> Form
    Form --> Editor["Script Editor View"]
    Form --> Params["Script Parameter Rows"]
    Editor --> CodeMirror["CodeMirror Editor State"]
    Params --> SharedUI["Shared UI Components"]
    Mapper --> KeyValues["Script Key-Value Utilities"]
    Mapper --> Enums["Generated Schema Enums"]
```

The module is intentionally split into three layers:

1. **Editing surface** — `ScriptEditorView` owns CodeMirror construction and synchronization.
2. **Parameter presentation** — `ScriptParamRows` turns normalized parameter rows into a consistent visual list.
3. **Model translation** — the mapper functions isolate differences between the form's tactical-shaped model and the native GraphQL model.

## Component Inventory

| Component | File | Role |
| --- | --- | --- |
| `ScriptEditorViewProps` | `components/script-editor-view.tsx` | Defines the editor's controlled value, shell, read-only mode, change callback, and readiness callback. |
| `ScriptParamRow` | `components/script-param-rows.tsx` | Describes one display row for an argument or environment variable. |
| `ScriptDetailNode` | `utils/script-mappers.ts` | Describes the script detail shape consumed when an existing script is loaded. |
| `ScriptEnvVarInput` | `utils/script-mappers.ts` | Represents an environment variable sent to the GraphQL write operation. |
| `ScriptWriteInput` | `utils/script-mappers.ts` | Represents the complete create or update payload assembled from form data. |

## Script Editor View

`ScriptEditorView` is a client-side React component that creates one CodeMirror `EditorView` for its lifetime. The editor is created in an effect and destroyed only during component cleanup. Later changes are applied through CodeMirror compartments and transactions rather than by rebuilding the view.

This lifecycle preserves the user's cursor, scroll position, and undo history when the selected shell or editability changes. It also prevents a value that arrives asynchronously from tearing down an editor that was initially mounted with an empty string.

### Editor Configuration

The editor enables the following features:

- Line numbers and a folding gutter.
- Undo and redo history.
- Bracket matching and automatic bracket closing.
- Search at the top of the editor and selection-match highlighting.
- Two-space indentation and tab size.
- Default, history, folding, search, and `Tab` indentation keymaps.
- Horizontal scrolling instead of line wrapping.
- A dark OpenFrame palette with an amber caret and selection accents.
- Syntax highlighting based on Lezer tags and the OpenFrame dark palette.

The editor uses a fixed-height host supplied by the caller. Its scroller owns overflow, while the CodeMirror content padding, line height, line-number gutter, and folding gutter are coordinated with the surrounding placeholder geometry.

### Shell-to-Language Mapping

The internal `languageFor` function selects CodeMirror language support from the script shell identifier.

| Shell identifier | Language support | Notes |
| --- | --- | --- |
| `powershell` | PowerShell legacy stream mode | Supports PowerShell syntax highlighting. |
| `python` | CodeMirror Python support | Uses the official CodeMirror language package. |
| `sql` | CodeMirror SQL support | Uses the official CodeMirror language package. |
| `deno` | JavaScript with TypeScript mode enabled | Deno scripts use JavaScript/TypeScript highlighting. |
| `cmd` | No language extension | Batch scripts remain unhighlighted because no supported official mode is available here. |
| Other values, including `bash`, `shell`, and `nushell` | Shell legacy stream mode | Unknown values intentionally fall back to shell highlighting. |

The shell identifier is case-insensitive. The mapper supplies lowercased identifiers, but the editor also lowercases defensively before selecting a language.

### Controlled Value Synchronization

The editor has two distinct synchronization paths:

1. **User edits** — CodeMirror emits a change through `onChange`.
2. **External pushes** — a changed `value` prop is dispatched into the existing editor state.

An `externalSync` transaction annotation marks programmatic replacements. The update listener ignores transactions carrying that annotation, preventing a value from being echoed back to the parent as if it had been typed by the user.

External replacements also preserve the primary selection. Both the anchor and head are clamped to the new document length so a shorter incoming script cannot create an invalid selection.

```mermaid
sequenceDiagram
    participant Parent as Form State
    participant View as Script Editor View
    participant CM as CodeMirror
    Parent->>View: Pass value and editor props
    View->>CM: Create one editor view
    CM-->>View: User changes document
    View-->>Parent: onChange with serialized text
    Parent->>View: Push updated value
    View->>CM: Dispatch externalSync transaction
    CM-->>View: Document updates without echo
```

### Line Ending Preservation

CodeMirror stores documents with line-feed endings. The editor therefore normalizes incoming text with `toDocText` and restores the original convention with `fromDocText` before calling `onChange`.

The convention is determined by the first line break:

- `\r\n` is preserved as Windows-style CRLF.
- `\n` is preserved as LF.
- A one-line value has no observable line ending, so the previously known convention is retained.
- A lone `\r` is not restored.
- Mixed input is normalized according to its first line break, matching the behavior of the previous editor.

This avoids silently converting Windows-authored PowerShell or command scripts to LF and avoids introducing a carriage return into a shell shebang.

### Read-Only Mode

When `readOnly` is true, the editor applies both `EditorState.readOnly` and `EditorView.editable` with editing disabled. Active-line highlighting is removed in this mode, including the line-number highlight, so the display does not suggest that a non-editable cursor is active.

When editing is enabled, active-line and active-line-gutter highlighting are restored through the same editable compartment.

### Lazy Loading and Readiness

The editor component calls `onReady` after the CodeMirror view has been created. This allows a surrounding placeholder to remain visible until the actual editor exists. The component's comments also document a deliberate bundle boundary: the CodeMirror-heavy implementation is separate from the lighter wrapper so pages can defer the editor code until it is needed.

## Parameter Rows

`ScriptParamRow` is the normalized presentation model used by `ScriptParamRows`:

- `id` supplies the React key.
- `label` is the argument or environment-variable name.
- `value` is the rendered value or semantic marker.
- `muted` renders a value as secondary text.
- `hint` supplies a tooltip, including for values that are not truncated.
- `secret` adds a lock icon and identifies a masked value.

Rows are rendered as leader rows: the flexible divider absorbs available space and keeps the value aligned at the trailing edge. Labels are shrinkable and truncated, which prevents long names from displacing the value column.

### Argument and Environment Conversion

`argsToParamRows` parses serialized argument strings using a space separator. A key without a value becomes a `flag` marker with the hint `Passed as a flag — no value`.

`envPairsToParamRows` accepts normalized `ScriptArgument` pairs. An environment variable without a value becomes an `empty` marker with the hint `Set to an empty value`.

Secrets always take precedence over ordinary values. A secret is displayed as `**********`, accompanied by a lock icon and the hint `Secret — the value is never shown`, even if a value unexpectedly reaches the presentation layer.

```mermaid
flowchart LR
    Args["Serialized Arguments"] --> Parse["Parse Key Values"]
    Env["Environment Pairs"] --> Normalize["Normalize Pair"]
    Parse --> Rows["Script Param Rows"]
    Normalize --> Rows
    Rows --> Flag["Flag Marker"]
    Rows --> Empty["Empty Marker"]
    Rows --> Secret["Masked Secret"]
    Rows --> Value["Ordinary Value"]
```

### Loading and Empty States

The component treats either an active loading scope or the explicit `loading` prop as loading. Loading renders one skeleton leader row because both arguments and environment variables are optional.

When loading is complete and no rows exist, the component renders `emptyText` if one was supplied. Otherwise, it renders no row content. The caller supplies the surrounding panel or card, keeping this component unframed and reusable across the schedule and script-detail views.

## Model Mapping

The mapper module is the boundary between the UI model and the generated schema. It uses generated enum values rather than duplicating backend literals wherever possible.

### Shell Mapping

`SHELL_BY_ID` is derived from the generated `ScriptShell` enum. `shellToEnum` accepts a case-insensitive UI identifier and falls back to `ScriptShell.SHELL` when the identifier is unknown.

`shellToId` performs the reverse conversion by lowercasing the enum or string value. It defaults to the shell enum's default value when the source is nullish.

### Platform Mapping

The UI uses `windows`, `darwin`, and `linux` identifiers. The schema uses `OsType` values, with `MAC_OS` and historical `MACOS` both mapping to `darwin`.

The reverse platform map is derived from the current `OsType` enum. This means the UI only sends platform values currently exposed by the schema. A stale platform value that no longer exists is ignored rather than causing a compile-time or query-variable failure.

```mermaid
flowchart TD
    UiShell["UI Shell Identifier"] --> ShellEnum["ScriptShell Enum"]
    UiPlatform["UI Platform Identifier"] --> OsEnum["OsType Enum"]
    ShellEnum --> GraphQLInput["GraphQL Write Input"]
    OsEnum --> GraphQLInput
    GraphQLNode["GraphQL Script Node"] --> ShellId["UI Shell Identifier"]
    GraphQLNode --> PlatformIds["UI Platform Identifiers"]
```

### Environment Variable Semantics

`ScriptEnvVarInput` distinguishes three important cases:

- A normal variable with a value sends that value.
- A normal variable with an empty string sends an empty value.
- An untouched stored secret sends `null`, meaning keep the server-side secret.

`envVarsToPairs` converts server values into form pairs. Because stored secrets return with a null value, they are represented as an empty form value with `secret: true` and `hasStoredValue: true`. `envVarsToInput` recognizes that combination and sends `null` instead of accidentally clearing the secret.

A newly added secret is different: it has no stored value marker, so its typed value is sent, including an intentionally blank value. Clearing a typed replacement restores the keep-existing-secret behavior only when the pair still represents a stored secret.

The mapper also removes environment-variable entries whose names contain only whitespace before constructing the write payload.

### Form-to-Write Mapping

`formToWriteInput` creates a `ScriptWriteInput` with these transformations:

| Form field | Write field | Transformation |
| --- | --- | --- |
| `name` | `name` | Passed through. |
| `description` | `description` | Passed through. |
| `shell` | `shell` | Converted with `shellToEnum`. |
| `run_as_user` | `privilegeLevel` | `true` becomes `USER`; otherwise `ADMIN`. |
| `script_body` | `scriptBody` | Passed through. |
| `supported_platforms` | `supportedPlatforms` | Converted with `platformsToEnums`. |
| `default_timeout` | `defaultTimeoutSeconds` | Passed through. |
| `args` | `defaultArgs` | Serialized as space-separated key/value strings. |
| `env_vars` | `envVars` | Converted with `envVarsToInput`. |
| `tag_ids` | `tagIds` | Passed through as the replacement tag set. |

`tagIds` has replacement, or PUT-like, semantics: the resulting list represents the complete assigned set rather than only newly selected tags.

### Relay-to-Form Mapping

`relayScriptToForm` creates edit-form values from `ScriptDetailNode`:

- Null descriptions and script bodies become empty strings.
- Missing timeouts use `EDIT_SCRIPT_DEFAULT_VALUES.default_timeout`.
- Default arguments are parsed from serialized strings.
- `run_as_user` is true only for `PrivilegeLevel.USER`.
- Environment variables are converted with `envVarsToPairs`.
- The first tag becomes the legacy `category` value.
- All tag identifiers are retained in `tag_ids`.
- Missing platform and environment-variable collections become empty arrays.

## End-to-End Data Flow

```mermaid
flowchart TD
    Load["Load Script Detail"] --> Relay["relayScriptToForm"]
    Relay --> FormState["Edit Form State"]
    FormState --> EditorValue["script_body"]
    FormState --> ParamValue["args and env_vars"]
    EditorValue --> Editor["Script Editor View"]
    ParamValue --> ParamRows["Script Param Rows"]
    FormSubmit["Submit Form"] --> Write["formToWriteInput"]
    Write --> EnvInput["Secret-Aware Env Inputs"]
    Write --> EnumInput["Generated Enum Values"]
    EnvInput --> Mutation["GraphQL Create or Update"]
    EnumInput --> Mutation
```

The editor is controlled by `script_body`, but it does not own form state. User edits travel through `onChange`, while script records arriving after mount travel through the external synchronization effect. Parameter rows are read-only presentation; edits to arguments and environment variables occur in the form model and are translated at submit time.

## Integration Considerations

### Form Integration

A caller should provide the current `value`, the selected shell identifier, and the current read-only state. It should update its form state from `onChange` and remove or hide the placeholder after `onReady` fires.

The caller should not recreate the editor to apply a shell or permission change. Passing new props allows the existing compartments to reconfigure the language and editability in place.

### Security

Never display raw values for secret environment variables. The parameter-row component masks secrets defensively, while the mapper preserves server-side secrets by sending `null` for untouched stored values. This behavior depends on retaining the `hasStoredValue` marker when a server secret is loaded into the form.

### Compatibility

Shell and platform mappings intentionally tolerate schema evolution. Shell identifiers are resolved case-insensitively, historical `MACOS` is accepted when reading, and platform values are offered for writing only when present in the generated enum.

The editor's `cmd` behavior is an explicit limitation: it has no language extension and therefore displays an unhighlighted document while remaining editable.

## Change-Safety Checklist

When changing this module, verify the following:

- Keep the editor view mounted across prop changes so cursor, scroll, and undo history survive.
- Mark programmatic document replacements with `externalSync` so they do not trigger `onChange`.
- Preserve the line-ending conversion around every document-to-string boundary.
- Clamp selections against CodeMirror's normalized document length after replacements.
- Keep read-only state and active-line styling coordinated.
- Preserve the stored-secret marker from `envVarsToPairs` through form editing.
- Keep enum maps derived from generated values when possible.
- Update both editor geometry and any matching placeholder geometry when changing padding, line height, or gutters.
- Treat `tagIds` as a complete replacement set, not an additive patch.

## Source References

- [`ScriptEditorView`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/components/script-editor-view.tsx)
- [`ScriptParamRows`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/components/script-param-rows.tsx)
- [`Script Mappers`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/scripts/shared/utils/script-mappers.ts)
