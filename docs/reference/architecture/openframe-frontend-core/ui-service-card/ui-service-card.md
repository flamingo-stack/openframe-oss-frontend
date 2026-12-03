# Ui Service Card

The Ui Service Card module provides a reusable, presentation-focused card for displaying a service's connection details, credentials, links, and metadata. It is implemented by the `@flamingo-stack/openframe-frontend-core` library and consumed by the OpenFrame OSS Frontend application through the library's shared UI component layer.

The card combines a service header, optional icon and tag, a sequence of labeled value rows, loading placeholders, and per-row actions. It is intentionally data-driven: the host supplies the title, optional subtitle, rows, and action configuration, while the component owns layout, masking, copying, truncation handling, navigation, and loading behavior.

## Module Location And Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined directly in this repository:

- **Artifact:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`service-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/service-card.tsx)
- **Runtime consumer:** OpenFrame OSS Frontend applications, including `apps/web`
- **Role in this application:** shared UI component used wherever service details need a consistent card presentation

The component is part of the library dependency pinned for this frontend. The frontend application provides the surrounding runtime, including chat navigation services and clipboard behavior, while the library component provides the visual and interaction contract.

## Responsibilities

Ui Service Card is responsible for:

1. Rendering a service identity with a title, optional subtitle, icon, and tag.
2. Rendering service fields as consistently sized value boxes.
3. Masking secret values until a user explicitly reveals them.
4. Copying either the displayed value or an application-supplied alternate copy value.
5. Opening row links through the shared runtime-aware new-tab navigation helper.
6. Showing a tooltip only when a loaded value is truncated.
7. Rendering row-specific skeletons while values are loading.
8. Preserving the card and row structure during loading so the page does not shift unnecessarily.
9. Exposing `data-*` markers on the card root through the shared loading-scope mechanism.

It does not fetch service data, validate credentials, decide which rows to display, or perform an API mutation. Those responsibilities remain with the host feature.

## Architecture Overview

```mermaid
flowchart LR
    Host["Frontend Feature"] --> Props["ServiceCard Props"]
    Props --> Card["ServiceCard"]
    Card --> Header["Header And Identity"]
    Card --> Rows["ServiceCardRowItem"]
    Rows --> Mask["Secret Masking"]
    Rows --> Clipboard["Clipboard Hook"]
    Rows --> Navigation["Runtime-Aware Navigation"]
    Rows --> Tooltip["Truncation Tooltip"]
    Card --> Loading["Loading Scope And Skeletons"]
    Library["OpenFrame Frontend Core"] --> Card
    Runtime["Chat Runtime"] --> Navigation
