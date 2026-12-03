# Chat Mingo Chat Day Groups

The Chat Mingo Chat Day Groups module provides the date-normalization and grouping layer for Mingo conversation lists. It converts dialog timestamps into reliable millisecond values, assigns dialogs to viewer-local calendar-day buckets, and returns stable group metadata suitable for rendering chat history sections.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed at runtime by this repository's web application.

## Module Responsibilities

The Chat Mingo Chat Day Groups module has three responsibilities:

- Normalize a dialog's optional timestamp with `dialogTimestamp`.
- Describe a rendered group with the `DialogDayGroup` interface.
- Partition dialogs into `Today`, `Yesterday`, earlier local calendar days, and an `Older` bucket for dialogs without a usable timestamp.

It is deliberately presentation-oriented: it does not fetch dialogs, sort the input, mutate dialog objects, or render user-interface elements.

## Architecture Overview

The module sits between the dialog-list data model and the Mingo history presentation layer. The host supplies dialogs and, optionally, a reference time. The module returns groups while preserving the host list's ordering.

```mermaid
flowchart LR
    DialogSource["Mingo dialog list"] --> Grouping["groupDialogsByDay"]
    Grouping --> Timestamp["dialogTimestamp"]
    Grouping --> DayLabel["chatDayLabel"]
    Grouping --> Groups["DialogDayGroup array"]
    Groups --> History["Mingo history or archive presentation"]
```

