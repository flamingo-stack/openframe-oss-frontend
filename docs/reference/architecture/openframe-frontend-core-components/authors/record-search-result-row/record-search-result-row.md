# Record Search Result Row

The Record Search Result Row module provides the shared presentation for one result in a record-search dropdown. It is implemented in the OpenFrame frontend core library and consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

The component keeps search results visually consistent across search surfaces. It derives a source icon from the result metadata, displays the result title with a path fallback, and optionally shows a shortened relative path for non-group results.

## Source File

The implementation is maintained in the OpenFrame OSS Library:

[record-search-result-row.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/record-search/record-search-result-row.tsx)

## Responsibilities

The Record Search Result Row has four focused responsibilities:

1. Accept the minimal result shape shared by record-search consumers.
2. Infer the document type from the result metadata source identifier.
3. Resolve the same source icon used by inline chat-card references.
4. Render a compact, highlighted row with an optional relative-path subtitle.

It does not fetch records, perform searches, navigate to a result, or own dropdown state. Those behaviors remain with the search hook and the surrounding search input or list component.

## Architecture Overview

The row sits at the presentation edge of the record-search flow. Search infrastructure supplies a result, the row derives display metadata, and the shared icon and path utilities provide consistent visual details.

```mermaid
flowchart LR
    SearchSource["Record Search Consumer"] -->|"result and highlight state"| Row["Record Search Result Row"]
    Row -->|"metadata sourceId"| RecordLink["Record Link Parser"]
    Row -->|"document type"| TableId["Document Type Table Mapping"]
    Row -->|"source mapping"| IconResolver["Source Icon Resolver"]
    Row -->|"nested path"| PathFormatter["Relative Path Formatter"]
    Row -->|"rendered content"| Dropdown["Search Results Dropdown"]
```

The component is part of the shared record-search family. The search bar and search hook determine how results are obtained, while the row defines how each result is represented visually. The result formatting and mapping helpers supply adjacent record-search behavior but are not invoked directly by this component except for the relative-path formatter.

## Component API

### Record Search Result Row Entry

`RecordSearchResultRowEntry` is the intentionally small input contract for a result:

| Property | Type | Optional | Purpose |
| --- | --- | --- | --- |
| `title` | `string` | Yes | Primary label shown to the user. |
| `path` | `string` | Yes | Fallback primary label and optional secondary location. |
| `metadata` | `Record<string, unknown>` | Yes | Source and grouping metadata used for icon selection and subtitle behavior. |

The type is structural rather than tied to one search implementation. Any search result exposing these fields can be rendered by the row.

### Record Search Result Row Props

`RecordSearchResultRowProps` contains:

| Property | Type | Purpose |
| --- | --- | --- |
| `result` | `RecordSearchResultRowEntry` | The search result to display. |
| `isHighlighted` | `boolean` | Controls the primary label color for the active or keyboard-highlighted result. |

### Record Search Result Row

`RecordSearchResultRow` is a client-side React component with the following behavior:

```typescript
function RecordSearchResultRow(props: RecordSearchResultRowProps): JSX.Element
```

The component returns a full-width, horizontally aligned row. It does not expose callbacks because interaction is expected to be handled by the parent result item or dropdown.

## Rendering Behavior

### Source Icon Resolution

The row reads `result.metadata?.sourceId` and passes it to `parseRecordHref`. If parsing succeeds, the resulting document type is used in two stages:

1. `defaultTableIdForDocumentType` maps the document type to the source repository or table identifier expected by the icon registry.
2. `resolveSourceIcon` returns the icon component and its accessible label.

When the source identifier is missing or cannot provide a document type, the resolver receives a null source repository and an undefined document type. The resolver therefore remains the single source of truth for the fallback icon behavior.

The icon label is assigned to the surrounding span as a title, and the resolved icon is rendered at the compact `size-4` size. This preserves parity with source icons used by inline chat-card references.

### Primary Label

The primary label uses the first available value in this order:

1. `result.title`
2. `result.path`
3. No visible text when both values are absent

The label is truncated and uses the accent text color when `isHighlighted` is true. Otherwise, it uses the primary text color.

### Relative Path Subtitle

The row displays a secondary path only when both conditions are true:

- `metadata.isGroup` is not truthy.
- `result.path` contains a slash.

