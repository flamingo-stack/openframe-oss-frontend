# Security Story Header

The Security Story Header is the presentation layer at the top of a security story detail page. It establishes the story's location, status, classification, urgency, publication facts, primary narrative, audience context, editorial attribution, tags, and cover image in a responsive layout.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications in this repository through the shared security-story component library. Its implementation is available in the [Security Story Header source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-header.tsx).

## Purpose

SecurityStoryHeader provides a consistent, loading-aware introduction for a security story. It coordinates several concerns without owning the complete story page:

- Navigation back to the story list or a breadcrumb trail within the host site.
- Early disclosure of withdrawn or no-longer-updated story status.
- A compact metadata row containing story kind, urgency, dates, sources, and an optional PDF download.
- Responsive rendering of the title, subtitle, audience statement, byline, tags, and cover image.
- Layout stabilization while story content is loading.
- A reference point for the mobile story action bar through `metaRef`.

The component is intentionally orchestration-oriented. Individual child components render the visual and semantic details for badges, paragraphs, attribution, navigation, and imagery.

## Component Context

SecurityStoryHeader belongs to the shared security-story component family in OpenFrame OSS Library. The surrounding family includes story cards, detail pages, facts, covers, evidence, fixes, links, and responsive action controls. The header does not fetch story data or decide how a story is routed. It receives a fully shaped `SecurityStory` value and host-specific options from its parent.

```mermaid
flowchart TD
    HostPage["Security Story Detail Page"] --> Header["Security Story Header"]
    Header --> Navigation["Breadcrumbs or Back Button"]
    Header --> Notice["Status Notice"]
    Header --> Metadata["Kind, Urgency, Facts, PDF"]
    Header --> Narrative["Title, Subtitle, Audience"]
    Header --> Attribution["Byline and Fact Check Policy"]
    Header --> Tags["Story Tags"]
    Header --> Cover["Security Story Cover"]
    HostPage --> MobileBar["Story Phone Action Bar"]
    Header -.->|"metaRef anchor"| MobileBar
```

## Inputs And Contract

The exported component is `SecurityStoryHeader`.

| Input | Type | Required | Description |
| --- | --- | --- | --- |
| `story` | `SecurityStory` | Yes | Story content and state used by every header section. |
| `backButton` | `SecurityStoryBackButton` | No | Controls the back destination and label. The explicit value `false` suppresses navigation. |
| `breadcrumbs` | `boolean` | Yes | Selects breadcrumbs for a site's own page or a back control for a host-rendered page. |
| `pdfUrl` | `string` | No | PDF destination. When present and not loading, renders the `Download PDF` utility. |
| `factCheckPolicyHref` | `string` | No | Host URL for the fact-checking policy, passed to the byline. |
| `metaRef` | `RefObject<HTMLDivElement \| null>` | Yes | Ref attached to the metadata row for coordination with the host layout, especially the phone action bar. |

The component is a client component and expects React rendering with a loading scope available from the shared UI layer.

## Rendered Structure

The header renders a vertical sequence. Its first navigation element is conditional, the notice is state-dependent, and the remaining story sections preserve a stable visual order.

```mermaid
flowchart TD
    Start["Render Security Story Header"] --> NavigationCheck{{"Back Button Enabled?"}}
    NavigationCheck -->|"Yes and Breadcrumbs"| Breadcrumbs["Render Page Breadcrumbs"]
    NavigationCheck -->|"Yes and No Breadcrumbs"| Back["Render Back Button"]
    NavigationCheck -->|"No"| Notice["Evaluate Story Notice"]
    Breadcrumbs --> Notice
    Back --> Notice
    Notice --> NoticeState{{"Withdrawn or No Longer Updated?"}}
    NoticeState -->|"Withdrawn"| Withdrawn["Render Error Notice"]
    NoticeState -->|"No Longer Updated"| Archived["Render Warning Notice"]
    NoticeState -->|"Neither"| Meta["Render Metadata Row"]
    Withdrawn --> Meta
    Archived --> Meta
    Meta --> Narrative["Render Story Narrative"]
    Narrative --> Byline["Render Byline and Tags"]
    Byline --> Cover["Render Story Cover"]
```

## Navigation And Host Modes

The component supports two page modes:

- **Site-owned mode:** when `breadcrumbs` is true, it renders `PageBreadcrumbs` with parents derived from `storyParents(listHref)` and the current label derived from `securityStoryCrumb(story)`.
- **Host-rendered mode:** when `breadcrumbs` is false, it renders `BackButton` using `securityStoryBackLabel(backButton)`, `listHref`, and history-back behavior.

Navigation is rendered unless `backButton` is exactly `false`. The list destination is computed with `securityStoryBackHref(backButton)`, so the host controls where the user returns without the header needing to know the surrounding route structure.

## Story Status Notices

