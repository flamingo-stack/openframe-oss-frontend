# Live Data Attribution Ui

The Live Data Attribution Ui module provides a compact, responsive caption for pages whose content is assembled from live sources. It communicates that data is currently available, identifies the contributing sources, links to the complete source list, and optionally exposes alternate delivery channels such as an API, MCP, or RSS.

The module is implemented in the published `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications in this repository through that dependency.

## Purpose

Live Data Attribution Ui is designed for pages where source freshness and provenance are part of the user experience. It renders one attribution row when live data is available or while that data is loading. It intentionally remains visually quiet so that the page's primary action retains emphasis.

The component supports these behaviors:

- Shows no attribution line when loading has finished and no live sources are available.
- Shows a loading-aware source row while source information is being read.
- Displays the total number of sources and the source representation supplied by `SourcesRow`.
- Links the source row to a caller-provided page containing the complete source list.
- Optionally lists alternate channels in the order supplied by the caller.
- Adapts from a stacked layout on narrow screens to a horizontal layout on larger content widths.

## Architecture Overview

Live Data Attribution Ui is a presentational React component. It does not fetch data, resolve routes, or define the source model. Callers provide the live-source snapshot, the destination for the source list, optional channel metadata, and an optional loading flag.

```mermaid
flowchart LR
    Caller["Page or Feature"] --> Attribution["LiveDataAttribution"]
    Attribution --> Loading["useLoadingScope"]
    Attribution --> Sources["SourcesRow"]
    Attribution --> Dot["LiveDot"]
    Attribution --> Typography["Span"]
    Attribution --> Navigation["Link"]
    Attribution --> Styling["cn"]
    DataTypes["DataLiveSources and DataChannel"] --> Attribution
```

The implementation is located in the shared OpenFrame frontend library:

- [Live Data Attribution source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/live-data-attribution.tsx)

## Public API

### `LiveDataAttributionProps`

`LiveDataAttributionProps` defines the information required to render the attribution caption.

| Property | Type | Default | Description |
|---|---|---:|---|
| `live` | `DataLiveSources \| null` | Required | The live-source result. A `null` value means the sources could not be read and suppresses the line once loading has ended. |
| `sourcesHref` | `string` | Required | The destination for the page that lists every source. |
| `channels` | `readonly DataChannel[]` | `[]` | Optional alternate delivery channels. Each item supplies a display label and destination URL. |
| `loading` | `boolean` | `false` | Explicitly marks source data as still loading. |

`DataLiveSources` and `DataChannel` are imported from the shared data-sync types. This component relies on the properties exposed by those types as follows:

- `live.total` determines whether live data exists and is passed to `SourcesRow`.
- `live.sources` supplies the source entries rendered by `SourcesRow`.
- `channel.label` is displayed as link text.
- `channel.href` is used as the channel link destination.

The component also combines the explicit `loading` prop with the loading state returned by `useLoadingScope`. Either source can put the component into its loading presentation.

### `LiveDataAttribution`

`LiveDataAttribution` accepts `LiveDataAttributionProps` and returns either the attribution row or `null`.

Its output has two conceptual regions:

1. **Live source caption** — a success-colored live indicator, the text “Live from”, and a linked `SourcesRow`.
2. **Alternate channels** — an optional “Also available over” caption followed by links separated with commas and an “and” before the final item.

## Rendering Lifecycle

The visibility decision occurs before the component creates its markup. The component first resolves the effective loading state by combining the loading scope with the explicit prop.

```mermaid
flowchart TD
    Start["Receive props"] --> Scope["Read loading scope"]
    Scope --> Combine["Combine scope loading and prop loading"]
    Combine --> ReadyCheck{"Loading or live total exists?"}
    ReadyCheck -->|"No"| Hidden["Return null"]
    ReadyCheck -->|"Yes"| Render["Render attribution row"]
    Render --> SourceRow["Render live indicator and source row"]
    SourceRow --> ChannelCheck{"Channels provided?"}
    ChannelCheck -->|"No"| Complete["Finish"]
    ChannelCheck -->|"Yes"| Channels["Render alternate channel links"]
    Channels --> Complete
```

The exact guard is equivalent to:

```typescript
if (!loading && !live?.total) return null;
```

This produces three useful states:

| State | Result |
|---|---|
| Loading, with or without a source snapshot | The row remains visible and `SourcesRow` receives `loading: true`. |
| Loaded with a positive `live.total` | The row renders the source list and any alternate channels. |
| Loaded with `live: null`, no total, or a zero total | The component returns `null`. |

## Component Interaction

The following sequence shows how a rendered row is assembled.

```mermaid
sequenceDiagram
    participant Page as Page
    participant Attribution as LiveDataAttribution
    participant Scope as LoadingScope
    participant Row as SourcesRow
    participant Browser as Navigation
    Page->>Attribution: Provide live data and destinations
    Attribution->>Scope: Read scoped loading state
    Scope-->>Attribution: Return loading status
    Attribution->>Attribution: Combine loading values
    alt No loading and no live total
        Attribution-->>Page: Return null
    else Row is needed
        Attribution->>Row: Provide sources, total, and loading state
        Row-->>Attribution: Render source representation
        Attribution->>Browser: Create source-list link
        opt Alternate channels exist
            Attribution->>Browser: Create one link per channel
        end
        Attribution-->>Page: Return responsive attribution row
    end
