# Security Story Body

The Security Story Body module is the page-level composition component for a security story detail view. It is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs in this repository's `apps/web` application. The implementation is [`security-story-body.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-body.tsx).

`SecurityStoryBody` combines the story header, ordered remediation steps, contextual explanation, impact information, evidence, technical details, editorial history, action controls, responsive phone actions, and related records into one accessible article. It does not fetch or mutate a story itself. Instead, it receives a fully shaped `SecurityStory`, host-specific behavior, and optional related content, then delegates each presentation concern to a focused child component.

## Purpose And Responsibilities

The module provides the page shell for reading a security story from the reader's first decision-relevant facts through its supporting evidence and technical details. Its responsibilities are to:

- Render the story header with navigation, title, subtitle, audience context, byline, tags, cover, optional PDF download, and fact-check policy link.
- Put the remediation steps first in the article so readers can act immediately.
- Keep the action rail beside the article on wide screens, with the fix card remaining visible while the reader scrolls.
- Present who is affected, what happened, the potential cost, disruption caused by remediation, evidence, affected software, IT details, and story history.
- Avoid presenting optional sections when their data is absent after loading completes.
- Suppress sharing for withdrawn stories.
- Provide a phone-only bottom action bar while the reader is between the header metadata and the desktop action rail.
- Render host-provided related content, or fall back to shared security-advisory suggestions.

The component is a client component because it uses React refs and the `useSecurityStoryPhoneBar` hook to coordinate viewport-dependent behavior.

## Component API

### `SecurityStoryBody`

```typescript
export function SecurityStoryBody(props: {
  story: SecurityStory;
  backButton?: SecurityStoryBackButton;
  breadcrumbs?: boolean;
  host: SecurityStoryHostFacts;
  relatedContent?: ReactNode;
}): JSX.Element
```

| Prop | Required | Description |
|---|---:|---|
| `story` | Yes | The complete security story model. It supplies identity, copy, steps, impact, disruption, evidence, software, technical details, changes, and review metadata. |
| `backButton` | No | Configuration for the story-list navigation control. `false` disables that control. |
| `breadcrumbs` | No | Defaults to `false`. When true, the header uses page breadcrumbs instead of a history-aware back button. |
| `host` | Yes | Host-specific capabilities and links, including PDF, CVE routes, fix-page behavior, fact-check policy, Mingo context, and optional sharing. |
| `relatedContent` | No | A host-rendered related-content slot. When omitted, the component renders shared security-advisory suggestions for the current story. |

### Host Configuration

`SecurityStoryHostFacts` extends the fix-host configuration and controls behavior that differs between a public story site, a preview, and OpenFrame. Important fields are:

- `runInMingo`: causes the phone action bar to be omitted because the surrounding Mingo experience owns the page edge.
- `share`: enables the share bar when the story is not withdrawn.
- `pdfUrl`: adds a quiet PDF download in the header after loading completes.
- `factCheckPolicyHref`: links the byline and editorial history to host-specific fact-checking guidance.
- `fixPage`: enables a dedicated fix-page link when the story has enough fix data for that page.
- `cveBasePath` and `cveHref`: determine how CVE identifiers in the IT details section become links.

## Architecture Overview

`SecurityStoryBody` is an orchestration layer rather than a domain or data-access layer. The story model enters at the top, host configuration supplies environment-specific capabilities, and focused components render each section. The loading scope is shared with the child components so skeleton states remain consistent across the page.

```mermaid
flowchart TD
    Input["SecurityStory and host configuration"] --> Body["SecurityStoryBody"]
    Body --> Header["SecurityStoryHeader"]
    Body --> Steps["StorySteps"]
    Body --> Rail["SecurityStoryActionRail"]
    Body --> Reading["Reader sections"]
    Body --> Phone["SecurityStoryPhoneActionBar"]
    Body --> Related["Related content slot"]
    Reading --> Affects["StoryAffects"]
    Reading --> Highlights["StoryHighlights"]
    Reading --> Impact["StoryImpact"]
    Reading --> Disruption["FixDisruptionPanel"]
    Reading --> Evidence["SecurityStoryEvidenceStrip"]
    Reading --> Software["StorySoftware"]
    Reading --> Details["StoryItDetails"]
    Reading --> History["StoryHistory"]
    Rail --> Fix["Mingo and email actions"]
    Rail --> Share["Optional ShareBar"]
```

