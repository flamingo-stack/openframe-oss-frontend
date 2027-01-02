# Source Tooltip Ui

Source Tooltip Ui is a small, reusable React presentation component from the OpenFrame frontend core library. It turns a source-reference information icon into an anchored tooltip that explains cited figures, exposes one or more research links, and optionally identifies where each value appears in the underlying research.

The module is consumed at runtime from the `@flamingo-stack/openframe-frontend-core` artifact by applications in the OpenFrame frontend. Its implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/source-tooltip.tsx).

## Responsibilities

Source Tooltip Ui has four focused responsibilities:

- Represent a cited value and its research destination through `SourceRef`.
- Render an inline information trigger that opens the first source in a new tab when clicked.
- Present an accessible, self-contained tooltip containing an optional introduction, source rows, location details, and an optional note.
- Preserve source-row usability inside a floating overlay by allowing long source labels to wrap and by giving each row an explicit external-link affordance.

It does not fetch research, validate URLs, calculate figures, or resolve source metadata. Callers provide the complete source descriptions and destinations.

## Architecture Overview

The module is a leaf-level UI component in the frontend core component library. It composes the shared floating-tooltip, button, link, and icon primitives rather than implementing positioning, portal behavior, or navigation itself.

```mermaid
flowchart TD
    Host["Host content"] --> Trigger["Inline source trigger"]
    Trigger --> SourceTooltip["Source Tooltip"]
    SourceTooltip --> FloatingTooltip["Floating Tooltip"]
    SourceTooltip --> Button["Button source rows"]
    SourceTooltip --> Link["Embed shim Link"]
    SourceTooltip --> Info["Info icon"]
    Button --> ExternalLink["External link icon"]
    FloatingTooltip --> Overlay["Floating tooltip content"]
    Link --> Research["Research destination"]
    Button --> Research
```

### Component Relationships

- **`SourceTooltip`** is the public component and coordinates the trigger and tooltip content.
- **`SourceTooltipProps`** defines the caller-facing configuration surface.
- **`SourceRef`** defines one cited figure and its external destination.
- **`FloatingTooltip`** supplies the tooltip shell, placement, delay handling, and pointer-safe overlay behavior.
- **`Button`** renders each source as a full-width, outline-styled link row.
- **`Link`** comes from the embed-shim layer, allowing the shared component to use the application’s link integration rather than coupling directly to a framework-specific link implementation.
- **`Info`** and **`ExternalLink`** are icons from `lucide-react`.

## Public Data Model

### Source Ref

`SourceRef` describes the information required for one source row.

| Field | Type | Required | Purpose |
| --- | --- | --- | --- |
| `value` | `string` | Yes | The figure backed by the source, such as a currency amount. It appears first in the row label. |
| `label` | `string` | Yes | A concise publication or source name shown after the value. |
| `where` | `string` | No | A fine-print explanation of where the figure appears in the research. |
| `href` | `string` | Yes | The destination opened by the row and by the trigger icon. |

The `href` value is also used as the React key for the source row. Callers should therefore provide unique destinations within one tooltip.

### Source Tooltip Props

| Field | Type | Required | Purpose |
| --- | --- | --- | --- |
| `intro` | `ReactNode` | No | One-line context displayed above the source rows. |
| `sources` | `SourceRef[]` | Yes | The ordered source list. The first item supplies the trigger destination. |
| `note` | `ReactNode` | No | Fine print displayed below all source rows. |
| `iconClassName` | `string` | No | Host-owned classes for the inline information icon. |
| `triggerAnchorProps` | Anchor attributes plus `data-*` attributes | No | Additional attributes for the trigger anchor, including host-specific click-interception opt-outs. |

The component expects at least one source in normal use. Because the trigger dereferences the first source, an empty `sources` array does not provide a valid trigger destination.

## Rendering Structure

The rendered structure has two coordinated paths: an inline trigger path and a tooltip content path.

```mermaid
flowchart LR
    Props["Source Tooltip Props"] --> Build["Build tooltip content"]
    Props --> First["Read first source"]
    First --> TriggerLink["Trigger anchor"]
    TriggerLink --> TriggerIcon["Info icon"]
    Build --> Intro["Optional introduction"]
    Build --> Rows["Source rows"]
    Rows --> RowButton["Wrapped external link button"]
    RowButton --> Where["Optional research location"]
    Build --> Note["Optional note"]
    TriggerLink --> TooltipShell["Floating Tooltip shell"]
    Intro --> TooltipShell
    Rows --> TooltipShell
    Note --> TooltipShell
```

