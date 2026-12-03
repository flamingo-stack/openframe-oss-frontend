# Ui Info Card

The Ui Info Card module provides a compact, reusable presentation surface for labeled values, optional progress, loading states, copy actions, and supporting attribution. It is implemented in the shared OpenFrame frontend core library and consumed by the OpenFrame frontend application.

The module currently exposes the `InfoCardSkeletonShape` type as its indexed core component. The same source file also contains the `InfoCard` renderer and its supporting data contracts, header, footer, and value-row implementations.

## Module Location And Ownership

- **Consumer:** OpenFrame OSS Frontend, under the web application component tree.
- **Library implementation:** OpenFrame OSS Library, `openframe-frontend-core`.
- **Source file:** [`info-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/info-card.tsx)
- **Primary role:** Render a consistent information card while preserving the card structure during asynchronous reads.

## Purpose And Responsibilities

Ui Info Card is responsible for:

- Presenting an optional title, subtitle, and icon.
- Rendering one or more labeled values with divider lines.
- Expanding array-valued items into multiple visual rows while showing the item label only on the first row.
- Providing an inline copy action for values marked as copyable.
- Displaying a threshold-aware progress bar.
- Rendering an optional footer with an icon, text, logo, and external resource link.
- Producing a stable skeleton during page-level or component-level loading.
- Forwarding `data-*` markers to the card root through the loading-scope integration.

It does not fetch data, interpret domain records, or decide when a read should begin. Callers provide `InfoCardData`, choose the loading state, and optionally describe the loading shape.

## Architecture Overview

The card is a presentation component assembled from the shared UI primitives in the frontend core library.

```mermaid
flowchart TD
    Caller["Feature Or Page"] --> Data["InfoCardData"]
    Caller --> Shape["InfoCardSkeletonShape"]
    Data --> Card["InfoCard"]
    Shape --> Card
    Scope["Loading Scope"] --> Card
    Card --> Head["Header Group"]
    Card --> Rows["Value Rows"]
    Card --> Progress["Progress Bar"]
    Card --> Footer["Footer Group"]
    Rows --> Copy["Copy To Clipboard"]
    Rows --> Skeleton["Text Line Skeleton"]
    Head --> Skeleton
    Footer --> Link["External Link"]
```

The implementation keeps loaded and loading rendering in one component. The selected shape changes the content of rows and static metadata, but not the outer card frame or the layout groups.

## Data Model

### Info Card Data

The card data contract contains these fields:

| Field | Type | Behavior |
| --- | --- | --- |
| `title` | Optional string | Rendered as the primary heading line. |
| `subtitle` | Optional string | Rendered below the title as secondary text. |
| `icon` | Optional React node | Rendered beside the title, or beside the subtitle when no title exists. |
| `items` | Array of item records | Supplies the labeled values shown in the card body. |
| `progress` | Optional progress record | Adds a progress bar after the value rows. |
| `footer` | Optional footer record | Adds a separated footer below the content. |

Each item record contains:

- `label`: Optional text displayed to the left of the divider.
- `value`: A string or an array of strings.
- `copyable`: Optional flag that adds an inline copy button.
- `icon`: Optional trailing icon rendered beside the first value row for the item.

Array values are intentionally flattened into separate rows. The label and icon appear only on the first row, allowing a single logical item to represent multiple related values without repeating its label.

### Progress Data

The optional progress record contains:

- `value`: The current numeric progress value.
- `warningThreshold`: Optional threshold at which warning styling begins.
- `criticalThreshold`: Optional threshold at which critical styling begins.
- `inverted`: Optional flag for metrics where higher values are favorable and lower values are critical.

The Ui Info Card passes threshold and inversion settings directly to the shared Progress Bar component. The card therefore delegates tone selection and progress visualization rather than duplicating that logic.

### Footer Data

The optional footer supports:

- `icon`: A leading icon beside the footer text.
- `text`: The primary footer message.
- `logo`: A trailing logo or icon aligned to the right.
- `link`: An optional external resource with an `href` and optional display label.

When no link label is supplied, the displayed label is derived from the URL by removing its HTTP or HTTPS protocol prefix.

## Loading Model

Ui Info Card has two loading inputs:

1. The explicit `loading` property on the card.
2. The surrounding loading scope, when the card is inside a loading scope and has no items yet.

The effective loading state is true when either source indicates that the card is still being read. This makes the component useful both for a directly controlled request and for a page-level loading boundary.

```mermaid
flowchart TD
    Start["Render Card"] --> Explicit{"Explicit Loading?"}
    Explicit -->|"Yes"| Loading["Use Skeleton Shape"]
    Explicit -->|"No"| Scope{"Loading Scope And No Items?"}
    Scope -->|"Yes"| Loading
    Scope -->|"No"| Loaded["Render Data Items"]
    Loading --> Stable["Preserve Card Structure"]
    Loaded --> Stable
```

### Skeleton Shape

`InfoCardSkeletonShape` describes what remains visible while values are unavailable:

- `rows`: A row count or an array of label placeholders. The default count is three.
- `unlabelledRows`: When numeric rows are used, controls whether labels are omitted.
- `title`: `true` draws a title bar, a string draws real title text, and `false` omits the title.
- `subtitle`: Behaves like `title` for the subtitle line.
- `progress`: Controls whether a progress skeleton is included.
- `footer`: `true` draws a footer bar, footer data draws the footer as real content, and `false` omits it.
- `icon`: Keeps a known icon visible during loading.

The shape is merged with values from `data`. Consequently, callers can preserve known metadata, such as a title or icon, while replacing only data that is still being read.

### Loading Row Semantics

A loading row uses the following label conventions:

- `undefined`: The label is not available yet, so a label skeleton is drawn.
- `null`: The row has no label.
- A string: The label is already known and is drawn as real text.

Every loading value is represented by a value skeleton. Icons and copy buttons are suppressed until the value is available.

The card root receives `aria-hidden` while loading. This prevents incomplete placeholder content from being announced as if it were final data.

## Rendering And Data Flow

```mermaid
sequenceDiagram
    participant Caller
    participant Card as InfoCard
    participant Scope as Loading Scope
    participant Rows as Value Rows
    participant Clipboard as Copy Hook
    participant Progress as Progress Bar

    Caller->>Card: Provide data, shape, and loading option
    Card->>Scope: Read ambient loading state
    Scope-->>Card: Scope state
    Card->>Card: Resolve effective loading state
    alt Loading
        Card->>Card: Build rows from skeleton shape
        Card->>Rows: Render label and value skeletons
        Card->>Progress: Render loading progress when requested
    else Loaded
        Card->>Card: Flatten item values into rows
        Card->>Rows: Render labels, values, icons, and actions
        opt Progress configured
            Card->>Progress: Render value and thresholds
        end
    end
    opt Value is copyable
        Rows->>Clipboard: Copy selected value
        Clipboard-->>Rows: Copied state
    end
```

## Visual Structure

The rendered card has four conceptual layers:

1. **Frame:** A full-width bordered card with rounded corners, a card surface, and hidden overflow.
2. **Content group:** A padded vertical group containing the header and body.
3. **Body group:** Value rows followed by an optional progress bar.
4. **Footer group:** A top divider and padded footer content when footer data or a footer skeleton is present.

The header and body are separate groups. The title and subtitle are tightly stacked, while the body uses a smaller row gap. This preserves the intended information hierarchy and keeps cards with no header compact.

```mermaid
flowchart TD
    Frame["Card Frame"] --> Content["Padded Content"]
    Content --> Header["Title And Subtitle"]
    Content --> Body["Rows And Progress"]
    Frame --> Footer["Optional Footer"]
    Body --> Row["Label Divider Value"]
    Row --> Action["Optional Copy Action"]
```

## Value Rows And Copy Actions

Each loaded value row contains:

- A non-wrapping label.
- A flexible divider.
- A value area constrained to a maximum width.
- An optional trailing icon.
- An optional inline copy button.

Long titles and subtitles are truncated and retain their full text through a `title` attribute. Values are also truncated visually while remaining selectable, so users can select the full value where the browser permits it.

Copy behavior is local to each value row. The row obtains `copy` and `copied` state from the shared `useCopyToClipboard` hook. The button changes from the copy glyph to a success check glyph after the copy operation reports success. Its accessible name identifies the item label and value position, using a generic “value” label when no label was supplied.

## Footer And External Resources

The footer is separated from the body with a border and can show both a primary attribution line and a secondary link. The link:

- Opens in a new browser tab.
- Uses `noopener noreferrer` for opener isolation.
- Truncates long labels visually.
- Defaults to the URL without its protocol when no explicit label is supplied.

The footer can also be represented by a skeleton. This allows a caller to communicate that attribution data is still being read without changing the card's overall height model.

## Integration Boundaries

Ui Info Card is a leaf-level UI module. Its surrounding feature supplies domain-specific values, while the shared primitives supply behavior and visual consistency.

| Boundary | Responsibility |
| --- | --- |
| Feature or page | Fetch data, map domain objects to `InfoCardData`, and choose loading behavior. |
| Ui Info Card | Arrange metadata, rows, progress, footer content, and loading placeholders. |
| Loading Scope | Provide ambient read state for cards whose item list has not arrived. |
| Copy To Clipboard hook | Perform copying and expose copied feedback. |
| Progress Bar | Render progress, warning, critical, and inverted states. |
| Text Line Skeleton | Render title, label, value, and footer placeholders. |
| Link shim | Provide the application-compatible external link primitive. |

Related shared UI concepts include the separate Info Card Row, Info Row, Info Section, and Dashboard Info Card modules. They serve neighboring presentation use cases, but Ui Info Card owns the specific loading-preserving card structure documented here.

## Accessibility Behavior

The implementation includes several accessibility-oriented details:

- The loading card is marked `aria-hidden` while its content is incomplete.
- Copy buttons use explicit `aria-label` text rather than relying on an icon alone.
- External links use standard link semantics and a visible label.
- Truncated title, subtitle, and value text retain their complete content through browser tooltips.
- Buttons are actual button controls with a defined button type, preventing accidental form submission when embedded in a form.

Callers should provide meaningful labels and avoid exposing secrets or sensitive values through copyable rows unless that behavior is intentional.

## Usage Guidance

Use Ui Info Card when a compact set of related values should remain visually stable while data loads. It is particularly suitable for:

- Detail summaries.
- Resource or account metadata.
- Health or quota summaries with a progress indicator.
- Attribution blocks with an external source link.
- Cards whose layout must not jump between loading and loaded states.

Prefer another specialized card when the content requires domain-specific actions, dense tabular interaction, media, or complex navigation. Ui Info Card does not provide data fetching, pagination, editing, or domain actions beyond copying a displayed value and following the optional footer link.

## Maintenance Notes

When changing this module, preserve these invariants:

1. Loading and loaded cards should retain the same frame and group structure.
2. Array-valued items should continue to render one row per value.
3. Labels and item icons should remain attached only to the first row of a multi-value item.
4. Copy actions should remain unavailable for placeholder values.
5. Progress threshold and inversion settings should continue to be delegated to Progress Bar.
6. Footer links should retain safe new-tab attributes.
7. `data-*` markers should remain attached to the card root through the loading-scope helper.
8. Placeholder content should remain hidden from assistive technology while loading.

The source of truth for implementation details, class tokens, and exact prop definitions is the shared library file linked in the module location section.
