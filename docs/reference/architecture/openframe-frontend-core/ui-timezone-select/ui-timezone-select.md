# Ui Timezone Select

The Ui Timezone Select module provides a controlled, searchable picker for IANA time zone identifiers. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend applications. The picker presents readable zone names with the runtime's current GMT offset, preserves an externally supplied zone when the runtime does not enumerate it, and integrates with the shared loading-scope and autocomplete primitives.

The implementation is defined in [`timezone-select.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/timezone-select.tsx).

## Purpose And Scope

Ui Timezone Select addresses three related concerns:

- **Presentation:** It converts an IANA identifier such as `Europe/Rome` into a readable label such as `Europe/Rome (GMT+2)` when the runtime can resolve the zone and offset.
- **Option generation:** It obtains the runtime's supported IANA zones through `Intl.supportedValuesOf('timeZone')` when available.
- **Selection behavior:** It exposes a controlled, single-value field that can optionally be cleared and that never accepts arbitrary typed text as the selected value.

The component does not persist a time zone, call an API, or perform server-side validation. Its consumer owns the selected value and decides how that value is stored or submitted.

## Position In The Frontend

The frontend consumes Ui Timezone Select through the shared OpenFrame frontend core library. At runtime, the module composes two library-level primitives:

- `Autocomplete` renders the searchable single-select field and its option list.
- `useLoadingScope` supplies page or form loading state so the field can render its loading skeleton consistently.

```mermaid
flowchart LR
    App["OpenFrame application"] --> Core["OpenFrame frontend core"]
    Core --> Select["TimezoneSelect"]
    Select --> Auto["Autocomplete"]
    Select --> Scope["useLoadingScope"]
    Select --> Intl["Browser Intl runtime"]
    Select --> Consumer["Controlled form state"]
    Consumer --> Select
```

The module is therefore a presentational form control rather than an independent feature workflow. A scheduler or another form supplies `value` and `onChange`; Ui Timezone Select supplies the normalized option list and selection UI.

## Architecture Overview

The module has four functional layers:

1. **Label formatting:** `timezoneLabel` formats one identifier and obtains the current short offset from `Intl.DateTimeFormat`.
2. **Option construction:** `timezoneOptions` discovers supported zones, preserves an unknown current value when necessary, and maps identifiers to autocomplete options.
3. **Loading coordination:** `TimezoneSelect` combines the explicit `loading` prop with `useLoadingScope()`.
4. **UI composition:** `TimezoneSelect` passes the resulting options and behavior to `Autocomplete`.

```mermaid
flowchart TD
    Input["Current IANA value"] --> Options["timezoneOptions"]
    Options --> Discover["Discover runtime time zones"]
    Discover --> Preserve["Preserve current value if absent"]
    Preserve --> Label["timezoneLabel for each zone"]
    Label --> Items["value and label options"]
    Items --> Auto["Autocomplete"]
    Loading["Explicit loading or loading scope"] --> Field["fieldLoading"]
    Field --> Auto
    Auto --> Change["Selected value or clear"]
    Change --> Callback["onChange"]
```

## Core Components

### `TimezoneSelect`

`TimezoneSelect` is the public React component. It is a client component and uses a controlled value model:

- `value` is the selected IANA zone, or `null` when there is no selection.
- `onChange` receives the selected zone or `null` after a permitted clear.
- The options are regenerated when `value` changes.
- The current value is passed to the autocomplete as `value || null`, so an empty string is treated as no selection.
- The field is single-select; the underlying autocomplete receives one scalar value rather than an array.

The component defaults to a non-clearable field and to the placeholder `Search timezone…`. It displays `No matching timezone` when filtering produces no options.

### `TimezoneSelectProps`

The public props are:

```typescript
interface TimezoneSelectProps {
  value: string | null;
  onChange: (timezone: string | null) => void;
  disabled?: boolean;
  clearable?: boolean;
  placeholder?: string;
  className?: string;
  loading?: boolean;
}
```

Behavioral meaning:

| Prop | Default | Behavior |
| --- | --- | --- |
| `value` | Required | Controlled IANA zone; an empty string is displayed as no selection. |
| `onChange` | Required | Receives a selected zone, or `null` when clearing is enabled and the field is cleared. |
| `disabled` | `false` | Disables interaction through `Autocomplete`. |
| `clearable` | `false` | Enables clearing and allows the clear action to emit `null`. |
| `placeholder` | `Search timezone…` | Placeholder displayed when no zone is selected. |
| `className` | `undefined` | Styling hook forwarded to `Autocomplete`. |
| `loading` | `false` | Marks the field as loading in addition to any surrounding loading scope. |

### `timezoneLabel`

`timezoneLabel(tz)` creates a human-readable label for one zone:

1. It replaces underscores in the identifier with spaces for display.
2. It asks `Intl.DateTimeFormat` for the zone's `shortOffset` name using the current date.
3. It appends the returned offset in parentheses when one is available.
4. It falls back to the normalized zone name if formatting fails or produces no offset.

For example, a runtime may render `America/New_York` as `America/New York (GMT-5)`. The exact offset is runtime- and date-dependent because the formatter uses the current date and therefore reflects the active daylight-saving offset when applicable.

The function does not change the submitted value. The identifier remains the original IANA string, including underscores.

### `timezoneOptions`

`timezoneOptions(current)` returns objects shaped for the single-value autocomplete:

```typescript
function timezoneOptions(
  current?: string | null,
): { value: string; label: string }[];
```

The function attempts to call `Intl.supportedValuesOf('timeZone')`. Because older JavaScript library targets may not type this ES2022 API, the implementation uses a runtime-guarded extension of `Intl` rather than assuming the method exists.

If the method is unavailable or throws, option discovery produces an empty list. If `current` is non-empty and is not present in the discovered list, the current value is prepended before labels are generated. This preserves a previously stored or externally supplied value instead of silently hiding it.

## Selection And Clearing Flow

Ui Timezone Select intentionally separates the autocomplete's nullable callback from the public clearability policy. The callback receives a selected string when a zone is chosen. A nullish autocomplete result is forwarded only when `clearable` is true.

```mermaid
sequenceDiagram
    participant User as User
    participant Select as TimezoneSelect
    participant Auto as Autocomplete
    participant Consumer as Form state
    User->>Auto: Search and choose a zone
    Auto->>Select: onChange(zone)
    Select->>Consumer: onChange(zone)
    Consumer-->>Select: Render controlled value
    User->>Auto: Clear field when enabled
    Auto->>Select: onChange(null)
    alt clearable is true
        Select->>Consumer: onChange(null)
        Consumer-->>Select: Render no selection
    else clearable is false
        Select-->>Auto: Keep the existing selection
    end
```

The `if (tz || clearable)` guard has two consequences:

- A truthy selected zone is always emitted, regardless of `clearable`.
- A cleared or empty result is ignored when `clearable` is false, so a set field can be replaced but not emptied.

`showClearAll` is set to the same `clearable` value, keeping the visible clear affordance aligned with callback behavior.

## Loading Behavior

The effective loading state is the logical OR of the component prop and the nearest loading scope:

```typescript
const loading = useLoadingScope() || loadingProp;
```

That state is passed to `Autocomplete` as `fieldLoading`. The module does not manage an asynchronous request or maintain a separate loading state. It only communicates that the zone is being resolved, read, or otherwise covered by a loading scope.

```mermaid
flowchart TD
    Explicit["loading prop"] --> Combine["Logical OR"]
    Context["useLoadingScope()"] --> Combine
    Combine --> FieldLoading["Autocomplete fieldLoading"]
    FieldLoading --> Skeleton["Autocomplete field skeleton"]
```

The loading state does not prevent option generation by itself. Consumers that need to prevent interaction should also use `disabled` or rely on the behavior supplied by `Autocomplete` while `fieldLoading` is active.

## Data And Runtime Dependencies

Ui Timezone Select has no network or persistence dependencies. Its runtime data sources are local:

| Dependency | Role | Failure handling |
| --- | --- | --- |
| `Intl.supportedValuesOf` | Enumerates IANA zones known by the runtime. | Missing or throwing method yields an empty discovered list. |
| `Intl.DateTimeFormat` | Produces the current short GMT offset for a zone. | Formatting errors fall back to the normalized zone name. |
| `useLoadingScope` | Reads inherited loading state. | The hook returns the loading-scope boolean exposed by the shared context. |
| `Autocomplete` | Renders search, selection, disabled, loading, and clear UI. | Ui Timezone Select forwards the relevant state and options. |

The frontend application consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package reference recorded for this repository: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Data Flow And Invariants

```mermaid
flowchart LR
    Zone["IANA zone string"] --> Value["Option value"]
    Zone --> Normalize["Replace underscore for display"]
    Zone --> Offset["Resolve short GMT offset"]
    Normalize --> Label["Option label"]
    Offset --> Label
    Value --> Option["Autocomplete option"]
    Label --> Option
    Option --> Selected["Controlled selection"]
    Selected --> Submit["Consumer storage or submission"]
```

Important invariants are:

- The option `value` remains an IANA identifier; only the label is humanized.
- Labels are generated from the current runtime date, so offsets can change across daylight-saving transitions.
- A current value outside the runtime's enumerated list is retained as an option.
- The component does not parse or transform a selected value before calling `onChange`.
- Clearing is opt-in through `clearable`.
- A changed `value` causes the memoized option list to be rebuilt, ensuring an externally supplied current value can be inserted when needed.

## Usage Pattern

A consumer should treat the component as a controlled field and store the IANA identifier, not the display label:

```tsx
<TimezoneSelect
  value={timezone}
  onChange={setTimezone}
  clearable
  disabled={isSaving}
  loading={isResolvingTimezone}
/>
```

For a required time zone, omit `clearable` or set it to `false`. For an optional time zone, set `clearable` to `true` and handle the `null` callback in the owning form.

When submitting data, use the controlled value directly:

```typescript
function handleTimezoneChange(nextTimezone: string | null) {
  setFormValues(current => ({
    ...current,
    timezone: nextTimezone,
  }));
}
```

The examples show the public contract only. Validation, persistence, and server submission remain responsibilities of the consuming form.

## Accessibility And Interaction Considerations

The module delegates input semantics, filtering, keyboard interaction, option rendering, loading presentation, and clear affordances to `Autocomplete`. Consumers should therefore provide the surrounding field label and validation messaging through the autocomplete or form conventions used by the host application.

Because the displayed labels include both a zone name and a live offset, users can search by the readable zone text. The selected value remains stable even when the offset portion of its label changes due to daylight-saving rules.

## Edge Cases And Troubleshooting

### Empty Option List

If the runtime does not provide `Intl.supportedValuesOf`, or if enumeration throws, `timezoneOptions` returns no discovered zones. The autocomplete will consequently use its `No matching timezone` empty-state text unless a non-empty current value is supplied, in which case that current value is still included.

### Unknown Current Zone

A current value that is not reported by the runtime is prepended to the option list. This is important for values read from existing data or produced by a different runtime. The module does not reject or rewrite the value; broader IANA validation belongs to the consuming application or backend.

### Invalid Zone During Labeling

`timezoneLabel` catches `Intl.DateTimeFormat` failures and returns the zone name with underscores replaced by spaces. This keeps option construction resilient even when a supplied current value cannot be resolved by the browser's time-zone data.

### Offset Differences

The offset in a label is calculated using `new Date()`, not a fixed reference date. Two clients can therefore display different offsets for the same zone if their time-zone data differs, or if the date crosses a daylight-saving boundary. Code should persist and compare the IANA `value`, never the rendered `label`.

### Clearing A Required Field

A clear event from `Autocomplete` is ignored when `clearable` is false. If a required form must react to an attempted clear, that policy should be implemented around the field rather than inferred from an `onChange(null)` event that will not be emitted.

## Testing And Maintenance Guidance

Tests or reviews of this module should cover:

- Label formatting for identifiers containing underscores.
- A valid zone with an offset returned by `Intl.DateTimeFormat`.
- Formatter failure and the readable-name fallback.
- Runtime absence of `Intl.supportedValuesOf`.
- Preservation of a current value missing from the runtime's supported-zone list.
- Rebuilding options when the controlled `value` changes.
- Emission of selected zones in both clearable and non-clearable modes.
- Suppression of `null` when clearing is disabled.
- Combination of explicit loading and loading-scope loading.
- Forwarding of `disabled`, `placeholder`, and `className` to `Autocomplete`.

When modifying this module, preserve the distinction between identifiers and labels. A display-oriented change should normally affect `timezoneLabel`; a data-source or compatibility change should normally affect `timezoneOptions`; selection policy belongs in `TimezoneSelect`.

## Summary

Ui Timezone Select is a small but central boundary between browser internationalization data and application forms. It discovers the zones available to the runtime, gives each zone a readable live-offset label, retains externally supplied values, and exposes a controlled selection contract. Its only stateful concerns are the controlled value and inherited loading state; persistence, validation, and business workflow remain outside the module.