### Trigger Path

The trigger is rendered through `FloatingTooltip` with `as="span"`, which keeps the information icon inline with surrounding prose, a value line, or a statement’s final line. The nested link:

- Uses the first source’s `href`.
- Opens in a new browser tab.
- Uses `noreferrer`.
- Exposes the accessible name `Source research`.
- Accepts caller-supplied `triggerAnchorProps` after the component’s defaults, so host attributes can intentionally customize the anchor.
- Applies `iconClassName` to the `Info` icon.

The trigger’s direct click behavior preserves the common expectation that clicking the information icon opens the primary source immediately, while hovering or focusing the trigger exposes the complete source list.

### Tooltip Content Path

The tooltip content is a vertical stack with compact spacing and a small vertical padding adjustment. Its outer class sets a maximum width of `max-w-sm`.

1. `intro`, when supplied, is rendered as emphasized primary text.
2. Every source is rendered in its own vertical group.
3. The source row is an outline `Button` configured as a full-width link.
4. The row label combines `value`, a middle dot separator, and `label`.
5. `where`, when supplied, appears below the row in secondary text.
6. `note`, when supplied, appears after all source groups in secondary text.

Source labels are explicitly allowed to wrap. This prevents a long figure and publication name from being clipped by a fixed compact button height or by the tooltip’s rounded boundary. The external-link icon remains aligned at the row’s trailing edge.

## Interaction Flow

```mermaid
sequenceDiagram
    participant User as User
    participant Trigger as Info trigger
    participant Tooltip as Floating Tooltip
    participant Rows as Source rows
    participant Browser as New browser tab
    User->>Trigger: Hover or focus
    Trigger->>Tooltip: Open immediately
    Tooltip-->>User: Show introduction and source rows
    User->>Rows: Move pointer into tooltip content
    Rows-->>Tooltip: Keep overlay usable through safe pointer path
    User->>Rows: Select a source row
    Rows->>Browser: Open selected href in a new tab
    User->>Trigger: Click info icon
    Trigger->>Browser: Open first source href in a new tab
```

`delayDuration` is set to zero, so the tooltip opens without an intentional delay. The floating-tooltip primitive is responsible for the safe pointer transition into the content; Source Tooltip Ui only supplies the content and placement configuration.

## Source Presentation Process

```mermaid
flowchart TD
    Start["Receive props"] --> HasFirst{{"Has a first source?"}}
    HasFirst -->|"Yes"| Configure["Configure floating tooltip"]
    HasFirst -->|"No"| Invalid["No valid trigger destination"]
    Configure --> IntroCheck{{"Intro supplied?"}}
    IntroCheck -->|"Yes"| RenderIntro["Render intro"]
    IntroCheck -->|"No"| SourceLoop["Iterate sources"]
    RenderIntro --> SourceLoop
    SourceLoop --> RenderRow["Render wrapped source row"]
    RenderRow --> WhereCheck{{"Where supplied?"}}
    WhereCheck -->|"Yes"| RenderWhere["Render research location"]
    WhereCheck -->|"No"| MoreSources{{"More sources?"}}
    RenderWhere --> MoreSources
    MoreSources -->|"Yes"| SourceLoop
    MoreSources -->|"No"| NoteCheck{{"Note supplied?"}}
    NoteCheck -->|"Yes"| RenderNote["Render note"]
    NoteCheck -->|"No"| Ready["Tooltip ready"]
    RenderNote --> Ready
```

The empty-source branch is a caller contract issue rather than an internal fallback. Consumers should avoid mounting the component until there is a primary source, or provide a source list with a valid first entry.

## Navigation and Security Behavior

Each source-row button passes link properties that target a new tab and use `rel="noopener noreferrer"`. The trigger link also opens in a new tab and uses `rel="noreferrer"`. This keeps source research separate from the current application view and reduces opener and referrer exposure.

The component does not inspect or transform `href`. URL policy, allowed origins, and any application-specific source validation belong to the caller or to the surrounding platform layer.

## Styling and Layout Contract

Source Tooltip Ui deliberately separates styling ownership:

- The host owns the trigger icon appearance through `iconClassName`.
- The tooltip content uses OpenFrame design-token classes and is intended to remain visually consistent when rendered through a portal outside host-scoped styles.
- Source rows use full width, left-aligned text, compact vertical padding, and normal whitespace so publication names can grow vertically instead of being cut off.
- Secondary metadata uses the design system’s secondary text color.
- The tooltip is placed above the trigger with `side="top"`.