When displayed, the path is passed through `formatRelativePath` before rendering. The formatted value is truncated and uses secondary text styling. Group results intentionally omit this subtitle so a grouped result does not expose a misleading item-level location.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive result and highlight state"] --> Parse["Parse metadata sourceId"]
    Parse --> HasType{{"Document type available?"}}
    HasType -->|"Yes"| MapType["Map document type to source table"]
    HasType -->|"No"| FallbackSource["Use null source repository"]
    MapType --> Resolve["Resolve source icon and label"]
    FallbackSource --> Resolve
    Resolve --> Primary["Choose title or path"]
    Primary --> GroupCheck{{"Is result a group?"}}
    GroupCheck -->|"Yes"| RenderPrimary["Render primary label only"]
    GroupCheck -->|"No"| PathCheck{{"Does path contain a slash?"}}
    PathCheck -->|"Yes"| FormatPath["Format relative path"]
    PathCheck -->|"No"| RenderPrimary
    FormatPath --> RenderSubtitle["Render primary label and subtitle"]
    RenderSubtitle --> Finish["Return compact result row"]
    RenderPrimary --> Finish
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Consumer as Search Consumer
    participant Row as Record Search Result Row
    participant Parser as Record Link Parser
    participant Mapping as Document Type Mapping
    participant Resolver as Source Icon Resolver
    participant Formatter as Relative Path Formatter

    Consumer->>Row: Provide result and highlight state
    Row->>Parser: Parse metadata sourceId
    Parser-->>Row: Return document type or no type
    Row->>Mapping: Map document type when available
    Mapping-->>Row: Return source repository identifier
    Row->>Resolver: Resolve icon from source and document type
    Resolver-->>Row: Return icon component and label
    Row->>Formatter: Format path when non-group path is nested
    Formatter-->>Row: Return relative path
    Row-->>Consumer: Render icon, label, and optional subtitle
```

## Data Contract and Edge Cases

### Missing Title

If `title` is absent, the component falls back to `path`. This allows results that represent a location or record path without a separately computed display name.

### Missing Path

A result can still render its title when `path` is absent. The relative-path subtitle is omitted because the path predicate fails.

### Missing Metadata

Optional chaining makes missing metadata safe. The icon resolver receives the absence of source information and determines the appropriate fallback icon. The grouping flag is undefined, which behaves as a non-group value, but the subtitle still requires a path containing a slash.

### Invalid or Unknown Source Identifier

The row does not throw when the source identifier does not yield a document type. It delegates fallback icon selection to `resolveSourceIcon`, keeping source-specific fallback rules centralized.

### Group Results

The `isGroup` metadata value is read as an optional boolean. Truthy group results suppress the relative-path subtitle, while the primary title and source icon remain available.

### Highlight State

Highlighting affects only the primary label color. It does not change icon selection, path formatting, layout, or the visibility of the subtitle.

## Layout and Styling

The rendered structure has three visual regions:

1. A non-shrinking icon container with secondary text color and a source tooltip title.
2. A flexible content container that can shrink within the available dropdown width.
3. A primary label and, when applicable, a secondary relative path.

The layout uses utility classes to provide full width, minimum-width safety, horizontal alignment, spacing, truncation, and typography. The `min-w-0` classes are important: they allow long titles and paths to truncate instead of expanding the dropdown.

## Integration Guidance

Use the Record Search Result Row when a search surface needs the standard OpenFrame record-result presentation. The parent should:

- Supply a result compatible with `RecordSearchResultRowEntry`.
- Compute and pass `isHighlighted` from its active-result or keyboard-navigation state.
- Own click, selection, focus, and navigation behavior.
- Place the row inside the interactive result item or dropdown structure appropriate to the search surface.

Do not duplicate source-icon selection or relative-path formatting in individual search surfaces. Keeping those decisions in the row prevents visual drift between the onboarding-guide catalog, data-room search, and other compatible consumers.

## Dependency Summary

| Dependency | Role in the Row |
| --- | --- |
| `parseRecordHref` | Extracts a document type from `metadata.sourceId`. |
| `defaultTableIdForDocumentType` | Converts a document type into the source identifier used by icon resolution. |
| `resolveSourceIcon` | Provides the source icon component and its label, including fallback behavior. |
| `formatRelativePath` | Produces the concise secondary path shown for nested, non-group results. |

These dependencies are imported from the OpenFrame frontend core library. The row itself is presentation-only and has no direct network, storage, or state-management dependency.

## Operational Characteristics

- **Rendering model:** Client-side React component.
- **Data access:** Reads only the supplied result object.
- **Side effects:** None.
- **Interaction ownership:** Parent search result item or dropdown.
- **Failure handling:** Missing source metadata falls back through the icon resolver; missing title and path produce an empty primary label rather than an exception.
- **Performance profile:** Synchronous derivation and rendering with no asynchronous work.

## Maintenance Considerations

When changing the row, preserve the minimal result contract unless all compatible search consumers are updated. Changes to source icon behavior should generally be made in the shared icon registry or resolver rather than through row-specific conditionals. Likewise, path display rules should remain centralized in `formatRelativePath` so all result rows use the same path semantics.

Any new metadata field should be optional unless every existing search result producer is guaranteed to provide it. The component is deliberately tolerant of partial records because it is shared by multiple search surfaces.
