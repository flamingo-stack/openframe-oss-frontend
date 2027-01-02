# Chat Mingo Chat Day Groups

The Chat Mingo Chat Day Groups module provides the date-bucketing logic used to present Mingo conversation dialogs in history-oriented lists. It converts optional dialog timestamps into comparable millisecond values, classifies dialogs against the viewer's local calendar day, and returns stable groups such as **Today**, **Yesterday**, an earlier calendar date, or **Older** for dialogs without usable timestamps.

The module is a small, pure transformation layer from the OpenFrame frontend core library. It does not fetch dialogs, mutate dialog records, render UI, or persist grouping state.

## Module Location and Ownership

The implementation is supplied by the OpenFrame OSS Library and consumed at runtime by this repository's web application through the `@flamingo-stack/openframe-frontend-core` artifact.

- **Source file:** `openframe-frontend-core/src/components/chat/mingo-chat-day-groups.ts`
- **Source repository:** [OpenFrame OSS Library source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-chat-day-groups.ts)
- **Primary input type:** `DialogItem`
- **Formatting dependency:** `chatDayLabel`

The source file defines three public symbols: `dialogTimestamp`, `DialogDayGroup`, and `groupDialogsByDay`.

## Responsibilities

The module has three focused responsibilities:

1. **Normalize timestamps.** `dialogTimestamp` accepts the timestamp shape used by `DialogItem` and returns either a valid epoch-millisecond value or `null`.
2. **Describe a day group.** `DialogDayGroup` defines the stable key, display label, and ordered dialog rows returned to a caller.
3. **Group dialogs by local calendar day.** `groupDialogsByDay` assigns each dialog to a day bucket while preserving the host list's encounter order.

It deliberately leaves fetching, pagination, sorting, row rendering, archive behavior, unread-count presentation, and active-dialog state to the surrounding chat history components.

## Architecture Overview

```mermaid
flowchart LR
    DialogList["DialogItem list"] --> GroupFunction["groupDialogsByDay"]
    GroupFunction --> TimestampFunction["dialogTimestamp"]
    TimestampFunction --> TimestampValue["Epoch milliseconds or null"]
    GroupFunction --> CalendarBoundaries["Viewer local calendar boundaries"]
    GroupFunction --> DayLabel["chatDayLabel"]
    DayLabel --> GroupResult["DialogDayGroup list"]
    TimestampValue --> GroupResult
    CalendarBoundaries --> GroupResult
```

The module sits between dialog-history data and a list UI. Its only formatting collaboration is `chatDayLabel`, which supplies localized labels for dates older than yesterday. The grouping function itself owns the special labels **Today**, **Yesterday**, and **Older**.

## Public API

### `dialogTimestamp`

```typescript
function dialogTimestamp(
  dialog: Pick<DialogItem, 'timestamp'>,
): number | null
```

`dialogTimestamp` normalizes the optional `DialogItem.timestamp` field:

- A missing or falsy timestamp returns `null`.
- A string timestamp is parsed with `Date.parse`.
- A `Date` timestamp is converted with `getTime()`.
- A `NaN` result is treated as unusable and returns `null`.
- A valid result is returned as epoch milliseconds.

The function does not alter the input object and does not validate any other `DialogItem` field. In particular, dialog identity, title, activity state, unread count, ownership, and archive state do not affect timestamp normalization.

### `DialogDayGroup`

```typescript
interface DialogDayGroup {
  key: string;
  label: string;
  items: DialogItem[];
}
```

The fields have these meanings:

| Field | Meaning |
| --- | --- |
| `key` | Stable bucket identifier: `today`, `yesterday`, `day-<local midnight milliseconds>`, or `undated`. |
| `label` | User-facing bucket label: `Today`, `Yesterday`, a localized calendar date, or `Older`. |
| `items` | Dialogs assigned to the bucket, retaining their input encounter order. |

