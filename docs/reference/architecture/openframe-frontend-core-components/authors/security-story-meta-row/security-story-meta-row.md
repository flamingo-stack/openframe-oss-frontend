# Security Story Meta Row

The Security Story Meta Row module provides the compact metadata line shown above a security story title in cards and detail pages. It combines the software identity, urgency state, and human-readable story facts into one responsive row. The component also provides a stable loading presentation so cards do not change height while story data is loading.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The source is [security-story-meta-row.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-meta-row.tsx).

## Purpose And Scope

`SecurityStoryMetaRow` is a presentational client component for the first line of a security story surface. Its responsibilities are to:

- Preserve a consistent row height, including when a story has no software logo.
- Show the best available software identity through `SecurityStorySoftwareLogo`.
- Show the story urgency through `UrgencyBadge`.
- Render date and source-related facts through the shared `securityStoryFacts` formatter.
- Offer a shorter card-oriented facts mode through the `compact` property.
- Replace live metadata with a stable badge-and-skeleton layout during loading.

The component does not fetch story data, determine urgency, perform navigation, render the story title, or display fact-checker identity. Those concerns remain with the surrounding security story card or page.

## Position In The Security Story UI

The row is shared by security story cards and story pages. A typical surrounding composition places it before the title, followed by the story body and supporting actions.

```mermaid
flowchart TD
    StorySurface["Security Story Card Or Page"] --> MetaRow["Security Story Meta Row"]
    MetaRow --> SoftwareLogo["Security Story Software Logo"]
    MetaRow --> Urgency["Urgency Badge"]
    MetaRow --> Facts["Security Story Facts"]
    StorySurface --> StoryTitle["Story Title"]
    StorySurface --> StoryContent["Story Content And Actions"]
```

The row intentionally excludes the checked-by identity. The source implementation states that this information belongs in the card footer or page byline because adding a face to this row could cause mobile cards to wrap unpredictably.

## Architecture Overview

The module has one exported component and one local layout constant. The component coordinates three rendering collaborators and one loading-scope hook.

```mermaid
flowchart LR
    Parent["Security Story Card Or Page"] --> MetaRow["SecurityStoryMetaRow"]
    MetaRow --> LoadingScope["useLoadingScope"]
    MetaRow --> StoryFacts["securityStoryFacts"]
    MetaRow --> Logo["SecurityStorySoftwareLogo"]
    MetaRow --> Badge["UrgencyBadge"]
    MetaRow --> Skeleton["TextLineSkeleton"]
    MetaRow --> Typography["Span"]
    MetaRow --> Layout["META_ROW_CLASS"]
```

### Component Responsibilities

| Element | Responsibility |
| --- | --- |
| `SecurityStoryMetaRow` | Chooses loading or loaded output and assembles the metadata row. |
| `META_ROW_CLASS` | Defines the shared flex layout, minimum height, wrapping, alignment, and spacing. |
| `useLoadingScope` | Supplies ambient loading state from the surrounding UI loading scope. |
| `TextLineSkeleton` | Provides the loading bar used in place of story facts. |
| `SecurityStorySoftwareLogo` | Renders the software logo or its supported fallback identity. |
| `UrgencyBadge` | Displays either the real urgency or the loading `watch` placeholder. |
| `securityStoryFacts` | Converts story metadata into display-ready facts, with compact-mode behavior. |
| `Span` | Applies secondary typography to the facts group. |

## Component API

`SecurityStoryMetaRow` accepts a deliberately narrow view of `SecurityStorySummary`. Consumers do not need to pass the complete summary object; they only need to provide the fields used by this row.

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `story` | `Pick<SecurityStorySummary, ...>` | Required | Story metadata used to select the software identity, urgency, and facts. |
| `loading` | `boolean \| undefined` | `undefined` | Explicitly requests the loading presentation when true. |
| `compact` | `boolean` | `false` | Uses the card-oriented facts set, described by the source as date and sources only. |

### Story Fields

| Field | Use |
| --- | --- |
| `softwareLogo` | Supplies the preferred logo name and URL. |
| `kind` | Passed to the software logo component to identify the story kind. |
| `softwareNames` | Supplies the first software-name fallback when no logo name exists. |
| `title` | Final name fallback when no logo name or software name exists. |
| `urgency` | Supplies the live value for `UrgencyBadge`. |
| `firstReportedAt` | Available to the facts formatter. |
| `publishedAt` | Available to the facts formatter. |
| `checkedAt` | Available to the facts formatter. |
| `postCount` | Available to the facts formatter for source or discussion counts. |
| `linkCount` | Available to the facts formatter for linked-source counts. |

