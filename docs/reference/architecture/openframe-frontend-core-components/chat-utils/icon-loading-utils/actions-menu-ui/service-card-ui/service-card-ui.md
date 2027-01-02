# Service Card Ui

The Service Card Ui module provides a reusable React card for displaying service connection details, credentials, identifiers, and related values. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications in OpenFrame OSS Frontend.

The component combines a structured header, optional service tag, value rows, loading placeholders, secret masking, copy actions, and optional new-tab navigation. Its implementation is client-side because row state and interaction hooks are managed in the browser.

## Module Context

Service Card Ui is part of the shared UI component collection in OpenFrame Frontend Core. The current frontend consumes the library from the pinned package preview version `0.0.1124`.

The implementation is maintained in the OpenFrame OSS Library repository:

- [Service Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/service-card.tsx)

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] -->|"uses pinned package"| Library["OpenFrame Frontend Core"]
    Library --> Card["Service Card Ui"]
    Card --> Rows["Service Card Rows"]
    Card --> Loading["Loading Scope and Skeletons"]
    Card --> Interactions["Copy, Reveal, and Open Actions"]
```

## Responsibilities

Service Card Ui is responsible for:

- Rendering a bordered card with a title, optional subtitle, optional icon, and optional outline tag.
- Rendering an ordered collection of labeled or unlabeled service values.
- Providing default copy behavior for every row unless row actions override it.
- Providing reveal and hide controls for rows marked as secret.
- Providing an external-link action when a row has an `href`.
- Masking secret values until the user explicitly reveals them.
- Showing loading skeletons consistently for the card header, tag, row labels, and row values.
- Preserving host-provided `data-*` markers on the card root through the loading-item integration.
- Truncating long values while exposing the full value through a tooltip, except when a secret is masked.

It does not fetch service data, decide which rows to display, validate credentials, or define the destination behavior for navigation. Those concerns belong to the host application and the shared hooks or runtime services used by the component.

## Component Architecture

The module exposes the card component and the data contracts used to describe its rows and tags. The row renderer is an internal implementation detail that applies the same value-box layout in loaded and loading states.

```mermaid
flowchart TD
    Props["Service Card Props"] --> Card["Service Card"]
    Card --> Header["Header"]
    Card --> RowList["Ordered Row List"]
    Header --> Icon["Custom Icon or OpenFrame Logo"]
    Header --> Title["Title and Optional Subtitle"]
    Header --> Tag["Optional Service Card Tag"]
    RowList --> RowItem["Service Card Row Item"]
    RowItem --> Label["Optional Label Column"]
    RowItem --> ValueBox["Value Box"]
    ValueBox --> Value["Plain or Masked Value"]
    ValueBox --> Actions["Reveal, Copy, and Open Actions"]
```

### Service Card

`ServiceCard` is the public visual container. It accepts the card title, optional descriptive text, optional icon and tag, and the rows to display. If no icon is provided, it renders the OpenFrame logo with theme-aware colors.

The card root uses the shared class-name merger and loading-item helper. This allows consumers to provide additional classes and `data-*` markers without replacing the component's base layout or loading metadata.

### Service Card Row

`ServiceCardRow` describes one displayed value:

| Property | Type | Behavior |
| --- | --- | --- |
| `label` | `string` | Optional label rendered in the fixed-width label column. An empty string is meaningful during loading and produces a label skeleton. |
| `value` | `string` | Value rendered in the row's value box. |
| `href` | `string` | Enables the open action by default and is passed to the shared new-tab navigation helper. |
| `copyValue` | `string` | Optional alternate value copied to the clipboard. |
| `isSecret` | `boolean` | Masks the value until the reveal control is activated. |
| `monospace` | `boolean` | Applies a monospace font to the value box. |
| `actions` | `ServiceCardRowAction` | Overrides the row's default action set. |

Rows are rendered in the order supplied by the caller. Their React keys are based on array position, so callers should keep row ordering stable when values update.

### Service Card Row Action

`ServiceCardRowAction` contains three optional flags:

- `copy`: show or hide the copy action.
- `open`: show or hide the open-in-new-tab action.
- `reveal`: show or hide the reveal action.

The default action policy is copy enabled for every row, open enabled when `href` exists, and reveal enabled when `isSecret` is true. Providing `actions` merges over those defaults, allowing a caller to explicitly disable an action or enable a control when the associated row metadata supports it.

### Service Card Tag

`ServiceCardTag` currently contains a single `label` string. When present, the tag is rendered with the shared outline `Tag` component. The tag participates in the card's loading state and delegates its loading presentation to that component.

## Rendering And Layout

The card uses a responsive, compact layout:

- The outer frame is a rounded, bordered card with card-background and padding tokens.
- The header places the icon and text on the left and the optional tag on the right.
- The title and subtitle are wrapped by `TruncateText` so long headings do not expand the card indefinitely.
- Each row uses a flexible value box beside an optional fixed-width label column.
- Value-box actions remain in a non-shrinking action area so controls stay usable when values are long.
- `monospace` affects only the value box, not the label or actions.

```mermaid
flowchart TD
    CardFrame["Card Frame"] --> CardHeader["Header Row"]
    CardHeader --> ServiceIdentity["Icon, Title, and Subtitle"]
    CardHeader --> ServiceTag["Optional Outline Tag"]
    CardFrame --> Rows["Rows with Vertical Spacing"]
    Rows --> LabelColumn["Optional Fixed Label Column"]
    Rows --> FlexibleValue["Flexible Value Box"]
    FlexibleValue --> TextRegion["Truncated Text Region"]
    FlexibleValue --> ActionRegion["Non-Shrinking Action Region"]