```

The host feature constructs `ServiceCardProps`. `ServiceCard` renders the frame and header, then maps every row to an internal row renderer. The row renderer combines local reveal state with shared hooks and UI primitives. Runtime navigation is deliberately delegated to the shared navigation helper so links behave consistently with the rest of the application.

## Component Structure

### ServiceCard

`ServiceCard` is the exported top-level component. It renders:

- A bordered card surface with OpenFrame design-system colors.
- A header containing the icon and text block.
- An optional outline tag aligned to the top of the card.
- One `ServiceCardRowItem` for each entry in `rows`.

When no `icon` is supplied, it uses the OpenFrame logo with the primary accent and primary text colors. The title and subtitle use `TruncateText`, allowing long service names to fit within the header without breaking the card layout.

The component combines the explicit `loading` prop with the ambient loading scope. Consequently, a parent loading scope can put the card into loading mode without every caller passing `loading` individually.

### ServiceCardRowItem

`ServiceCardRowItem` is the internal renderer for a single row. It owns:

- The row label column.
- The value box and optional monospace styling.
- Secret reveal state.
- Copy feedback state.
- Truncation measurement.
- Tooltip visibility.
- Reveal, copy, and open actions.

The row's actions are resolved once from the row definition. Copy is enabled by default, while open and reveal are inferred from `href` and `isSecret` unless explicitly overridden.

### Supporting Primitives

The module composes shared library primitives rather than implementing equivalents locally:

- `Button` supplies accessible icon-button behavior.
- `Tag` renders the optional service tag and its loading state.
- `TruncateText` presents title and subtitle text consistently.
- `FloatingTooltip` provides accessible overflow detail for loaded values.
- `TextLineSkeleton` renders title, subtitle, label, and value placeholders.
- `useLoadingScope` and `loadingItemProps` coordinate loading state and markers.
- `useCopyToClipboard` handles clipboard writes and copied feedback.
- `useIsTruncated` detects whether a value needs a tooltip.
- `useChatRuntime` supplies the runtime used by new-tab navigation.

## Public Types And Props

### ServiceCardRowAction

`ServiceCardRowAction` controls the action buttons shown for a row.

| Property | Type | Default Behavior | Description |
| --- | --- | --- | --- |
| `copy` | `boolean` | `true` | Shows a button that copies the row's copy value or displayed value. |
| `open` | `boolean` | `true` when `href` exists | Shows a button that opens the row link in a new tab. |
| `reveal` | `boolean` | `true` when `isSecret` is true | Shows a button that toggles secret masking. |

Explicit values in `actions` override the inferred defaults. This allows a caller to suppress copying, opening, or revealing for a particular row.

### ServiceCardRow

`ServiceCardRow` describes one displayed field.

| Property | Type | Description |
| --- | --- | --- |
| `label` | `string \| undefined` | Optional label displayed in the fixed-width label column. |
| `value` | `string` | Value rendered in the value box and used as the default copy payload. |
| `href` | `string \| undefined` | Link opened by the open action when present. |
| `copyValue` | `string \| undefined` | Alternate clipboard payload, useful when the visible value is formatted. |
| `isSecret` | `boolean \| undefined` | Masks the value and enables reveal by default. |
| `monospace` | `boolean \| undefined` | Applies monospace styling to the value box. |
| `actions` | `ServiceCardRowAction \| undefined` | Overrides the row's inferred action set. |

A row without a label uses the full available width for its value box. During loading, an explicitly present empty label is treated as a label that is still being read and receives a skeleton.

### ServiceCardTag

`ServiceCardTag` contains one `label` string. When supplied, the tag is rendered with the shared `Tag` component using the outline variant. The tag remains structurally present during loading so its own skeleton can occupy the same space.

### ServiceCardProps

`ServiceCardProps` defines the card-level contract.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `title` | `string` | Yes | Service name shown in the header. An empty value produces a title skeleton while loading. |
| `subtitle` | `string \| undefined` | No | Secondary service description or context. An empty value produces a subtitle skeleton while loading. |
| `icon` | `React.ReactNode` | No | Custom service icon. The OpenFrame logo is used when omitted. |
| `tag` | `ServiceCardTag \| undefined` | No | Optional status or classification tag. |
| `rows` | `ServiceCardRow[]` | Yes | Ordered service fields rendered below the header. |
| `loading` | `boolean \| undefined` | No | Explicitly places the card in loading mode. |
| `className` | `string \| undefined` | No | Additional classes applied to the card root. |
| `data-*` | `unknown` | No | Arbitrary data markers accepted on the card root and processed by loading markers. |

## Rendering And Layout

The card uses a stable two-column row layout:

- The label column is fixed to a compact width and grows slightly at the medium content breakpoint.
- The value box expands to consume remaining width.
- Actions stay in a non-shrinking action group on the right.
- Long values are clipped with truncation rather than forcing horizontal overflow.
- Rows are separated with consistent vertical spacing.

The value box uses a bordered background surface and a fixed height. This gives loaded and loading rows the same visual footprint, which is important when service values arrive asynchronously.

```mermaid
flowchart TD
    Card["Card Surface"] --> Header["Header"]
    Header --> Identity["Icon, Title, Subtitle"]
    Header --> Tag["Optional Tag"]
    Card --> RowList["Row List"]
    RowList --> Label["Optional Label Column"]
    RowList --> Value["Value Box"]
    Value --> Text["Value Or Skeleton"]
    Value --> Actions["Reveal, Copy, Open"]
