# Timezone Select Ui

The Timezone Select Ui module provides the shared timezone picker used by OpenFrame frontend applications. It presents known IANA timezone identifiers through a searchable autocomplete field, formats each option with a human-readable name and its current GMT offset, and reports a selected timezone or an allowed cleared value to the parent form.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs in the repository's `apps/web` application. The source of truth is [`timezone-select.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/timezone-select.tsx).

## Purpose And Scope

Timezone Select Ui centralizes timezone selection so consumers do not need to maintain their own zone lists, offset formatting, loading behavior, or clear-value rules. Its responsibilities are:

- Discover the IANA zones supported by the current JavaScript runtime.
- Preserve an existing value even when the runtime does not report that value in its supported-zone list.
- Convert identifiers such as `Europe/Rome` into labels such as `Europe/Rome (GMT+2)` at render time.
- Provide a searchable selection surface through the shared `Autocomplete` component.
- Integrate with the shared loading scope so the picker can display its loading skeleton consistently with the surrounding page.
- Keep the field controlled: the parent owns the selected value and receives changes through `onChange`.

The module is a UI control and does not persist timezone preferences, call a server, or convert timestamps itself.

## Architecture Overview

Timezone Select Ui is a thin orchestration layer around runtime internationalization and shared UI primitives.

```mermaid
flowchart LR
    Consumer["Form Or Meeting Scheduler"] -->|"value and callbacks"| TimezoneSelect["TimezoneSelect"]
    TimezoneSelect -->|"reads page loading state"| LoadingScope["useLoadingScope"]
    TimezoneSelect -->|"builds options"| Options["timezoneOptions"]
    Options -->|"formats each option"| Label["timezoneLabel"]
    Label -->|"reads current offset"| IntlApi["JavaScript Intl.DateTimeFormat"]
    TimezoneSelect -->|"renders options and events"| Autocomplete["Autocomplete"]
```

### Component Boundaries

| Component or function | Responsibility | State ownership |
| --- | --- | --- |
| `TimezoneSelect` | Coordinates loading, option creation, controlled value handling, and clear behavior | Parent owns the selected timezone; the component owns no selection state |
| `timezoneOptions` | Discovers runtime-supported zones and maps them to `{ value, label }` options | Stateless calculation |
| `timezoneLabel` | Produces a readable zone label with the runtime's current short GMT offset | Stateless calculation |
| `Autocomplete` | Supplies the searchable field and option-selection interaction | Internal interaction state is delegated to the shared primitive |
| `useLoadingScope` | Exposes the surrounding page or form loading state | Loading state is provided by the shared UI context |

The shared primitives are imported from the same frontend-core UI library as the module implementation. Their detailed behavior should be treated as library behavior rather than duplicated inside this module.

## Public API

### `TimezoneSelect`