The `day-` key is based on local midnight for the dialog's calendar day. It is therefore intended as a stable identity for a day within the viewer's local-time interpretation, not as a UTC date identifier.

### `groupDialogsByDay`

```typescript
function groupDialogsByDay(
  dialogs: ReadonlyArray<DialogItem>,
  now: Date = new Date(),
): DialogDayGroup[]
```

The optional `now` argument makes the calendar reference explicit. Production callers can omit it; tests and deterministic consumers can provide a fixed `Date`.

## Grouping Algorithm

The function first computes two local-calendar boundaries from `now`:

- `startOfToday`: local midnight at the start of the reference date.
- `startOfYesterday`: local midnight one calendar day before the reference date.

It then scans dialogs once. Each timestamped dialog is classified as follows:

| Condition | Key | Label |
| --- | --- | --- |
| Timestamp is at or after `startOfToday` | `today` | `Today` |
| Timestamp is before today and at or after `startOfYesterday` | `yesterday` | `Yesterday` |
| Timestamp is earlier than yesterday | `day-<local midnight milliseconds>` | `chatDayLabel(...)` result |
| Timestamp is missing or invalid | `undated` | `Older` |

A timestamp in the future is classified as **Today**, because it is at or after the start of the reference day. This is an intentional consequence of the day-boundary comparison rather than a separate future-date category.

```mermaid
flowchart TD
    Start["Read next dialog"] --> Normalize["Normalize timestamp"]
    Normalize --> Valid{{"Timestamp valid?"}}
    Valid -->|"No"| Undated["Append to Older bucket"]
    Valid -->|"Yes"| TodayCheck{{"At or after local start of today?"}}
    TodayCheck -->|"Yes"| Today["Use today bucket"]
    TodayCheck -->|"No"| YesterdayCheck{{"At or after local start of yesterday?"}}
    YesterdayCheck -->|"Yes"| Yesterday["Use yesterday bucket"]
    YesterdayCheck -->|"No"| Earlier["Use local day key and localized date label"]
    Today --> Next["Append to existing bucket or create it"]
    Yesterday --> Next
    Earlier --> Next
    Undated --> Next
    Next --> More{{"More dialogs?"}}
    More -->|"Yes"| Start
    More -->|"No"| Finish["Append Older bucket if non-empty and return groups"]
```

### Calendar Arithmetic and Daylight Saving Time

The implementation calculates local midnight with calendar arithmetic: it constructs a date from the local year, month, and day plus an integer day offset. It does not subtract a fixed 24-hour duration. This distinction preserves calendar-day behavior across daylight-saving transitions, where a local day may not be exactly 24 hours.

### Earlier-Date Labels

For dates earlier than yesterday, the module delegates display formatting to `chatDayLabel`, passing the dialog date and the same `now` reference. The formatter supplies a viewer-locale date such as `9 Oct` or `Oct 9`, and includes the year when the date is not in the current year. If the formatter returns `null`, the grouping code uses an empty string for the group's `label`; normally, a successfully parsed timestamp produces a formatted label.

## Ordering and Stability

The function preserves two important ordering properties:

1. **Group order follows first encounter.** A `Map` stores groups as they are first reached in the input list. The function does not independently sort groups by date.
2. **Row order follows input order.** Dialogs are appended to their group's `items` array in scan order.

Consequently, callers should provide the desired dialog ordering—typically newest first—when they need newest-first groups and rows. The grouping function will preserve that ordering but will not repair an unsorted input list.

The `undated` bucket is handled separately and appended after all timestamped groups if at least one dialog has no usable timestamp. Its label is **Older**, which closes the returned list after dated groups.

## Data Flow and State Boundaries