The component does not expose a separate `className`, custom renderer, or callback. Layout and content policy are intentionally centralized in the shared component.

## Rendering Modes

The component has two mutually exclusive top-level modes: loading and loaded. Loading is resolved from both explicit and ambient state.

```mermaid
flowchart TD
    Start["Render Security Story Meta Row"] --> Scope["Read Loading Scope"]
    Scope --> Combine["Combine Scope State And loading Prop"]
    Combine --> IsLoading{{"Loading?"}}
    IsLoading -->|"Yes"| LoadingView["Render Placeholder Row"]
    IsLoading -->|"No"| FactsMode["Build Story Facts"]
    FactsMode --> LoadedView["Render Loaded Row"]
    LoadingView --> Finish["Return Row"]
    LoadedView --> Finish
```

### Loading Presentation

When loading is active, the row renders:

1. An `UrgencyBadge` with `urgency="watch"` and `loading` enabled.
2. A `TextLineSkeleton` rendered as a span.
3. A width of `w-36` in compact mode or `w-56` in the full presentation.

The loading branch does not render the software logo or live facts. This avoids showing partial identity data beside placeholder content and keeps the loading row predictable.

### Loaded Presentation

When loading is inactive, the row renders:

1. `SecurityStorySoftwareLogo`.
2. `UrgencyBadge` with `story.urgency`.
3. The facts group when `securityStoryFacts` returns at least one fact.

The facts group is omitted entirely when the formatter returns an empty array. This prevents an empty secondary-text container from consuming space.

## Software Identity Fallbacks

The software logo receives the first usable identity in this order:

```mermaid
flowchart TD
    LogoInput["Select Software Identity"] --> HasLogoName{{"softwareLogo.name exists?"}}
    HasLogoName -->|"Yes"| UseLogoName["Use Logo Name"]
    HasLogoName -->|"No"| HasSoftwareName{{"softwareNames has a first item?"}}
    HasSoftwareName -->|"Yes"| UseSoftwareName["Use First Software Name"]
    HasSoftwareName -->|"No"| UseTitle["Use Story Title"]
    UseLogoName --> LogoRender["Render Security Story Software Logo"]
    UseSoftwareName --> LogoRender
    UseTitle --> LogoRender
```

The optional logo URL is passed through unchanged. The story kind is also passed through so the logo component can apply its own kind-specific behavior. The `META_ROW_CLASS` minimum height preserves the logo's vertical footprint even when no logo is available.

## Facts And Compact Mode

The `securityStoryFacts` helper owns the formatting of date, publication, checking, post, and link metadata. `SecurityStoryMetaRow` passes the entire selected story view and the `compact` flag to that helper rather than duplicating formatting rules.

The source documents compact mode as a card row that shows the date and sources only. The full mode can use the broader set of facts returned by the formatter. Each returned fact is rendered as a separate non-wrapping span, with a middle-dot separator before every fact after the first.

```mermaid
flowchart LR
    StoryFields["Selected Story Fields"] --> Formatter["securityStoryFacts"]
    CompactFlag["compact Flag"] --> Formatter
    Formatter --> FactArray["Ordered Fact Array"]
    FactArray --> FactGroup["Secondary Facts Group"]
    FactGroup --> FactOne["Non-Wrapping Fact"]
    FactGroup --> FactTwo["Middle-Dot Separator And Fact"]
```

The non-wrapping fact spans keep phrases such as a count and its label together. The outer facts group can still wrap between facts, which allows the row to adapt to narrow cards without splitting an individual fact.

## Layout And Responsive Behavior

`META_ROW_CLASS` is the shared layout contract:

- `flex` places the logo, badge, and facts in one row when space permits.
- `min-h-8` establishes a minimum row height.
- `flex-wrap` allows the metadata to move to additional lines on narrow surfaces.
- `items-center` vertically aligns the row contents.
- The spacing token in `gap-[var(--spacing-system-sf)]` controls the primary gap between metadata elements.
- The facts group uses a smaller horizontal gap from `var(--spacing-system-xxs)`.