```

## Action Behavior

### Reveal

Reveal is intended for secret values such as tokens or passwords. A secret starts masked using up to twelve bullet characters. The original value is retained in component state and is shown only after the user activates the reveal button.

The reveal button:

- Uses an eye icon while the value is masked.
- Uses an eye-off icon while the value is visible.
- Changes its accessible label between `Reveal` and `Hide`.
- Is disabled and removed from keyboard tab order while loading.

### Copy

Copy uses `copyValue` when it is provided; otherwise it copies `value`. The button reports success through a check icon and uses the row label in its accessible name when available. Copying does not require the value to be revealed, so callers should use `copyValue` deliberately for sensitive data and choose row actions according to the intended security model.

### Open

The open action is available when the row has an `href`, unless the caller disables it explicitly. It invokes `executeNewTabNavigation` with the current chat runtime and the row URL. The component does not directly manipulate browser navigation, allowing the host runtime to apply its normal navigation policy.

## Loading Behavior

Loading is controlled by either the card's `loading` prop or the nearest loading scope. The effective state is the logical combination of those sources, so a loading parent can control cards consistently while a card can also opt in directly.

The loading contract is intentionally granular:

- The card frame is rendered immediately.
- An empty title becomes a title skeleton.
- An empty subtitle becomes a subtitle skeleton.
- The optional tag delegates loading presentation to `Tag`.
- A row label is skeletonized when the row declares a label, including an empty label placeholder.
- Every row value becomes a skeleton inside the row's normal value box.
- Row actions remain visible for layout stability but are disabled and skipped during keyboard navigation.
- Value tooltips and loaded-value rendering are suppressed while loading.

This approach distinguishes between text that is already known and text that is still being read. A non-empty title or subtitle is rendered as real text even if the card is loading, while an empty field receives a placeholder.

```mermaid
stateDiagram-v2
    [*] --> Loaded
    [*] --> Loading
    Loaded --> Loading: loading prop or scope becomes true
    Loading --> Loaded: values become available
    state Loading {
        [*] --> PreserveFrame
        PreserveFrame --> SkeletonValues
        SkeletonValues --> DisabledActions
    }
```

## Value Truncation And Tooltip Rules

The row measures the value element with `useIsTruncated`. A floating tooltip is enabled only when:

1. The value is loaded.
2. The rendered text is actually truncated.
3. A secret is either not secret or has been revealed.

Masked secrets never expose their raw value through the tooltip. This is an intentional security behavior: the component avoids the previous class of leaks where hover metadata could reveal a secret even though the visible value was masked.

## Interaction Flow

```mermaid
sequenceDiagram
    participant Host as Host Feature
    participant Card as ServiceCard
    participant Row as Row Renderer
    participant User as User
    participant Runtime as Chat Runtime

    Host->>Card: Provide title, rows, and loading state
    Card->>Row: Render each service row
    Row-->>User: Display value and available actions
    User->>Row: Select reveal for a secret
    Row-->>User: Toggle masked or revealed value
    User->>Row: Select copy
    Row-->>User: Copy configured payload and show confirmation
    User->>Row: Select open
    Row->>Runtime: Request runtime-aware new-tab navigation
    Runtime-->>User: Open the configured destination
```

## Data And Dependency Flow

The component is presentation-only, but it integrates with several shared services.

```mermaid
flowchart TD
    Data["Host-Owned Service Data"] --> RowModel["ServiceCardRow"]
    RowModel --> Display["Rendered Value"]
    RowModel --> CopyValue["Clipboard Payload"]
    RowModel --> Href["Navigation Target"]
    Display --> Secret["Optional Masking"]
    Display --> Measure["Truncation Measurement"]
    CopyValue --> Clipboard["useCopyToClipboard"]
    Href --> NewTab["executeNewTabNavigation"]
    NewTab --> ChatRuntime["useChatRuntime"]
    Display --> Tooltip["FloatingTooltip When Truncated"]
