# Ui Release Changelog Section

The Ui Release Changelog Section module provides a reusable React section for presenting the entries associated with a product release. It is implemented by the OpenFrame frontend core library and consumed by applications in this repository through the `@flamingo-stack/openframe-frontend-core` package.

The component combines release-entry presentation, optional progressive disclosure, loading-state parity, markdown rendering, and consistent OpenFrame design tokens in one UI primitive.

## Module Scope

The module contains one public component:

- `ReleaseChangelogSection` — renders a titled collection of changelog entries, or a structurally equivalent loading skeleton while its loading scope is active.

The implementation is maintained in the upstream library source file [`release-changelog-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/release-changelog-section.tsx).

## Role in the Frontend

The component is a presentation boundary between release data and the release detail UI. The host supplies a title and an array of `ChangelogEntry` values. The component then applies the standard release-section layout, renders entry titles and descriptions as markdown, and manages optional collapsed or preview-first behavior locally.

```mermaid
flowchart LR
    Host["Release detail host"] --> Section["ReleaseChangelogSection"]
    Section --> Entries["ChangelogEntry array"]
    Section --> Markdown["Markdown renderer"]
    Section --> Disclosure["Collapse or preview disclosure"]
    Section --> Loading["Loading scope and skeleton"]
    Section --> UI["Rendered changelog section"]
```

## Architecture Overview

`ReleaseChangelogSection` is a client-side React component. Its responsibilities are intentionally concentrated at the section level:

1. Read the current loading state from `useLoadingScope`.
2. Render a skeleton when the section is loading.
3. Return no content when the loaded entry list is empty.
4. Maintain the collapsed state when `collapsible` is enabled.
5. Select between full-list and preview-first rendering.
6. Delegate entry title and description rendering to an injectable markdown renderer.
7. Apply shared primitives for badges, buttons, fade previews, and skeleton content.

The component does not fetch release data, mutate release records, or define the `ChangelogEntry` model. Those concerns remain with the host application and the shared product-release types supplied by OpenFrame frontend core.

```mermaid
flowchart TD
    Props["Component props"] --> State["Local disclosure state"]
    Scope["Loading scope"] --> Decision{{"Loading?"}}
    Props --> Decision
    Decision -->|"Yes"| Skeleton["Release section skeleton"]
    Decision -->|"No"| Empty{{"Entries present?"}}
    Empty -->|"No"| Nothing["Render nothing"]
    Empty -->|"Yes"| Mode{{"Collapsible enabled?"}}
    Mode -->|"Yes"| Collapsed["Collapsible entry list"]
    Mode -->|"No"| Preview{{"Preview-first enabled?"}}
    Preview -->|"Yes"| Faded["FadePreview entry list"]
    Preview -->|"No"| Full["Full entry list"]
    Collapsed --> Output["Rendered section"]
    Faded --> Output
    Full --> Output
    Skeleton --> Output
```

## Public Component

### `ReleaseChangelogSection`

`ReleaseChangelogSection` accepts the following props:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | Required | Section heading text. |
| `entries` | `ChangelogEntry[]` | Required | Changelog entries to display. |
| `isBreaking` | `boolean` | `false` | Uses the error color for the heading when the section represents breaking changes. |
| `hideTitle` | `boolean` | `false` | Omits the heading and count badge while retaining the entry list. |
| `collapsible` | `boolean` | `false` | Enables a title-row button that opens and closes the entry list. |
| `defaultCollapsed` | `boolean` | `true` | Sets the initial collapsed state when `collapsible` is enabled. |
| `previewFirst` | `boolean` | `false` | Shows the first entry and fades the remainder behind a show-more control. Ignored when `collapsible` is enabled. |
| `icon` | `React.ReactNode` | Not set | Optional icon displayed before the title. |
| `MarkdownRenderer` | `React.ComponentType<{ content: string }>` | `RichMarkdownRenderer` | Renderer used for entry titles and descriptions. |
| `loadingOptional` | `boolean` | `false` | Adds the `data-loading-optional` marker to the loaded section. |

The source documents `collapsible` and `previewFirst` as mutually exclusive modes. If both are provided, collapsible behavior takes precedence.

## Rendering Modes

### Standard Mode

In standard mode, the component renders every entry in order. The heading includes a secondary badge containing the number of entries unless `hideTitle` is enabled.

Each entry is rendered as a left-bordered list item with:

- A markdown-rendered title styled as a bold heading-scale line.
- An optional markdown-rendered description.
- Consistent vertical spacing between entries.

### Collapsible Mode

When `collapsible` is true, the title row becomes a glyph-style button. The button exposes its state through `aria-expanded`, and the chevron rotates when the list is open.

The initial state is controlled by `defaultCollapsed`. The component initializes its local state only for this mode; otherwise the list starts expanded and remains expanded.

```mermaid
stateDiagram-v2
    [*] --> Collapsed
    Collapsed --> Expanded: "Activate title row"
    Expanded --> Collapsed: "Activate title row"
```

### Preview-First Mode

When `previewFirst` is true and `collapsible` is false, the full list is passed through `FadePreview`. The preview uses a collapsed height of approximately 120 pixels, reports the number of hidden entries, and provides a show-more or show-less control.

The preview treatment is only meaningful when more than one entry exists. The shared `FadePreview` primitive receives `entries.length - 1` as the hidden count, so the first entry is the intended initial visible content.

The preview is reset when the number of entries changes through the `resetKey` value.

## Loading Behavior

The component reads loading state through `useLoadingScope`. While loading, it renders `ReleaseChangelogSectionSkeleton` instead of the loaded section.

The skeleton deliberately mirrors the loaded layout:

- The real title and optional icon remain visible.
- The count badge becomes a loading badge with a fixed two-character width.
- A typical single entry is represented by a title skeleton and five description lines.
- Preview-first mode applies the same approximately 120-pixel clamp and includes a toggle-shaped skeleton.
- A collapsed collapsible section does not draw its entry skeleton until the configured default state is expanded.

This layout parity helps prevent content movement when the release data becomes available.

```mermaid
sequenceDiagram
    participant Host as "Release host"
    participant Section as "ReleaseChangelogSection"
    participant Scope as "Loading scope"
    participant Renderer as "Markdown renderer"

    Host->>Section: "Provide title and entries"
    Section->>Scope: "Read loading state"
    alt "Loading is active"
        Scope-->>Section: "Loading"
        Section-->>Host: "Render section skeleton"
    else "Loading is complete"
        Scope-->>Section: "Ready"
        Section->>Renderer: "Render entry title and description"
        Renderer-->>Section: "Rendered markdown content"
        Section-->>Host: "Render changelog section"
    end
```

## Entry Presentation

The internal `ChangelogEntryList` renderer is shared by standard mode and preview-first mode. This keeps entry markup and typography consistent regardless of disclosure mode.

The list uses the following presentation rules:

- Entries are rendered from the supplied array in order.
- The array index is used as the React key.
- Each entry is marked with `data-loading-item`, allowing loading infrastructure to identify list items.
- Titles and descriptions use the same markdown renderer.
- Empty descriptions are omitted.
- Markdown paragraph margins and typography are overridden so the title and body stay aligned with the section's heading scales.

Because titles are rendered as markdown, inline links and emphasis in a title are interpreted rather than displayed as raw markdown syntax.

## Markdown Rendering

The `MarkdownRenderer` prop defaults to the library's `RichMarkdownRenderer`. This default supports the library's rich markdown behavior, including rich-link previews where supported by the host runtime.

A host can provide a replacement renderer when it needs application-specific behavior, such as a renderer configured for Supabase-aware content. The replacement must accept a single object containing a string `content` property.

```typescript
interface MarkdownRendererProps {
  content: string;
}

type MarkdownRenderer = React.ComponentType<MarkdownRendererProps>;
```

The same renderer is used for both `entry.title` and `entry.description`, so custom renderers should support the markdown features expected in both fields.

## Dependencies

The component is assembled from the following upstream library concerns:

| Dependency | Role |
| --- | --- |
| `ChangelogEntry` from `types/product-release` | Defines the entry data shape consumed by the component. |
| `cn` from `utils/cn` | Combines conditional class names. |
| `TextLineSkeleton` and `UnifiedSkeleton` | Draw loading bars that match the section layout. |
| `Badge` | Displays the entry count and its loading placeholder. |
| `Button` | Provides the accessible collapsible title-row control. |
| `FadePreview` | Implements preview-first clamping, fading, and disclosure controls. |
| `LoadingItems` and `useLoadingScope` | Coordinates loading state and skeleton item rendering. |
| `RichMarkdownRenderer` | Provides the default rich markdown rendering behavior. |
| `ChevronDown` from `lucide-react` | Indicates the collapsible section state. |

```mermaid
flowchart LR
    Section["ReleaseChangelogSection"] --> Types["Product release types"]
    Section --> Controls["Badge and Button"]
    Section --> Preview["FadePreview"]
    Section --> Loading["Loading primitives"]
    Section --> Markdown["RichMarkdownRenderer"]
    Section --> Icons["Lucide chevron"]
```

## Data Flow

The host owns the release data lifecycle. The component receives already-available entries and does not perform network requests.

```mermaid
flowchart TD
    ReleaseData["Release data from host"] --> Changelog["ChangelogEntry values"]
    Changelog --> Props["entries prop"]
    Props --> List["ChangelogEntryList"]
    List --> Title["Markdown-rendered title"]
    List --> Description["Markdown-rendered description"]
    Title --> Visual["Entry presentation"]
    Description --> Visual
    Visual --> Disclosure["Optional collapse or fade preview"]
    Disclosure --> SectionUI["Final section UI"]
```

## Accessibility And Interaction

The collapsible title row uses a button with `type="button"`, preventing accidental form submission when the section appears inside a form. Its `aria-expanded` value reflects whether the entry list is open.

The heading and count badge remain part of the button content in collapsible mode, while the chevron is a separate visual affordance. The chevron rotation communicates state without being the only state indicator.

In non-collapsible mode, the title is a normal heading. When `hideTitle` is enabled, consumers should ensure that the surrounding page still provides an appropriate heading structure.

## Styling And Layout

The module uses shared ODS-oriented utility classes rather than component-local stylesheets. Important layout characteristics include:

- A section-level vertical spacing stack.
- A responsive heading scale for the section title.
- A secondary count badge offset beside the title.
- A two-pixel left border and left padding for each entry.
- A bold title treatment and a medium-weight description treatment.
- A small, fixed-size chevron in the collapsible control.
- A fixed preview clamp height shared by loaded and loading presentations.

Breaking sections change only the title color to the shared error token. The entry list structure remains the same, which keeps normal and breaking-change sections visually related.

## Integration Guidance

Use the component when a release page needs a structured changelog subsection with one or more entries. The host should:

1. Supply a meaningful section title.
2. Pass the release's `ChangelogEntry` values in display order.
3. Use `isBreaking` only for sections that represent breaking changes.
4. Choose either `collapsible` or `previewFirst` based on the desired disclosure model.
5. Pass a custom markdown renderer only when the default rich renderer is insufficient.
6. Keep the loading scope aligned with the release data request so the skeleton appears during the same loading interval.

For long sections, `previewFirst` provides a compact initial presentation. For sections that should be explicitly opened by the user, `collapsible` is the stronger choice because it hides the list entirely until activated.

## Edge Cases And Precedence Rules

- `entries` is empty or absent: the loaded component returns `null`.
- `collapsible` and `previewFirst` are both true: collapsible behavior wins.
- `defaultCollapsed` is false with `collapsible`: the loaded list starts open, and the skeleton also draws its list.
- `defaultCollapsed` is true with `collapsible`: the loaded list starts closed, and the skeleton shows only the heading row.
- `previewFirst` with one entry: the section still renders through `FadePreview`, while the shared preview primitive determines whether a disclosure control is needed for the single-entry case.
- `hideTitle` is true: the entries remain available, but the heading, badge, and collapsible title control are omitted.
- `loadingOptional` is true: the loaded section exposes a `data-loading-optional` attribute for page-level loading coordination.

## Source And Ownership

The implementation belongs to the `@flamingo-stack/openframe-frontend-core` artifact published by the OpenFrame OSS Library and consumed by this frontend application. The repository ecosystem records this package as an npm dependency pinned to `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

For implementation details and changes to the component, consult the verified upstream source: [`release-changelog-section.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/release-changelog-section.tsx).