```

## Layout And Styling

The component uses utility-class strings and shared primitives rather than owning a separate stylesheet.

- `LINE_CLASS` establishes a flex column on narrow screens.
- At the `content-sm` breakpoint, the row becomes horizontal, vertically centered, and spaced between its two regions.
- The source region uses `min-w-0` so long source content can shrink within the row.
- The source link uses `underline-offset-2` and only gains a visible underline and primary text color on hover.
- The live indicator uses the `ods-success` color token.
- The caption uses secondary text and the shared `Span` primitive with inherited tone.
- The source-row ring uses the `ods-bg` token so overlapping source visuals remain legible against the page background.

The resulting layout is intentionally unobtrusive: provenance is available and discoverable without competing with the surrounding page content.

## Source Attribution Flow

```mermaid
flowchart LR
    Snapshot["DataLiveSources snapshot"] --> Count["Read total"]
    Snapshot --> Entries["Read sources"]
    Count --> SourceComponent["SourcesRow"]
    Entries --> SourceComponent
    SourceComponent --> SourceLink["Link to sourcesHref"]
    SourceLink --> SourcePage["Complete source list"]
```

The component delegates source visualization to `SourcesRow`. This keeps source-row formatting and source identity presentation in one shared component while Live Data Attribution Ui remains responsible for context, visibility, and navigation.

## Alternate Channel Formatting

When `channels` is non-empty, the component renders each channel in array order. Separators are generated from the item index:

- No separator precedes the first channel.
- A comma separates intermediate channels.
- The final pair is separated by “and”.

For example, three channels are presented conceptually as “API, MCP and RSS”. Each label is independently linked to its corresponding `href`.

```mermaid
flowchart TD
    ChannelInput["Ordered DataChannel list"] --> First["First channel has no prefix"]
    ChannelInput --> Middle["Intermediate channels use comma"]
    ChannelInput --> Last["Final channel uses and"]
    First --> Links["Linked channel labels"]
    Middle --> Links
    Last --> Links
```

## Loading Behavior

Loading can be supplied in two ways:

1. A parent loading scope, read through `useLoadingScope`.
2. The component's explicit `loading` prop.

The values are combined with logical OR. This allows a page-level loading boundary to keep the attribution visible while also allowing a caller to control loading locally.

During loading, the component passes the current source array and total with `loading: true` to `SourcesRow`. Missing source data is normalized to an empty list and a zero total through:

```typescript
sources={live?.sources ?? []}
total={live?.total ?? 0}
```

Consequently, callers can safely render the component before a live-source response is complete.

## Integration Guidance

A caller should:

1. Supply a stable `sourcesHref` that resolves to the page listing all sources.
2. Pass `live: null` when the source response could not be read rather than fabricating an empty source entry.
3. Pass the source loading state through `loading` when it is not already represented by a loading scope.
4. Preserve the desired presentation order in `channels`.
5. Provide channel labels that are meaningful without additional context because they become the visible link text.
6. Place the component near the data it describes, rather than in a global navigation or unrelated action area.

The component does not perform data fetching or error reporting. Data acquisition, retry behavior, route construction, and authorization for the linked destinations belong to the consuming page or application.

## Accessibility And Interaction Notes

- Source and channel destinations are rendered as links through the shared link shim, preserving the application's navigation integration.
- Visible link text is provided by the source row or channel label.
- The live state is communicated with both the `LiveDot` visual indicator and the “Live from” text.
- Hover styling is additive; links remain text content rather than icon-only controls.
- Responsive stacking keeps the two captions readable on narrow screens instead of forcing them into a single cramped line.

## Dependencies And Ownership

| Dependency | Role |
|---|---|
| `DataLiveSources` | Provides the source collection and total used for visibility and rendering. |
| `DataChannel` | Provides alternate channel labels and destinations. |
| `LiveDot` | Displays the live-status indicator. |
| `SourcesRow` | Renders the source identities and total, including loading presentation. |
| `useLoadingScope` | Supplies ambient loading state. |
| `Span` | Applies shared typography and inherited tone. |
| `Link` | Provides application-aware navigation for source and channel destinations. |
| `cn` | Combines the shared link classes with local layout classes. |

The implementation is owned by the OpenFrame OSS Library and consumed by this frontend as part of the pinned `@flamingo-stack/openframe-frontend-core` dependency. The component itself publishes no API endpoint, event, store, or server-side side effect.

## Testing Considerations

Tests or visual checks for this module should cover:

- `null` live data after loading returns no output.
- A zero source total after loading returns no output.
- Loading renders the row even when live data is absent.
- The source link uses the supplied `sourcesHref`.
- Source entries and totals are forwarded to `SourcesRow`.
- No alternate-channel region is rendered for an empty or omitted `channels` array.
- One, two, and three channel entries receive the expected separator text.
- The explicit loading prop and loading-scope state each keep the row visible.
- Narrow and wide layouts preserve readable source and channel captions.

## Summary

Live Data Attribution Ui is a small integration component with a focused responsibility: make live-data provenance visible, navigable, and responsive. It owns visibility policy and caption composition, while shared primitives own source rendering, loading presentation, typography, navigation, and status styling. This separation lets pages expose trustworthy data attribution without duplicating source-list or loading UI behavior.
