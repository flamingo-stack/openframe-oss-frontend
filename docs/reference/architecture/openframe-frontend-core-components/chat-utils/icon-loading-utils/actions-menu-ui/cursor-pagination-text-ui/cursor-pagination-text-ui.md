# Cursor Pagination Text Ui

The Cursor Pagination Text Ui module provides the text summary shown with a cursor-paginated list. Its single formatter converts the current page size, optional total, continuation state, item label, and optional page position into a human-readable range or count message.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by applications in the OpenFrame OSS Frontend ecosystem. The implementation is defined in [`cursor-pagination-text.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/cursor-pagination-text.ts).

## Purpose

Cursor-based APIs commonly know whether another page exists before they know the total number of matching records. Cursor Pagination Text Ui centralizes the presentation rules for that situation:

- It returns a range when the first row position is known.
- It includes a total when a positive total is available.
- It uses a `+` suffix when more results may exist but no total is available.
- It falls back to the current page count when neither a total nor a next-page indicator is available.
- It returns no text for an empty or missing current page count.

The function is deliberately presentation-oriented. It does not fetch data, manage cursors, calculate page state, or render a component.

## Architecture Overview

Cursor Pagination Text Ui sits at the boundary between pagination state and list presentation. A caller obtains pagination metadata from its data layer or pagination hook, passes that metadata to `cursorPaginationText`, and renders the returned string in an existing list toolbar or information line.

```mermaid
flowchart LR
    DataSource["Cursor-Paginated Data Source"] --> PageState["Page State"]
    PageState --> Formatter["cursorPaginationText"]
    Formatter --> Summary["Human-Readable List Summary"]
    Summary --> ListUi["List Information Line"]
```

The module belongs to the shared frontend component library rather than to a particular list or domain. This keeps wording and edge-case behavior consistent across devices, tickets, records, and other paginated views.

## Core Component

### cursorPaginationText

`cursorPaginationText` accepts one object argument and returns either a summary string or `null`.

```typescript
export function cursorPaginationText({
  currentCount,
  totalCount,
  hasNextPage,
  itemName,
  rangeStart,
}: {
  currentCount?: number;
  totalCount?: number | null;
  hasNextPage?: boolean;
  itemName: string;
  rangeStart?: number;
}): string | null;
```

#### Inputs

| Input | Type | Meaning |
|---|---|---|
| `currentCount` | `number` | Number of items in the current page. The function returns `null` when this value is missing, zero, or otherwise falsy. |
| `totalCount` | `number \| null` | Optional total number of matching items. Only a truthy value is included in the output. |
| `hasNextPage` | `boolean` | Indicates that another page may be fetched. It controls the `+` form when no total is available. |
| `itemName` | `string` | Human-readable noun or label for the listed items, such as `devices` or `tickets`. |
| `rangeStart` | `number` | Optional 1-based position of the first item on the current page. A positive value enables range output. |

#### Return Value

The return value is:

- `null` when `currentCount` is not truthy.
- A range such as `21–40 of 340 devices` when `rangeStart` is positive and `totalCount` is truthy.
- A range such as `21–40 devices` when `rangeStart` is positive but no total is available.
- A count such as `Showing 20 of 340 devices` when there is no usable range and a total is available.
- A continuation count such as `Showing 20+ devices` when there is no total and `hasNextPage` is true.
- A plain count such as `Showing 20 devices` when there is no usable range, total, or next-page indicator.

## Formatting Decision Flow

The implementation evaluates conditions in a fixed order. The empty-page guard has priority, followed by range formatting, total-aware count formatting, continuation formatting, and finally the plain count fallback.

```mermaid
flowchart TD
    Start["Receive Pagination Inputs"] --> HasItems{{"currentCount is truthy?"}}
    HasItems -->|"No"| Empty["Return null"]
    HasItems -->|"Yes"| HasRange{{"rangeStart is positive?"}}
    HasRange -->|"Yes"| BuildRange["Build rangeStart through rangeStart plus currentCount minus one"]
    BuildRange --> HasTotalRange{{"totalCount is truthy?"}}
    HasTotalRange -->|"Yes"| RangeWithTotal["Return range of total itemName"]
    HasTotalRange -->|"No"| RangeWithoutTotal["Return range itemName"]
    HasRange -->|"No"| HasTotal{{"totalCount is truthy?"}}
    HasTotal -->|"Yes"| CountWithTotal["Return Showing currentCount of total itemName"]
    HasTotal -->|"No"| HasMore{{"hasNextPage is true?"}}
    HasMore -->|"Yes"| CountWithMore["Return Showing currentCount plus itemName"]
    HasMore -->|"No"| CountOnly["Return Showing currentCount itemName"]
```

## Output Rules

### Empty Or Missing Page

The first guard is `if (!currentCount) return null`. As a result, the function produces no summary for a missing count, zero, or another falsy numeric value. This allows the surrounding UI to omit the information line rather than display an empty or misleading message.

### Known Page Position

When `rangeStart` is greater than zero, the function computes the inclusive end position as:

```text
rangeEnd = rangeStart + currentCount - 1
```

For example, `rangeStart: 21` and `currentCount: 20` produce the range `21–40`.

A positive `totalCount` is appended with `of`. If no truthy total is provided, the range remains useful without claiming a complete result count.

### Unknown Position With A Known Total

When the page position is unavailable or non-positive but `totalCount` is truthy, the function uses the count form:

```text
Showing 20 of 340 devices
```

This communicates the number currently loaded and the known total without inferring a row range.

### Unknown Total With A Next Page

When there is no truthy total but `hasNextPage` is true, the output uses a plus sign:

```text
Showing 20+ devices
```

The plus sign communicates that the current page is not necessarily the complete result set.

### Final Count Fallback

If no range, total, or continuation indicator applies, the function returns the current page count:

```text
Showing 20 devices
```

This is appropriate when the caller only knows how many records it currently has.

## Component Interaction

The formatter is synchronous and side-effect free. It consumes a snapshot of pagination metadata and returns a derived string. The caller remains responsible for acquiring metadata and deciding where to render the result.

```mermaid
sequenceDiagram
    participant Source as "Data Source"
    participant Caller as "List Presenter"
    participant Formatter as "cursorPaginationText"
    participant View as "List Information Line"
    Source-->>Caller: "Page items and pagination metadata"
    Caller->>Formatter: "Pass count, total, cursor state, and item name"
    Formatter-->>Caller: "Summary string or null"
    Caller->>View: "Render summary when non-null"
```

## Usage Pattern

A list presenter can call the formatter after receiving a page. The example below shows the data contract and rendering decision without prescribing a particular framework.

```typescript
const summary = cursorPaginationText({
  currentCount: devices.length,
  totalCount: page.totalCount,
  hasNextPage: page.hasNextPage,
  itemName: "devices",
  rangeStart: page.rangeStart,
});

if (summary) {
  renderInformationLine(summary);
}
```

For cursor APIs that do not expose an absolute row position, omit `rangeStart`. For APIs that do not expose a total, pass `null` or leave `totalCount` undefined and use `hasNextPage` to preserve continuation context.

## Behavior Examples

| Inputs | Result |
|---|---|
| `currentCount: 0, itemName: "devices"` | `null` |
| `currentCount: 20, rangeStart: 21, totalCount: 340, itemName: "devices"` | `21–40 of 340 devices` |
| `currentCount: 20, rangeStart: 21, itemName: "devices"` | `21–40 devices` |
| `currentCount: 20, totalCount: 340, itemName: "devices"` | `Showing 20 of 340 devices` |
| `currentCount: 20, hasNextPage: true, itemName: "devices"` | `Showing 20+ devices` |
| `currentCount: 20, itemName: "devices"` | `Showing 20 devices` |

## Integration Considerations

### Item Naming

`itemName` is inserted directly into the output. Callers should provide the correctly formatted label for the current context, including capitalization or pluralization when required. The formatter does not pluralize, escape, translate, or otherwise transform the label.

### Truthiness-Based Totals

The implementation checks `totalCount` by truthiness. A positive total is therefore expected for total-aware output. A zero total does not produce an `of 0` suffix, although a zero `currentCount` already causes the function to return `null`.

### Range Validation

Only a `rangeStart` greater than zero enables range output. Undefined, zero, and negative values use the non-range branches. The function assumes that a positive `rangeStart` and `currentCount` describe a valid page; it does not validate cursor consistency or page boundaries.

### Rendering And Localization

The function returns English text with fixed wording and punctuation, including the en dash in ranges. It has no locale, translation, accessibility, or markup options. Applications requiring localized output or richer semantics should wrap or replace this formatter at their presentation boundary rather than alter pagination state.

## Dependency And Ownership Boundary

The implementation is part of the OpenFrame OSS Library's `openframe-frontend-core` artifact. OpenFrame OSS Frontend consumes that artifact at the pinned package reference recorded for the application ecosystem. Cursor Pagination Text Ui has no network, storage, React, or NATS dependency of its own; its only runtime input is the plain pagination metadata object supplied by a caller.

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> CorePackage["openframe-frontend-core"]
    CorePackage --> Module["Cursor Pagination Text Ui"]
    Module --> Output["Pagination Summary Text"]
    Output --> Consumer["Domain List Presenter"]
```

## Testing And Maintenance Guidance

When changing this module, preserve coverage for each decision branch:

1. Missing or zero `currentCount` returns `null`.
2. Positive `rangeStart` with a total returns an inclusive range and total.
3. Positive `rangeStart` without a total returns a range without `of`.
4. No usable range with a total returns the `Showing count of total` form.
5. No total with `hasNextPage` returns the plus form.
6. No total and no next page returns the plain count form.
7. A range end uses `rangeStart + currentCount - 1`, not an exclusive end.

The most important compatibility constraint is the distinction between a known absolute position and an unknown position. Supplying a fabricated `rangeStart` can make a correct count appear to represent an incorrect slice of the result set.

## Summary

Cursor Pagination Text Ui is a small, deterministic formatting utility that standardizes list summaries for cursor pagination. Its behavior is governed by a clear precedence order: hide empty pages, prefer known ranges, otherwise include a known total, then indicate an unknown continuation with `+`, and finally show the current count alone.