The source label should remain concise even though wrapping is supported. Excessively verbose labels increase tooltip height and make scanning multiple sources harder.

## Accessibility Considerations

- The trigger anchor has the accessible name `Source research`.
- Source rows are interactive links presented through the shared button component, giving keyboard users a direct route to each source.
- Visible text identifies the cited value and publication rather than relying on the external-link glyph alone.
- The optional `where` text provides context for locating a figure after the user opens the source.
- Consumers should provide meaningful `value` and `label` text and should not rely on `href` as the only source description.

## Usage Pattern

The following example shows the data shape expected by the component. It is illustrative and does not define an additional module API.

```tsx
<SourceTooltip
  intro="The total combines the two reported segments."
  sources={[
    {
      value: "$121.2B",
      label: "Annual report",
      where: "Revenue section, table 3, total column",
      href: "https://example.com/research/annual-report",
    },
  ]}
  note="Figures cover the company fiscal year."
  iconClassName="size-4 text-muted-foreground"
  triggerAnchorProps={{ "data-no-nav": true }}
/>
```

In production documentation or application code, replace the illustrative destination with a verified research URL. `triggerAnchorProps` is appropriate when a host has a parent-level navigation handler that should not intercept this external source action.

## Operational Guidance

### Providing Sources

- Order `sources` with the preferred or primary source first.
- Keep `label` short enough to scan in a compact tooltip.
- Populate `where` whenever a report contains multiple tables, figures, or columns.
- Use stable, unique `href` values within the source list.
- Ensure the source value displayed in `value` matches the cited figure in the destination.

### Embedding In Host Content

Place Source Tooltip Ui next to the figure or statement it supports. The inline span trigger is intended to sit inside existing text flow rather than occupy a separate block. Let the host determine icon size and color through `iconClassName`, but avoid overriding the tooltip content’s design-token classes unless the application has a deliberate design-system extension.

### Handling Dynamic Data

When source data is loaded asynchronously, render the component only after a non-empty source list is available. If the application can receive malformed or incomplete records, validate the primary source before passing it to the component because the component assumes `sources[0].href` exists.

## Failure Modes and Troubleshooting

| Symptom | Likely cause | Resolution |
| --- | --- | --- |
| The trigger fails to navigate | `sources` is empty or the first source has an unusable destination | Supply a valid first `SourceRef` before mounting. |
| A source name is clipped | Host styles override wrapping or compact row layout | Preserve normal whitespace and the component’s auto-height row styles. |
| The tooltip is delayed | The shared floating-tooltip behavior was changed elsewhere | Confirm that the Source Tooltip instance still receives `delayDuration={0}`. |
| A parent navigation handler fires | The host intercepts anchor clicks | Pass the host’s supported opt-out attribute through `triggerAnchorProps`. |
| The research location is unclear | `where` is omitted or too vague | Describe the report, table or figure, and column containing the value. |
| The source opens in the current tab | Link properties were replaced by a wrapper or custom button implementation | Preserve the new-tab target and security relationship supplied by Source Tooltip Ui. |

## Dependency Summary

Source Tooltip Ui is part of the `openframe-frontend-core-components` area and is supplied by the `@flamingo-stack/openframe-frontend-core` npm artifact consumed by this frontend. Its direct implementation dependencies are:

- `lucide-react` for `ExternalLink` and `Info`.
- The frontend core embed-shim link primitive.
- The shared core `Button` component.
- The shared core `FloatingTooltip` component.
- React types for `ReactNode` and anchor attributes.

The component has no data-fetching, state-management, or backend dependency. Its runtime behavior is determined by the supplied source records and by the shared tooltip, button, and link primitives.

## Extension Boundaries

Changes should remain focused according to the concern being modified:

- Change source data semantics in `SourceRef` and its callers.
- Change trigger placement or overlay behavior through `FloatingTooltip` configuration or the shared primitive.
- Change row interaction and link semantics through `Button` and link properties.
- Change icon presentation through `iconClassName` and host styles.
- Change source credibility context through `intro`, `where`, and `note` content.

A new source-resolution service or URL policy should not be embedded in this presentational component. Keeping those concerns outside Source Tooltip Ui preserves its portability across citations, cards, reports, and chat-related surfaces.