`StoryNotice` communicates lifecycle status before the main metadata row:

- A withdrawn story renders an error alert with the title `Withdrawn.` and explains that the story was wrong and withdrawn. If `correctionNote` exists, it is appended to the explanation.
- A story marked `noLongerUpdated` renders a warning alert with the title `No longer updated.` and states that the content was correct when last checked. When `checkedAt` can be formatted by `storyDate`, the check date is included.
- A story with neither condition renders no notice.

The notices use `role="note"` and are marked as loading-optional, allowing them to remain meaningful without becoming a required part of the loading skeleton.

## Metadata Row

The metadata row is attached to `metaRef` and uses the shared `META_ROW_CLASS` layout. It contains:

1. `SecurityStoryKindTile`, which communicates the story kind.
2. `UrgencyBadge`, which presents the story urgency.
3. `StoryFacts`, which formats the dates and source count from `securityStoryFacts(story)`.
4. An optional `DownloadButton`, shown only when `pdfUrl` is supplied and the loading scope is inactive.

`StoryFacts` keeps each fact as a non-breaking unit. It capitalizes the first character of each fact and places periods between facts, producing a sentence-like presentation such as reported date, publication date, and source count. During loading, it renders a fixed-width `TextLineSkeleton` instead.

The PDF control is deliberately a quiet utility in the first metadata line rather than a primary story action. It is also loading-optional, so the control does not displace the rest of the metadata while content is still loading.

## Narrative And Attribution

The main content area is a flexible row at larger content widths and a vertical column at narrower widths. The text column renders:

- The story title as an `h1` through `StoryParagraph`.
- The subtitle as secondary-tone supporting text.
- The `SECURITY_STORY_FOR_YOU_LABEL` followed by the `forYou` audience statement.
- `SecurityStoryByline`, including the optional fact-check policy link.
- `StoryTags`, which exposes the story's tags as links to the story list.

The title and lead use responsive line estimates and minimum heights. These values are intended to keep the header aligned across stories during loading and after content arrives. Longer content remains visible and may push following sections downward rather than being truncated.

The title line configuration is:

| Text | Phone Window | Phone | Medium | Large |
| --- | ---: | ---: | ---: | ---: |
| Title | 5 | 4 | 3 | 3 |
| Lead | — | 3 | 2 | 2 |
| For-you statement | — | 3 | 1 | 2 |

At the large content breakpoint, the cover moves beside the text. At smaller widths, the cover follows the text vertically.

## Tags And Cover

`StoryTags` renders an accessible `nav` with the label `Tags` when tags are present. Each tag is passed to `EntityTagBadges` with the computed story-list destination as its base path. A story with no tags renders no tag navigation after loading. During loading, the component retains a two-item tag skeleton based on the typical story tag count.

`SecurityStoryCover` receives `variant="story"` and the current story. It is centered below the text on narrow layouts and aligned beside the text at large content widths. The cover is treated as part of the header's visual identity rather than as a separate page action.

## Loading Behavior

Loading behavior is scoped through `useLoadingScope`, but each child owns the shape of its own loading state:

- `StoryFacts` replaces fact text with a heading-sized line skeleton.
- `StoryTags` keeps the tag area represented through `EntityTagBadges` skeleton items.
- The title, subtitle, and audience text use `StoryParagraph` line estimates and minimum heights.
- The PDF button is omitted while loading.
- Status notices are marked loading-optional.

This approach prevents the header from having one monolithic placeholder. It lets the metadata, narrative, and tag sections preserve their own semantics and dimensions while the story data becomes available.

```mermaid
sequenceDiagram
    participant Parent as "Detail Page"
    participant Header as "Security Story Header"
    participant Scope as "Loading Scope"
    participant Story as "Security Story"
    participant Children as "Header Children"

    Parent->>Header: "Pass story and host options"
    Header->>Scope: "Read loading state"
    Header->>Story: "Read status and content"
    Header->>Children: "Render navigation, notice, metadata, narrative, and cover"
    Scope-->>Children: "Select skeleton or loaded presentation"
    Children-->>Parent: "Render responsive header"
```

## Data Flow

The header transforms a small number of story fields and delegates formatting to shared utilities and child components.

```mermaid
flowchart LR
    Story["Security Story"] --> Status["withdrawn, noLongerUpdated, checkedAt"]
    Story --> Facts["securityStoryFacts"]
    Story --> Copy["title, subtitle, forYou, tags"]
    Story --> Identity["kind, urgency, cover"]
    BackConfig["Back Button Configuration"] --> Destination["securityStoryBackHref"]
    Destination --> Navigation["Back or Breadcrumb Navigation"]
    Status --> Notice["Story Notice"]
    Facts --> Metadata["Story Facts"]
    Copy --> Narrative["Story Paragraphs and Tags"]
    Identity --> Visuals["Kind Tile, Urgency Badge, Cover"]
```