## Page Layout

The root is a full-width `article` with vertical spacing. Its main content uses a two-column grid at the `content-lg` breakpoint:

- The left column contains two runs of sections. The first contains the steps. The second contains the explanatory and supporting sections.
- The right column contains the action rail. It spans both left-column runs and starts at the top of the article body.
- At narrow widths, the grid becomes one column. The action rail is placed between the steps and the explanatory sections, matching the reading order implied by the comments in the implementation.
- On sufficiently tall wide screens, the rail is sticky below the site header. The threshold is 600 pixels without a share bar and 650 pixels when the share bar is present.
- The layout uses `min-w-0` on grid and flex containers to prevent long story content from forcing horizontal overflow.

```mermaid
flowchart LR
    Header["Story header"] --> Steps["Steps section"]
    Steps --> Rail["Action rail in narrow layout"]
    Rail --> Affects["Affects section"]
    Steps -. "Wide layout" .-> DesktopRail["Sticky action rail"]
    DesktopRail --> Affects
    Affects --> Happened["What happened"]
    Happened --> Cost["Potential cost"]
    Cost --> Disruption["Fix disruption"]
    Disruption --> Sources["Sources"]
    Sources --> Software["Software"]
    Software --> Details["IT details"]
    Details --> History["History"]
    History --> Related["Related records"]
```

## Rendered Sections

### Header

`SecurityStoryHeader` receives the story, navigation configuration, host PDF and fact-check links, and `metaRef`. The ref identifies the metadata row used by the phone-bar visibility calculation. Header rendering includes the story notice, kind, urgency, facts, title, subtitle, reader-oriented context, byline, tags, and cover image.

When `breadcrumbs` is true, navigation is represented by page breadcrumbs. Otherwise, the header uses a history-aware back button unless `backButton` is explicitly false. The PDF control is shown only when `pdfUrl` exists and the loading scope is complete.

### Steps

The steps section always renders first in the article. `StorySteps` displays an ordered list with each step's action and responsible party. During loading it replaces the real rows with a fixed number of skeleton rows, preserving the page's shape and the reader's expected action area.

### Action Rail

`SecurityStoryActionRail` is rendered in the right grid cell on wide screens and between the steps and the remaining sections on narrow screens. It can contain:

- The story's fix line.
- A full-width Mingo fix action.
- An email-steps action when the story provides the corresponding content.
- A dedicated fix-page link when `host.fixPage` is enabled and the story qualifies.
- A `ShareBar` below the card when sharing is enabled.

A withdrawn story is intentionally not shareable. The implementation derives `share` as `undefined` for withdrawn stories even if the host provides share settings.

### Reader Sections

The second section run is rendered in this order:

1. **Affects** — plain-language scope through `StoryAffects`; always present.
2. **What Happened** — highlights through `StoryHighlights`, with a paragraph fallback while loading or when no highlights exist.
3. **Potential Cost** — impact and disruption summary through `StoryImpact`.
4. **Fix Disruption** — `FixDisruptionPanel`, rendered while loading or when disruption data exists. This section deliberately appears before evidence so readers see operational consequences before applying a fix.
5. **Sources** — an evidence strip while loading or when evidence exists. Evidence items are normalized from `story.evidence` into `{ item }` rows.
6. **Software** — affected software, rendered only after loading and only when the list is non-empty.
7. **IT Details** — technical details and CVE links, rendered only after loading and when either IT details or CVE identifiers exist.
8. **History** — checking and change history, rendered only after loading and when a checker or change records exist.