`TimezoneSelect` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string \| null` | Required | The chosen IANA timezone. An empty string is normalized to no selected value before it reaches `Autocomplete`. |
| `onChange` | `(timezone: string \| null) => void` | Required | Receives the selected IANA identifier, or `null` when the field is cleared and clearing is enabled. |
| `disabled` | `boolean` | `undefined` | Disables interaction when true. |
| `clearable` | `boolean` | `false` | Allows the current selection to be emptied. Without it, clearing is ignored and the control remains selected until another zone replaces it. |
| `placeholder` | `string` | `Search timezone…` | Placeholder displayed by the autocomplete field. |
| `className` | `string` | `undefined` | Class name forwarded to the autocomplete field. |
| `loading` | `boolean` | `false` | Indicates that the zone is being resolved or read and requests the autocomplete loading presentation. |

The component is controlled. A consumer should update `value` in response to `onChange`; the picker does not maintain a separate selected-zone state.

### `timezoneOptions`

```typescript
function timezoneOptions(
  current?: string | null,
): { value: string; label: string }[]
```

The function attempts to call `Intl.supportedValuesOf('timeZone')` when the runtime provides it. The property is accessed through a runtime-guarded type because older TypeScript library targets may not declare the ES2022 API.

Its behavior is:

1. Start with an empty zone list.
2. Read the runtime's supported IANA zones when `supportedValuesOf` exists.
3. Fall back to an empty list when the API is unavailable or throws.
4. Prepend `current` when it is non-empty and absent from the discovered list.
5. Map every identifier to an object with the identifier as `value` and `timezoneLabel(identifier)` as `label`.

Preserving `current` is important for compatibility. A value loaded from persisted data remains visible and selectable even if the browser's runtime has a narrower or different supported-zone catalog.

### `timezoneLabel`

```typescript
function timezoneLabel(timezone: string): string
```

The function replaces underscores with spaces for display, then asks `Intl.DateTimeFormat` for the `shortOffset` timezone name using the current date. When an offset is available, the result has the form `Zone Name (GMT Offset)`. If internationalization rejects the identifier or formatting fails, the function returns the normalized name without an offset.

For example, an identifier such as `America/New_York` is displayed with a readable name and the offset currently reported by the runtime. Because the offset is calculated for the current date, it reflects daylight-saving changes when applicable; it is not a historical or future offset calculation for an arbitrary timestamp.

## Selection And Clearing Flow

```mermaid
flowchart TD
    Start["Parent supplies value"] --> Build["Memoize timezoneOptions(value)"]
    Build --> Render["Render Autocomplete with options"]
    Render --> UserAction{{"User selects or clears"}}
    UserAction -->|"Zone selected"| Selected["Autocomplete returns zone identifier"]
    UserAction -->|"Cleared and clearable"| Cleared["Autocomplete returns empty value"]
    UserAction -->|"Cleared and not clearable"| Ignored["TimezoneSelect ignores the clear"]
    Selected --> Notify["Call onChange(zone)"]
    Cleared --> NotifyNull["Call onChange(null)"]
    Notify --> ParentUpdate["Parent updates value"]
    NotifyNull --> ParentUpdate
    ParentUpdate --> Build
```

The `onChange` adapter deliberately applies the clearability policy at the module boundary:

- A truthy timezone is always forwarded.
- An empty result is forwarded as `null` only when `clearable` is true.
- An empty result is ignored when `clearable` is false.

This means a required timezone field can use the same control as an optional field without implementing separate event filtering.

## Loading Behavior

The effective loading state is the logical OR of the local `loading` prop and the surrounding `useLoadingScope()` result. Either source is sufficient to set `Autocomplete`'s `fieldLoading` prop.

```mermaid
flowchart TD
    LocalLoading["loading prop"] --> LoadingDecision{{"Either source loading?"}}
    ScopeLoading["useLoadingScope()"] --> LoadingDecision
    LoadingDecision -->|"Yes"| Skeleton["Autocomplete field loading presentation"]
    LoadingDecision -->|"No"| Interactive["Normal searchable field"]
```

This design supports two common situations:

- A form explicitly knows that its persisted timezone is still being resolved and passes `loading`.
- A page-level loading scope already represents the pending state, so the consumer does not need to thread that state through every field.

The loading state affects presentation. It does not change the selected value or the generated option contract.

## Option Generation And Runtime Compatibility

The option catalog is intentionally runtime-derived rather than hard-coded. This allows the control to use the IANA data available in the browser or JavaScript runtime hosting the application.

### Supported Values API

When available, `Intl.supportedValuesOf('timeZone')` supplies the zone identifiers. The implementation guards both availability and invocation because:

- Older runtimes may not implement the method.
- Older TypeScript library targets may not include its declaration.
- Internationalization support can still fail at runtime.

If discovery is unavailable, the result contains no discovered zones unless a non-empty `current` value is supplied. In that case, the current value is inserted as the only guaranteed option.

### Current Value Preservation

The current value is compared by exact identifier. If it is missing from the discovered list, it is prepended before labels are generated. This avoids rendering a controlled value that has no corresponding option and protects values originating from older runtime catalogs or external persisted configuration.

### Offset Formatting

`timezoneLabel` uses `Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' })` and extracts the `timeZoneName` part. Formatting is best-effort: an exception produces the normalized identifier without an offset rather than breaking option generation.

## Data Flow And Memoization

```mermaid
sequenceDiagram
    participant Parent as Consumer
    participant Picker as TimezoneSelect
    participant Options as timezoneOptions
    participant Intl as Intl Runtime
    participant Auto as Autocomplete

    Parent->>Picker: value, onChange, loading props
    Picker->>Picker: read useLoadingScope()
    Picker->>Options: compute when value changes
    Options->>Intl: discover zones and format offsets
    Intl-->>Options: supported identifiers and offset parts
    Options-->>Picker: value and label options
    Picker->>Auto: value, options, loading, and clear policy
    Auto-->>Picker: selected identifier or empty result
    Picker-->>Parent: onChange(identifier or null)
```