## Responsive Layout

The layout uses the shared content breakpoints rather than a fixed viewport-specific implementation:

- The outer header is a vertical flex container with shared spacing.
- The metadata row wraps and separates the facts from the PDF utility.
- The story content is a column by default.
- At `content-lg`, the story cover sits beside the text and the text column remains flexible.
- The cover is centered on narrow layouts and loses the centering margin when placed beside the text.
- Minimum-height classes for title and lead reduce vertical movement between skeleton and loaded states.

The design accounts for a narrow story column beside OpenFrame chat as well as a full-width story page. This is why title line estimates distinguish a phone window from a phone and why the cover only moves beside the narrative at the large content breakpoint.

## Accessibility And Semantics

The component contributes several semantic and accessibility behaviors:

- Uses a semantic `header` as the root element.
- Uses an `h1` for the story title.
- Labels the tag navigation with `aria-label="Tags"`.
- Uses note-role alerts for withdrawn and no-longer-updated notices.
- Delegates accessible navigation, buttons, badges, and images to shared primitives.
- Keeps facts together with non-breaking spans so phrases do not split awkwardly across lines.
- Preserves the story's status notice before the primary story content so important lifecycle information is encountered early.

## Dependencies

The implementation directly depends on these shared library contracts:

| Dependency | Responsibility |
| --- | --- |
| `SecurityStory` | Input story shape. |
| `securityStoryCrumb` and `SECURITY_STORY_FOR_YOU_LABEL` | Story navigation and audience copy. |
| `EntityTagBadges` | Tag links and loading representation. |
| `BackButton` and `PageBreadcrumbs` | Host-mode navigation. |
| `TextLineSkeleton` and `useLoadingScope` | Loading-state rendering. |
| `Alert`, `AlertDescription`, and `AlertTitle` | Story lifecycle notices. |
| `DownloadButton` | Optional PDF utility. |
| `Span` | Typography and tone for facts and audience labels. |
| `UrgencyBadge` | Story urgency presentation. |
| `SecurityStoryByline` | Editorial and fact-check attribution. |
| `SecurityStoryCover` | Story cover image. |
| `securityStoryFacts` and `storyDate` | Fact and status-date formatting. |
| `securityStoryBackHref` and `securityStoryBackLabel` | Host-controlled return navigation. |
| `SecurityStoryKindTile` | Story-kind presentation. |
| `META_ROW_CLASS` | Shared metadata layout styling. |
| `storyParents` | Breadcrumb parent generation. |
| `StoryParagraph` | Responsive text and loading-aware narrative rendering. |

The broader runtime dependency is the `@flamingo-stack/openframe-frontend-core` package pinned by this repository's application ecosystem. The component itself is implemented in OpenFrame OSS Library, not in the local application source tree.

## Integration Guidance

When embedding SecurityStoryHeader in a story detail page:

1. Pass the complete `SecurityStory` value used by the detail page.
2. Set `breadcrumbs` to true only when the page owns a breadcrumb trail. Use false for a host page that should expose a back control.
3. Provide `backButton` when the return destination or label needs host-specific behavior. Use `false` only when the surrounding page already supplies navigation.
4. Pass `metaRef` from the host layout if a mobile action bar needs to begin below the metadata row.
5. Provide `pdfUrl` only for a valid story PDF; the header does not construct or validate the URL.
6. Provide `factCheckPolicyHref` when the host has a public fact-checking policy for the byline.
7. Keep the shared loading scope active while story content is unresolved so the header's skeleton behavior remains consistent with the rest of the page.

## Failure And Edge Cases

The implementation handles several content variations directly:

- **No navigation:** `backButton={false}` removes both breadcrumb and back-button output.
- **No tags:** the tag navigation is omitted after loading.
- **Loading with a PDF URL:** the PDF control remains hidden until loading completes.
- **Withdrawn story with correction:** the correction note is appended to the withdrawal explanation.
- **Archived story without a check date:** the warning remains valid and omits the date.
- **Long title or subtitle:** the content remains whole and can increase the header height beyond its minimum.
- **No fact-check policy URL:** the byline receives no policy destination and can render without that link.

The component does not define behavior for missing required `story` or `metaRef` values. Those are integration contract violations and should be prevented by the parent page's type-safe composition.

## Maintenance Notes

Changes to this module should preserve the following invariants:

- The story title remains the only `h1` contributed by the header.
- Withdrawal and stale-content notices remain before the metadata row.
- `metaRef` stays attached to the metadata row rather than the entire header.
- PDF download remains optional and hidden during loading.
- Story tags continue to use the story-list destination supplied by the host navigation configuration.
- Responsive minimum heights should be revised only with corresponding consideration for the loading skeleton and the narrow chat-adjacent layout.
- Formatting and routing logic should remain delegated to the existing security-story utilities instead of being duplicated in the header.