Optional completed sections are wrapped with `data-loading-optional`, allowing the surrounding loading system to treat them as independently optional content.

### Related Content

The final slot is keyed as `related-content`. A supplied `relatedContent` node wins. Otherwise, the component renders `SharedRecordSuggestions` with type `security_advisory` and the current story ID. The keyed fragment preserves the slot identity across the server-built content boundary.

## Data Flow

The component derives three values before rendering:

- `loading` from `useLoadingScope()`.
- `sources` by mapping each evidence record to the row shape expected by `SecurityStoryEvidenceStrip`.
- `copy` from `securityStoryReaderCopy(host)`, which supplies host-aware labels such as the IT details title and email-steps text.

```mermaid
flowchart TD
    Story["SecurityStory"] --> Derived["Derived section inputs"]
    Host["SecurityStoryHostFacts"] --> Derived
    Loading["Loading scope"] --> Derived
    Derived --> HeaderData["Header and navigation"]
    Derived --> ActionData["Action rail and share policy"]
    Derived --> ArticleData["Steps, impact, evidence and details"]
    MetaRef["Header metadata ref"] --> PhoneHook["useSecurityStoryPhoneBar"]
    RailRef["Action rail ref"] --> PhoneHook
    PhoneHook --> PhoneVisibility["Phone bar visibility"]
    PhoneVisibility --> PhoneAction["Phone action bar"]
```

## Responsive Phone Action Bar

The component creates `metaRef` for the header metadata row and `railRef` for the action rail. `useSecurityStoryPhoneBar` combines these anchors with the current header height and the content breakpoint:

1. It checks whether the viewport is below the content-medium breakpoint.
2. It checks whether the scroll position is after the metadata row and before the action rail, accounting for the stuck site-header height.
3. It returns true only when both conditions hold.
4. `SecurityStoryBody` renders `SecurityStoryPhoneActionBar` with that visibility state unless `host.runInMingo` is true.

This keeps one primary action available on a phone while the reader is in the article body, without duplicating the desktop rail or competing with the host application's own edge controls.

```mermaid
sequenceDiagram
    participant Reader
    participant Body as SecurityStoryBody
    participant Hook as PhoneBarHook
    participant Header as HeaderMetadata
    participant Rail as ActionRail
    participant Bar as PhoneActionBar
    Reader->>Body: Scrolls the story page
    Body->>Hook: Provides metadata and rail refs
    Hook->>Header: Checks metadata anchor
    Hook->>Rail: Checks rail anchor
    Hook-->>Body: Returns visibility state
    alt Narrow viewport and between anchors
        Body->>Bar: Renders visible phone action
    else Wide viewport or outside article interval
        Body->>Bar: Keeps phone action hidden
    end
```

## Loading And Conditional Rendering

The loading scope is intentionally shared rather than handled by a local boolean. This lets child components choose their own skeleton representation while the body controls whether a section should exist at all.

| Content | Loading behavior | Completed behavior |
|---|---|---|
| Header metadata and copy | Child components render their loading forms. | PDF appears when configured. |
| Steps | `StorySteps` renders skeleton rows. | Ordered action and owner rows render. |
| Fix rail | Fix line, script separator, and fix-page link can remain represented while loading. | Only supported actions are shown. |
| What happened | A paragraph fallback renders while loading or without highlights. | Highlights render, with paragraph fallback for empty highlights. |
| Disruption | Section remains present while loading. | It is omitted when `fixDisruption` is absent. |
| Sources | Evidence strip remains present with loading cards. | It is omitted when evidence is empty. |
| Software, IT details, history | Omitted while loading to avoid presenting incomplete optional content. | Render only when their respective data predicates are satisfied. |
| Phone bar | Visibility is derived from refs and viewport state. | Suppressed entirely in Mingo hosts. |
| Related content | Slot is always present after the main content. | Custom content or shared suggestions render. |

## Interaction And Accessibility Considerations