The implementation is part of the library source file [`mingo-chat-day-groups.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/mingo-chat-day-groups.ts). The source file imports `DialogItem` from the library's chat component types and `chatDayLabel` from the library's chat date-label utility.

## Public Components

### `dialogTimestamp`

`dialogTimestamp` accepts an object containing a `timestamp` property and returns either a numeric Unix timestamp in milliseconds or `null`.

Supported timestamp inputs are:

- A non-empty string parseable by `Date.parse`.
- A `Date` object with a valid time value.
- A missing, empty, or invalid value, which produces `null`.

The function does not throw for an absent or unparseable timestamp. This makes it the normalization boundary used by `groupDialogsByDay`.

### `DialogDayGroup`

`DialogDayGroup` is the result shape for one date bucket:

| Property | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | Stable bucket identity. Values are `today`, `yesterday`, `day-<local midnight milliseconds>`, or `undated`. |
| `label` | `string` | Human-readable heading such as `Today`, `Yesterday`, `9 Oct`, `Oct 9`, or `Older`. |
| `items` | `DialogItem[]` | Dialogs assigned to the bucket, in their original input order. |

The day key uses the local midnight timestamp rather than a formatted label. This prevents two different calendar days from colliding when labels vary by locale.

### `groupDialogsByDay`

`groupDialogsByDay` accepts a read-only array of `DialogItem` values and an optional `now` date. If `now` is omitted, the current date and time is used.

```typescript
function groupDialogsByDay(
  dialogs: ReadonlyArray<DialogItem>,
  now?: Date,
): DialogDayGroup[]
```

The optional `now` argument is important for deterministic rendering and tests. Passing a fixed date makes the boundaries for `Today`, `Yesterday`, and the current year explicit.

## Grouping Semantics

### Viewer-Local Calendar Days

The grouping boundaries are computed with JavaScript local-date arithmetic:

1. `startOfToday` is local midnight for `now`.
2. `startOfYesterday` is local midnight for the preceding local calendar day.
3. Older dated dialogs use the local midnight of the dialog's date as their key.

This is calendar arithmetic, not a fixed 24-hour subtraction. Consequently, daylight-saving-time transitions do not change the meaning of a calendar day.

```mermaid
flowchart TD
    Input["Dialog"] --> Normalize["Normalize timestamp"]
    Normalize --> Valid{{"Valid time?"}}
    Valid -->|"No"| Undated["Append to undated items"]
    Valid -->|"Yes"| Today{{"Time is at or after local today?"}}
    Today -->|"Yes"| TodayGroup["today, Today"]
    Today -->|"No"| Yesterday{{"Time is at or after local yesterday?"}}
    Yesterday -->|"Yes"| YesterdayGroup["yesterday, Yesterday"]
    Yesterday -->|"No"| Earlier["Use local midnight day key and formatted label"]
    TodayGroup --> Preserve["Append in input order"]
    YesterdayGroup --> Preserve
    Earlier --> Preserve
    Undated --> Older["Append as undated, Older"]
    Preserve --> Output["Return ordered groups"]
    Older --> Output
```

### Today

A dialog belongs to `today` when its normalized timestamp is greater than or equal to the local midnight at the start of `now`.

This includes future timestamps. The implementation intentionally treats any future time as part of `Today`, rather than creating a separate future bucket.

### Yesterday

A dialog belongs to `yesterday` when it is before today's local midnight but at or after yesterday's local midnight.

### Earlier Dated Dialogs

For a dialog before yesterday, the module creates a key in the form `day-<local midnight milliseconds>`. Its label is delegated to `chatDayLabel`, which formats the date for the viewer's locale and includes the year when the dialog is from a different year than `now`.

The label may be locale-sensitive. The key is the stable value intended for identity and list reconciliation.

### Undated Dialogs

Dialogs with a missing, empty, invalid, or otherwise unparseable timestamp are collected separately. If at least one exists, the module appends one final group:

- `key`: `undated`
- `label`: `Older`
- `items`: all undated dialogs in input order

Undated dialogs are not interleaved with dated groups because their chronological position cannot be established.

## Ordering And Stability

The module preserves two kinds of ordering:

- **Group order:** groups appear in the order their date bucket is first encountered in the input array.
- **Item order:** dialogs inside each group remain in the order supplied by the host.

This means the function does not independently enforce newest-first ordering. If the host provides dialogs newest first, the resulting groups and rows remain newest-first within that input order. If a day is encountered later than another day, the function does not move it ahead based on date.

The `undated` group is the only group added after iteration, so it always closes the result when undated dialogs are present.

```mermaid
flowchart LR
    First["First dialog for a day"] --> Create["Create group and append to map order"]
    Repeat["Later dialog for same day"] --> Existing["Find existing group"]
    Existing --> Append["Append item without reordering"]
    Create --> Result["Map values become result"]
    Append --> Result
    Missing["Dialogs without usable time"] --> Final["Append undated group last"]
    Result --> Final
```

## Processing Flow

For each dialog, `groupDialogsByDay` performs the following steps:

1. Call `dialogTimestamp` with the dialog.
2. If normalization returns `null`, append the dialog to the temporary undated list.
3. Otherwise compare the timestamp with the local today and yesterday boundaries.
4. Select a predefined bucket for today or yesterday, or derive an earlier-day key from local midnight.
5. Create the bucket on first encounter or append to its existing `items` array.
6. Convert the map values to the result array.
7. Append the `undated` group when the temporary list is non-empty.

```mermaid
sequenceDiagram
    participant Host as Host list
    participant Group as groupDialogsByDay
    participant Time as dialogTimestamp
    participant Label as chatDayLabel
    Host->>Group: Provide dialogs and optional now
    Group->>Group: Compute local today and yesterday boundaries
    loop Each dialog in input order
        Group->>Time: Normalize timestamp
        alt Timestamp is missing or invalid
            Time-->>Group: null
            Group->>Group: Store in undated list
        else Timestamp is valid
            Time-->>Group: Millisecond timestamp
            Group->>Group: Select today, yesterday, or day key
            opt Earlier dated dialog
                Group->>Label: Format local day label
                Label-->>Group: Locale-aware label
            end
            Group->>Group: Create or append group
        end
    end
    Group-->>Host: Return ordered day groups
```

## Data And Dependency Boundaries

### Input Boundary

The module depends on the `DialogItem` type from the shared chat component types. This module only requires the dialog's `timestamp` field for grouping. Other dialog fields are carried through unchanged in the returned `items` arrays.

### Date Formatting Boundary

`groupDialogsByDay` owns bucket selection and stable keys. `chatDayLabel` owns the human-readable label for earlier dated groups. This separation allows labels to follow viewer locale and date-formatting policy without changing group identity.

### Rendering Boundary

No React component, DOM operation, navigation action, network request, or state store is present in this module. A consuming history or archive view is responsible for rendering group headings and dialog rows.

## Example Behavior

The following example uses an explicit reference time to make the result deterministic:

```typescript
const now = new Date('2025-10-10T15:00:00')

const groups = groupDialogsByDay(dialogs, now)
```

With dialogs supplied in newest-first order, the result can contain groups such as:

```text
Today       -> dialogs from 10 Oct 2025, including future times
Yesterday   -> dialogs from 9 Oct 2025
8 Oct       -> dialogs from 8 Oct 2025
Older       -> dialogs with no usable timestamp
```

The exact earlier-day label depends on the viewer's locale. The corresponding dated group key is derived from that day's local midnight, not from the display text.

## Edge Cases And Maintenance Notes

- An empty input array returns an empty group array.
- A missing or falsy timestamp is treated as undated.
- An invalid date string or invalid `Date` object is treated as undated.
- A timestamp exactly at today's local midnight belongs to `Today`.
- A timestamp exactly at yesterday's local midnight belongs to `Yesterday`.
- Future timestamps belong to `Today`.
- Daylight-saving transitions are handled through local calendar construction rather than subtracting a fixed number of milliseconds.
- The function does not sort dialogs or groups, so callers should establish the desired source ordering before grouping.
- The `chatDayLabel` fallback uses an empty string only if the earlier-day formatter unexpectedly returns `null`; normal valid timestamps receive a formatted label.

## Testing Guidance

Tests should pass a fixed `now` value and cover:

- Empty input.
- A valid timestamp represented as a string.
- A valid timestamp represented as a `Date`.
- Missing and invalid timestamps.
- Today, yesterday, and an earlier date.
- A future timestamp.
- Midnight boundary values.
- Multiple dialogs in one day to verify item order.
- Multiple days encountered in a non-chronological input order to verify group-order preservation.
- Dates across a daylight-saving-time transition where the runtime's local timezone observes DST.
- A date from a prior year to verify year inclusion in the display label.

## Integration Summary

The Chat Mingo Chat Day Groups module is a small, pure transformation layer used to make conversation history easier to scan. Its key design choices are local calendar-day semantics, stable machine-readable group keys, locale-aware labels, preservation of host ordering, and safe handling of incomplete dialog metadata.

For source-level changes, update the shared library implementation linked above and verify the consuming Mingo history and archive surfaces with deterministic date-based tests.