`TimezoneSelect` memoizes the generated options with `value` as its dependency. As a result, the catalog and labels are recomputed when the controlled value changes, including when a previously absent current value must be inserted. Changes to unrelated props such as `disabled` or `className` do not trigger option regeneration within the component.

## Integration Guidance

Use the component when a form stores an IANA timezone identifier and the user must select from known zones. A typical controlled integration has the following shape:

```tsx
<TimezoneSelect
  value={timezone}
  onChange={setTimezone}
  clearable={false}
  loading={isLoadingTimezone}
/>
```

Recommended integration practices:

- Store the option `value`, not the display label. The value is the IANA identifier suitable for persistence and downstream date-time APIs.
- Keep the parent state synchronized with `onChange` because the picker is controlled.
- Set `clearable` according to the field's domain requirement rather than relying on a consumer-side empty-string convention.
- Pass a resolved persisted value even when it is not in the local runtime catalog; `timezoneOptions` preserves it.
- Use `loading` when the value is not yet resolved, or rely on the surrounding loading scope when that scope already covers the form.
- Treat the displayed GMT offset as informational and current-time-dependent, not as a replacement for the stored IANA identifier.

## Process Invariants

The module maintains the following invariants:

1. Every generated option has a stable IANA identifier in `value` and a display string in `label`.
2. A non-empty controlled value is represented in the options, even when runtime discovery does not return it.
3. The parent is the source of truth for selection.
4. Clearing never emits `null` unless `clearable` is enabled.
5. A formatting or supported-zone discovery failure degrades to a usable label or an empty catalog rather than throwing from normal option generation.
6. Loading from either the local prop or the shared scope produces the same field-loading presentation.

## Failure Modes And Edge Cases

| Situation | Result |
| --- | --- |
| Runtime supports `Intl.supportedValuesOf` | All runtime-reported IANA zones are offered. |
| Runtime lacks `Intl.supportedValuesOf` | The catalog starts empty; a supplied current value is still retained. |
| Current value is not runtime-reported | It is prepended to the options. |
| `Intl.DateTimeFormat` rejects a zone | The label falls back to the identifier with underscores replaced by spaces. |
| User clears a non-clearable field | The empty result is ignored and the parent is not notified. |
| User clears a clearable field | The parent receives `null`. |
| `value` is an empty string | `Autocomplete` receives `null`; no current option is inserted. |
| Local loading or scope loading is active | The autocomplete receives `fieldLoading: true`. |

## Testing Considerations

Tests for this module should focus on observable contracts rather than implementation details of the shared autocomplete primitive:

- Verify that `timezoneLabel` replaces underscores and includes an offset when formatting succeeds.
- Verify that invalid or unsupported identifiers fall back to a normalized label.
- Verify that `timezoneOptions` returns mapped `{ value, label }` objects.
- Verify that a non-empty current value is preserved when runtime discovery omits it.
- Verify that a clear event is suppressed when `clearable` is false and translated to `null` when it is true.
- Verify that the explicit `loading` prop and loading scope independently activate the loading presentation.
- Verify that changing the controlled value causes options to be regenerated so the new value is represented.

The module itself has no network, storage, or server-side persistence boundary, so those concerns belong to the consuming form or application layer.

## Dependency Summary

```mermaid
flowchart TD
    App["OpenFrame Frontend Application"] --> Package["openframe frontend core artifact"]
    Package --> Module["Timezone Select Ui"]
    Module --> Autocomplete["Autocomplete primitive"]
    Module --> Loading["Loading scope hook"]
    Module --> Intl["JavaScript Intl APIs"]
    Module --> Consumer["Controlled form state"]
```

The module is delivered as part of the frontend-core library consumed by this repository. Its only direct runtime facilities shown in the implementation are React's `useMemo`, the shared `Autocomplete` component, the shared loading-scope hook, and the platform `Intl` APIs. The source file and exact library implementation are available in the linked OpenFrame OSS Library source above.