- The main wrapper is an `article`, giving the story a semantic reading container.
- Remediation instructions use an ordered list, preserving step order for assistive technology.
- The action rail is rendered as an `aside` with the accessible label `What to do now` by `SecurityStoryActionRail`.
- The evidence section receives a stable ID so highlight references can scroll readers to the source strip.
- The disruption section receives a stable ID for links and in-page navigation.
- The header's metadata ref and rail ref coordinate responsive behavior without requiring global scroll state.
- Share controls are removed from withdrawn stories rather than merely disabled, accurately communicating that the story is not endorsed for redistribution.
- The component does not create a second source of truth for labels. Reader-facing copy is obtained through `securityStoryReaderCopy(host)` and shared security-story copy constants.

## Dependency Map

The direct dependencies fall into four groups:

| Group | Dependencies | Role |
|---|---|---|
| Layout | `PageSection`, `ShareBar` | Provide section framing, spacing, and sharing UI. |
| Story presentation | `SecurityStoryHeader`, `StorySteps`, `StoryAffects`, `StoryHighlights`, `StoryImpact`, `StoryItDetails`, `StoryHistory`, `StorySoftware`, `FixDisruptionPanel`, `SecurityStoryEvidenceStrip` | Render the story's individual content domains. |
| Actions and responsive behavior | `SecurityStoryActionRail`, `SecurityStoryPhoneActionBar`, `useSecurityStoryPhoneBar` | Provide fix actions and viewport-aware action access. |
| Platform integration | `useLoadingScope`, `SharedRecordSuggestions`, security-story copy constants, `SecurityStory` and host types | Coordinate loading, fallback content, labels, and contracts. |

The module deliberately delegates domain-specific rendering to sibling security-story components. It only decides section order, layout placement, loading gates, and host-specific policy.

## Process Flow

```mermaid
flowchart TD
    Start["Receive story and host"] --> Scope["Read loading scope"]
    Scope --> Refs["Create metadata and rail refs"]
    Refs --> Derive["Derive copy sources and share policy"]
    Derive --> HeaderStep["Render header and first steps run"]
    HeaderStep --> RailStep["Render action rail and optional share bar"]
    RailStep --> ReaderStep["Render affects happened cost and optional sections"]
    ReaderStep --> PhoneStep["Evaluate phone action bar"]
    PhoneStep --> RelatedStep["Render supplied or default related content"]
    RelatedStep --> End["Complete story article"]
```

## Edge Cases And Invariants

- `story.withdrawn` always wins over host sharing configuration.
- An empty evidence array does not produce an empty sources section after loading, but the section remains represented during loading.
- A missing disruption object suppresses the disruption section after loading, while loading keeps the section visible for layout stability.
- A story with neither `itDetails` nor `cveIds` has no IT details section.
- A story with neither `checkedBy` nor `changes` has no history section.
- A host without `share` gets no share bar and uses the shorter sticky-card height threshold.
- A host with `runInMingo` gets no phone action bar, even if the phone-bar hook reports that the reader is between anchors.
- A host can provide `relatedContent` to replace the default suggestions without changing the story body layout.
- The body assumes the `SecurityStory` contract has already normalized its content. It does not validate, fetch, or repair story data.

## Maintenance Guidance

When changing this module:

1. Preserve the order of the steps, action rail, and reader sections unless the product reading flow changes intentionally.
2. Keep optional-section predicates aligned with the data they display so empty headings are not emitted after loading.
3. Preserve the two refs used by `useSecurityStoryPhoneBar`; changing their anchor locations changes when the phone action becomes visible.
4. Keep withdrawn-story sharing suppression in the body, where host capability and story policy are both available.
5. Prefer changes in the focused child component for presentation details. Keep this component responsible for composition and orchestration.
6. Verify both narrow and wide layouts, including short and tall viewport heights, because sticky behavior depends on both breakpoint and available height.
7. Test loading and completed states independently. Several sections intentionally render during loading but disappear when their optional data is absent.