```

## Interaction And Data Flow

The component is display-oriented: the host supplies already-resolved row data, while the card coordinates local presentation state and shared interaction services.

```mermaid
sequenceDiagram
    participant Host as Host View
    participant Card as Service Card Ui
    participant Row as Row Item
    participant Hooks as Shared Hooks
    participant Runtime as Chat Runtime
    participant Browser as Browser
    Host->>Card: Provide title, rows, and loading state
    Card->>Hooks: Read loading scope
    Card->>Row: Render each row
    Row->>Hooks: Track truncation and clipboard state
    Row->>Row: Mask secret values when not revealed
    Host->>Row: User activates an action
    alt copy action
        Row->>Hooks: Copy selected value
        Hooks-->>Row: Report copied state
    else reveal action
        Row->>Row: Toggle local revealed state
    else open action
        Row->>Runtime: Resolve new-tab navigation
        Runtime->>Browser: Open row href in a new tab
    end
```

### Copy Behavior

The copy handler copies `copyValue` when it is supplied; otherwise it copies `value`. The shared clipboard hook exposes a transient `copied` state, which changes the copy icon to a success check icon. The action remains disabled while loading.

### Secret Behavior

A secret row displays bullet characters derived from the value length, capped at twelve bullets. The raw value is not placed in the tooltip while it is masked. Once revealed, the value is displayed and a truncation tooltip may be enabled if the rendered value does not fit.

Reveal state belongs to the individual row instance. It is not persisted and is reset when that row component is remounted.

### Open Behavior

The open action is available by default only when `href` is present. Activation delegates to `executeNewTabNavigation` with the chat runtime and the supplied destination. The card does not construct, normalize, or validate the URL itself.

## Loading Behavior

Loading is controlled by one effective switch: the explicit `loading` prop or the surrounding loading scope. When either is active:

- The title is replaced by a heading skeleton only when the title is empty.
- An empty subtitle is represented by a subtitle skeleton.
- The tag delegates its loading presentation to `Tag`.
- A row label is shown as a skeleton when the row has a label slot, including an empty label.
- Every row value becomes a skeleton inside the row's normal value box.
- Row actions remain visible but are disabled and removed from keyboard navigation.
- Secret values are not exposed during loading.

This design keeps the card's frame and row geometry stable while values are being read. It also ensures that the same value box is used after loading rather than swapping in a separate placeholder layout.

```mermaid
stateDiagram-v2
    [*] --> Loaded
    Loaded --> Loading: loading prop or loading scope active
    Loading --> Loaded: values available
    Loaded --> SecretMasked: secret row not revealed
    SecretMasked --> SecretRevealed: reveal activated
    SecretRevealed --> SecretMasked: hide activated
    Loading --> Loading: actions disabled and values skeletonized
```

## Accessibility And Safety Details

- Action buttons have explicit accessible labels such as `Reveal`, `Hide`, `Copy value`, and `Open link`.
- Loading actions are disabled and receive a negative tab index so placeholder controls do not receive keyboard focus.
- Secret values avoid a native tooltip while masked, preventing accidental disclosure on hover.
- Value text is truncated visually, while a tooltip is enabled only when truncation is detected.
- The open action uses the shared navigation helper rather than directly manipulating browser navigation from the card.
- The card accepts `data-*` markers, which supports testing and host-level loading instrumentation.

## Dependencies And Ownership

The module is assembled from shared OpenFrame Frontend Core primitives and hooks:

| Dependency area | Used for |
| --- | --- |
| Chat runtime context | Supplying runtime information to new-tab navigation. |
| UI truncation hook | Detecting whether a value needs a tooltip. |
| Clipboard hook | Copying values and reporting transient copied state. |
| Loading scope | Combining page-level and component-level loading state. |
| Shared button, tag, tooltip, truncation, and skeleton components | Consistent interaction, typography, and loading visuals. |
| OpenFrame and interface icons | Default branding and reveal, copy, success, and external-link affordances. |
| Class-name utility | Merging the base card classes with caller-supplied classes. |

The source file belongs to the OpenFrame OSS Library repository, while this frontend consumes the published frontend-core artifact. Changes to the implementation should therefore be reviewed as library changes and verified against the consuming application.

## Usage Guidance

When integrating Service Card Ui:

1. Provide a stable title and an ordered `rows` array.
2. Mark credentials, tokens, or other sensitive values with `isSecret`.
3. Use `copyValue` when the user-visible value differs from the value that should enter the clipboard.
4. Supply `href` only for destinations that should expose an open action.
5. Use `actions` to remove defaults when a row should be display-only.
6. Use `loading` for local reads, or place the card inside the shared loading scope when the entire view is loading.
7. Keep labels concise because the label column is intentionally fixed-width.
8. Do not rely on the card to fetch, redact, or validate values before rendering; prepare those concerns in the host view.

## Failure Modes And Boundaries

The component has deliberately narrow boundaries:

- A missing `href` prevents the open action from rendering and does not produce an error.
- Calling the open handler without a destination is a no-op.
- A missing icon falls back to the OpenFrame logo.
- A missing label removes the label column after loading, allowing the value box to use the available width.
- A long value is visually truncated rather than allowed to change the row layout.
- Clipboard failures and navigation failures are delegated to their shared services; the card does not define additional error UI.
- Loading disables actions but does not remove them, preserving the final row geometry.

## Maintenance Notes

The most important invariants are the shared row layout between loaded and loading states, the default action policy, and the prevention of secret leakage through tooltips. Any change to row rendering should preserve those invariants and should be checked for keyboard behavior, responsive layout, and masked-value disclosure.