```

### External Data Ownership

The host remains responsible for:

- Reading service details.
- Deciding which fields are safe to display.
- Setting `isSecret` for sensitive fields.
- Supplying a safe `copyValue` when the copied representation differs from the displayed representation.
- Supplying valid, appropriate `href` destinations.
- Selecting loading state and placeholder row structure.

The card does not sanitize or transform service values before display. Sensitive values should therefore be marked and supplied only over the intended authenticated data path.

## Usage Pattern

The following example illustrates the public data shape. It is a TypeScript usage example rather than a complete page implementation.

```tsx
<ServiceCard
  title="Remote Access Service"
  subtitle="Technician connection details"
  tag={{ label: 'Connected' }}
  rows={[
    {
      label: 'Endpoint',
      value: 'https://example.invalid/remote',
      href: 'https://example.invalid/remote',
    },
    {
      label: 'Client ID',
      value: 'client_123456',
      monospace: true,
    },
    {
      label: 'Token',
      value: 'secret-value',
      isSecret: true,
      monospace: true,
      actions: { open: false },
    },
  ]}
/>
```

For loading values, retain the same row structure where possible and use `loading`:

```tsx
<ServiceCard
  title=""
  subtitle=""
  loading
  rows={[
    { label: '', value: '' },
    { label: '', value: '', isSecret: true },
  ]}
/>
```

The example uses an intentionally non-routable documentation domain. Production callers must provide real destinations from their feature configuration and navigation contract.

## Accessibility Considerations

The module supports accessible interaction through shared controls and explicit labels:

- Reveal, copy, and open controls use icon buttons with `aria-label` values.
- Loading controls are disabled and removed from the tab sequence so placeholders are not actionable.
- The copy label includes the row label when available, improving context for screen-reader users.
- The open label distinguishes a row link from a generic action.
- Secret values are not exposed in tooltips while masked.
- Truncated values remain available through a tooltip only when exposing them is appropriate.

Callers should provide meaningful row labels, especially for rows that enable copying or opening. They should also avoid relying on the visible icon alone to communicate service state; the optional tag or subtitle can provide that context.

## Security Considerations

Secret handling is a display concern, not a complete secret-management boundary. The component improves presentation safety by masking secret values and suppressing masked-secret tooltips, but the raw value still exists in the row object and in the component's memory.

When integrating the card:

- Mark credentials and tokens with `isSecret`.
- Do not provide an open action for secret rows unless that behavior is explicitly required.
- Review whether copy should be disabled for a secret row.
- Use `copyValue` only when its contents are intentionally copyable.
- Avoid rendering secrets in labels, subtitles, tags, or error messages.
- Ensure the host obtains service data through the appropriate authenticated channel.

## Extension And Maintenance Guidance

When extending Ui Service Card, preserve the following invariants:

1. Keep loading and loaded rows aligned to the same value-box structure.
2. Do not expose raw secret values through tooltips, native title attributes, or accessible labels.
3. Keep navigation delegated to the shared runtime-aware helper.
4. Keep action buttons disabled and out of the tab order while values are loading.
5. Prefer existing shared UI primitives over local button, tag, tooltip, or skeleton implementations.
6. Preserve the `data-*` marker behavior used by loading-aware list surfaces.
7. Treat `copyValue` as an explicit data contract rather than silently transforming values.

The primary implementation is maintained in the OpenFrame OSS Library source file linked above. Changes to the component's public types or interaction behavior should be reviewed as library API changes because multiple frontend surfaces can consume the artifact.

## Summary

Ui Service Card is a reusable service-details surface with a small public API and a strong set of built-in interaction guarantees. It renders service identity and field values, infers sensible row actions, supports secret masking, integrates with shared clipboard and navigation services, and maintains a stable skeleton layout during asynchronous reads. Its host features own data acquisition and security decisions, while the OpenFrame Frontend Core library owns the component's presentation and interaction consistency.