```mermaid
sequenceDiagram
    participant Host as "Chat history host"
    participant Grouper as "groupDialogsByDay"
    participant Normalizer as "dialogTimestamp"
    participant Formatter as "chatDayLabel"
    participant View as "History list view"
    Host->>Grouper: Provide DialogItem list and optional now
    loop Each dialog in input order
        Grouper->>Normalizer: Read timestamp
        Normalizer-->>Grouper: Epoch milliseconds or null
        alt Missing or invalid timestamp
            Grouper->>Grouper: Queue dialog for Older
        else Today or yesterday
            Grouper->>Grouper: Compare with local midnight boundaries
        else Earlier date
            Grouper->>Formatter: Format local calendar date
            Formatter-->>Grouper: Localized date label
        end
    end
    Grouper-->>Host: Return DialogDayGroup list
    Host->>View: Render labels and ordered items
```

The module is stateless. `now` is an input rather than stored state, and the returned arrays are newly assembled group results. No network, browser storage, authentication context, or chat transport is consulted.

## Relationship to Dialog Data

`DialogItem` contains considerably more information than this module needs. Grouping reads only `timestamp`; all other fields are carried through unchanged inside `items`. That means grouping is non-destructive:

- titles and last-message previews remain intact;
- active and unread indicators remain intact;
- owner and avatar information remains intact;
- archive and title-generation flags remain intact;
- dialog object identity is retained in the output arrays.

A caller can therefore pass the grouped `items` directly to a dialog-row renderer without reconstructing dialog records.

## Edge Cases

### Missing timestamps

A dialog with no `timestamp` is not discarded. It is placed in the final `undated` group with the label **Older**.

### Invalid timestamp strings

A string that cannot be parsed by `Date.parse` is treated the same as a missing timestamp and placed in **Older**.

### Invalid `Date` objects

An invalid `Date` whose `getTime()` is `NaN` is also placed in **Older**.

### Future timestamps

Future timestamps belong to **Today** when they are on or after the local start of the reference day. The algorithm does not clamp them or create a separate future group.

### Empty input

An empty input array produces an empty result. No empty day groups are created.

### Mixed dated and undated input

Dated groups retain their first-encounter order, while the non-empty **Older** group is appended after them. Undated dialogs are not interleaved at their original positions.

### Time-zone interpretation

The day boundary and day key use the viewer's local `Date` calendar. Date-string parsing follows JavaScript date parsing semantics, while the display label is delegated to the shared `chatDayLabel` formatter and viewer-locale formatting configuration. Integrations should provide timestamps in a format with an intentional time-zone meaning.

## Complexity and Performance

For `n` dialogs, grouping performs one linear scan and uses a map of at most one group per encountered day:

- **Time complexity:** O(n), excluding the small cost of date parsing and label formatting.
- **Additional space:** O(n) for the returned item arrays and group structures.

The function does not clone each `DialogItem`; it stores references to the original items in the output groups.

## Testing Guidance

Tests should pass a fixed `now` value rather than relying on the system clock. At minimum, cover:

- a timestamp from today;
- a timestamp from yesterday;
- an earlier date in the current year;
- an earlier date in a different year;
- a future timestamp;
- a missing timestamp;
- an invalid string timestamp;
- an invalid `Date` object;
- duplicate dialogs on the same day;
- first-encounter group ordering;
- preservation of item ordering;
- a daylight-saving boundary when the test environment supports the relevant local time zone;
- an empty input list.

Tests should verify both `key` and `label`, because the key is intended for stable grouping identity while the label is intended for presentation.

## Integration Considerations

Consumers should treat the returned group keys as data identifiers and the labels as display text. They should not infer a UTC date from a `day-` key, because the key represents local midnight. They should also avoid sorting the result again unless they intentionally want behavior different from the host list's encounter order.

For live chat history, the host remains responsible for refreshing dialog records, applying pagination, deciding which dialogs are visible, and rendering actions such as rename, archive, or restore. Chat Mingo Chat Day Groups only organizes the records it receives.

## Source Reference

The implementation and its inline behavioral contract are maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/mingo-chat-day-groups.ts).