The design deliberately allows the facts group to wrap while keeping each fact intact. It does not reserve a fixed width for the logo or badge, so the row can accommodate different software names and urgency labels.

## Data Flow

The row is a pure projection of already available story state. No network, mutation, or local state transition occurs inside the component.

```mermaid
sequenceDiagram
    participant Surface as Story Surface
    participant Row as Security Story Meta Row
    participant Scope as Loading Scope
    participant Facts as Story Facts Formatter
    participant Children as Logo Badge And Typography
    Surface->>Row: Pass story, loading, and compact
    Row->>Scope: Read ambient loading state
    Scope-->>Row: Return scope loading state
    alt Loading is active
        Row->>Children: Render watch badge and skeleton
        Children-->>Surface: Return stable placeholder row
    else Loading is inactive
        Row->>Facts: Format story facts with compact flag
        Facts-->>Row: Return ordered fact array
        Row->>Children: Render logo, urgency, and facts
        Children-->>Surface: Return metadata row
    end
```

## Integration Guidance

Use the component where a security story title needs a consistent identity and status preamble. The parent should:

- Pass the story fields listed in the API table.
- Pass `loading` when the parent owns an explicit request state.
- Prefer the loading scope when the surrounding surface already coordinates loading state.
- Set `compact` for card layouts that should show only the shorter facts presentation.
- Leave fact-checker attribution to the card footer or page byline.

A parent should not pre-format the facts string. Passing the raw selected fields preserves the shared formatting behavior and allows compact mode to make the final content decision.

## Loading State Semantics

The effective loading state is the logical OR of ambient scope loading and the explicit `loading` prop:

```text
loading = useLoadingScope() || Boolean(loading)
```

Consequences of this rule are:

- An explicit true value always activates the placeholder.
- An active loading scope activates the placeholder even when the prop is omitted or false.
- A false prop cannot override an active loading scope.
- Loaded output is rendered only when both sources indicate that loading is inactive.

## Extension Boundaries

The component is intentionally small, but its behavior depends on shared contracts:

- Change software identity behavior in `SecurityStorySoftwareLogo`, not in the row unless the fallback policy itself changes.
- Change urgency presentation in `UrgencyBadge`.
- Change date and source wording in `securityStoryFacts`.
- Change ambient loading semantics in `useLoadingScope`.
- Change row spacing or minimum height through `META_ROW_CLASS` and the associated design tokens.

The row should remain an assembler of these concerns. Duplicating formatter logic or adding story-specific network behavior here would make card and page presentations diverge.

## Failure And Edge Cases

| Situation | Behavior |
| --- | --- |
| No software logo object | The row falls back to the first software name, then the story title. |
| Software logo has no name | The same software-name and title fallback chain applies. |
| No facts are available | The facts group is not rendered. |
| Long facts on a narrow card | Facts wrap as a group, but each individual fact remains unbroken. |
| Explicit loading is true | The live logo, urgency, and facts are replaced by placeholders. |
| Loading scope is active | The same placeholder branch is used even without an explicit prop. |
| Story urgency is present in loaded mode | The exact story urgency is passed to `UrgencyBadge`. |
| Compact loading mode | The skeleton uses the shorter `w-36` width. |
| Full loading mode | The skeleton uses the wider `w-56` width. |

## Testing Considerations

Tests for this module should verify observable output rather than implementation details. The key cases are:

1. A loaded full row renders the software logo, live urgency, and formatted facts.
2. A loaded compact row passes compact mode to the facts formatter and uses the card-oriented output.
3. An empty fact array produces no facts container.
4. Logo identity falls back from logo name to the first software name and then to the title.
5. Explicit loading renders the loading badge and the correct skeleton width.
6. Ambient loading renders the same placeholder even when the explicit prop is absent.
7. Each fact remains in a non-wrapping element and later facts receive the middle-dot separator.
8. The row keeps its minimum-height and wrapping layout classes.

## Summary

Security Story Meta Row is the shared metadata preamble for security story cards and pages. It coordinates identity, urgency, and fact presentation while keeping loading output stable and responsive. Its narrow story projection, centralized fact formatting, and explicit compact mode make it a reusable boundary between security story data and its surrounding presentation surfaces.
