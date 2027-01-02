# Security Story Action Rail

The Security Story Action Rail is the action-oriented fix card used beside a security story's steps. It summarizes the immediate remediation choice and presents the available paths: ask Mingo to perform the fix, email the steps to a person, and, when supported by the host, open the page explaining how Mingo fixes the story.

The component is published by the OpenFrame OSS Library as part of `@flamingo-stack/openframe-frontend-core` and is consumed by this application through the pinned preview artifact. The implementation source is [security-story-action-rail.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-action-rail.tsx).

## Purpose and Scope

Security Story Action Rail focuses on the final decision point in a security story. It does not render the story narrative or the remediation steps themselves. Instead, it keeps the primary action adjacent to those steps and delegates each interaction to a specialized child component.

Its responsibilities are to:

- Render an accented fact card as an aside with the accessible label `What to do now`.
- Show the story's short fix statement when it is available, or preserve the appropriate loading structure while the story is being read.
- Offer the Mingo action when the story contains an executable script.
- Offer an email action for handing the story steps to a person.
- Optionally link to a host-provided page that explains how Mingo fixes the story.
- Select reader-facing copy according to the host's Mingo integration capability.

The component is intentionally presentational. It receives the story and host facts from its parent and does not fetch story data, execute remediation commands itself, or own the Mingo dialog's internal state.

## Module Context

The module belongs to the security-story component family in the OpenFrame frontend component library. A typical story detail composition can include a story header, body, figures, impact information, remediation steps, and this action rail. The rail is positioned beside the steps, which is why it links to the explanatory fix page rather than duplicating the steps inside the card.

```mermaid
flowchart LR
    StoryPage["Security Story Detail Page"] --> StoryContent["Story Content and Steps"]
    StoryPage --> ActionRail["Security Story Action Rail"]
    ActionRail --> MingoButton["Fix With Mingo Button"]
    ActionRail --> EmailButton["Email Steps Button"]
    ActionRail --> FixLink["Security Story Fix Link"]
    MingoButton --> MingoDialog["Mingo Fix Dialog or Host Runner"]
    EmailButton --> Mailto["Email Steps Address"]
    FixLink --> FixPage["How Mingo Fixes It Page"]
```

The surrounding security-story family supplies the story model, story copy, URL decisions, and related visual sections. The action rail specifically coordinates these concerns through the following imports:

- `SecurityStory` supplies the story data, including the fix line, script, slug, URL, and script command consumed by child actions.
- `SECURITY_STORY_FIX_LABEL` supplies the heading for the remediation summary.
- `hasSecurityStoryFixPage` determines whether the current story has a fix-page destination.
- `SecurityStoryHostFacts` supplies host capabilities, including `fixPage` and the fields used by the Mingo action.
- `securityStoryReaderCopy` chooses host-specific wording for the email action.
- `useLoadingScope` coordinates loading behavior across the card and its children.

## Component Contract

The exported component accepts one object with two required properties:

```typescript
export function SecurityStoryActionRail({
  story,
  host,
}: {
  story: SecurityStory;
  host: SecurityStoryHostFacts;
})
```

### Story Input

The implementation reads these story conditions directly:

- `story.fixLine`: the one-sentence remediation summary displayed by `StoryParagraph`.
- `story.script`: controls whether the executable Mingo action and the separator before the email action are represented while loading and after data is available.
- The complete `story`: passed to the Mingo button, email button, and fix-page link so those controls can derive their own command, mailto target, and destination.

The rail does not transform or mutate the story. Missing optional story content is handled through conditional rendering and the loading scope.

### Host Input

The rail uses these host facts and host-derived behaviors:

- `host.fixPage`: enables the host-specific “How Mingo fixes it” destination.
- `host.runInMingo`: indirectly controls the reader copy returned by `securityStoryReaderCopy` and is forwarded to `FixWithMingoButton`.
- Other `SecurityStoryFixHost` fields are forwarded to the Mingo button through the spread of `host`; the child can use them for host-specific execution or dialog behavior.

The host facts type also supports other security-story page concerns, such as disclosure, PDF, CVE, fact-check, and sharing information. Those fields are not rendered by this component directly.

## Rendering Behavior

The card is rendered as an `aside` using the shared `Card` component with the `fact` variant and accent styling. Its layout is a vertical flex column with the library spacing token and large padding token.

The content order is stable:

1. The fix label appears when the rail is loading or `story.fixLine` exists.
2. `StoryParagraph` renders the fix line with heading size `h3` and a four-line presentation budget.
3. `FixWithMingoButton` occupies the full available width.
4. The centered `or` separator appears when the rail is loading or `story.script` exists.
5. `SecurityStoryEmailStepsButton` occupies the full available width and receives host-specific email copy.
6. `SecurityStoryFixLink` appears only when the host serves fix pages and the story qualifies for one.

```mermaid
flowchart TD
    Start["Render Security Story Action Rail"] --> Loading["Read Loading Scope"]
    Loading --> LabelCheck{"Loading or Fix Line?"}
    LabelCheck -->|"Yes"| Label["Render Fix Label"]
    LabelCheck -->|"No"| Paragraph["Render Fix Paragraph"]
    Label --> Paragraph
    Paragraph --> Mingo["Render Full-Width Mingo Action"]
    Mingo --> ScriptCheck{"Loading or Story Script?"}
    ScriptCheck -->|"Yes"| Separator["Render Centered Separator"]
    ScriptCheck -->|"No"| Email["Render Full-Width Email Action"]
    Separator --> Email
    Email --> HostCheck{"Host Provides Fix Page?"}
    HostCheck -->|"No"| Finish["Finish Card"]
    HostCheck -->|"Yes"| StoryCheck{"Loading or Story Has Fix Page?"}
    StoryCheck -->|"Yes"| Link["Render Fix-Page Link"]
    StoryCheck -->|"No"| Finish
    Link --> Finish
```

## Loading-State Design

The component calls `useLoadingScope` once and uses that state for its own conditional sections. This keeps the card's structure stable while asynchronously read story fields are incomplete:

- The fix label is retained during loading even if the fix line has not arrived.
- The Mingo child renders its own interactive button skeleton while loading.
- The separator is retained during loading even if the script has not arrived.
- The email child renders its own button skeleton while loading.
- The fix link is allowed to render its loading representation when the host supports fix pages.

After loading finishes, the optional sections are governed by actual data. A story without a fix line does not receive the fix label, and a story without a script does not receive the separator or executable Mingo action. The email action remains delegated to its child component.

```mermaid
stateDiagram-v2
    [*] --> Reading
    Reading --> Complete: Loading scope ends
    Reading: Preserve optional card structure
    Reading: Show child loading representations
    Complete --> Executable: Story has script
    Complete --> Manual: Story has no script
    Executable: Show Mingo action
    Executable --> Manual: Reader chooses email steps
    Manual: Show email steps action
```

## Action Paths

### Fix With Mingo

`FixWithMingoButton` receives the complete story and host facts and is rendered with `fullWidth`. The action child owns the distinction between the host-integrated and dialog-based experiences:

- When the host provides `runInMingo`, the child can invoke the host runner with the story script command.
- Without that runner, the child opens its own Mingo fix dialog.
- When the story has no script, the child returns no action after loading.
- During loading, the child supplies an interactive button skeleton.

The action rail therefore does not need to know whether remediation is executed in the host or explained through a dialog.

### Email Steps

`SecurityStoryEmailStepsButton` receives the story and the result of `securityStoryReaderCopy(host).emailSteps`. It renders an outlined, full-width action that derives its mail destination from the story. During loading, the child supplies its own interactive skeleton.

This path supports handing remediation instructions to a person without making the action rail responsible for mailto construction or message formatting.

### How Mingo Fixes It

The final link is guarded by two conditions:

```typescript
host.fixPage && (loading || hasSecurityStoryFixPage(story))
```

`host.fixPage` indicates that the host serves a dedicated fix page for stories. `hasSecurityStoryFixPage(story)` determines whether the current story has the necessary story-level destination. The link component then resolves the final URL and owns its loading presentation.

The link is centered rather than full width because it is a secondary explanatory destination, not the primary remediation control.

## Interaction Flow

```mermaid
sequenceDiagram
    participant Reader
    participant Rail as Security Story Action Rail
    participant Mingo as Fix With Mingo Button
    participant Email as Email Steps Button
    participant FixPageLink as Security Story Fix Link

    Reader->>Rail: Open security story
    Rail->>Rail: Read loading scope and story fields
    Rail->>Mingo: Render story and host facts
    Rail->>Email: Render story and reader copy
    alt Host supports a fix page
        Rail->>FixPageLink: Render when loading or story qualifies
    else Host does not support a fix page
        Rail->>FixPageLink: Do not render
    end
    alt Reader chooses Mingo
        Reader->>Mingo: Activate primary action
        Mingo-->>Reader: Run in host or open fix dialog
    else Reader chooses email
        Reader->>Email: Activate email action
        Email-->>Reader: Open generated steps message
    else Reader chooses explanation
        Reader->>FixPageLink: Open fix-page destination
        FixPageLink-->>Reader: Show how Mingo fixes the story
    end
```

## Accessibility and Layout Semantics

The outer card is rendered as an `aside` and exposes the accessible label `What to do now`, identifying the rail as complementary content beside the story. The primary Mingo action and email action are full width, which gives them a consistent target area within the card. The email separator is centered and uses secondary paragraph tone, visually distinguishing the alternate path from the primary action.

The rail does not add custom keyboard or focus management. Those behaviors remain with the shared `Card`, button, link, loading, and dialog components used by the child actions.

## Dependency Boundaries

```mermaid
flowchart TD
    Story["Security Story"] --> Rail["Security Story Action Rail"]
    Host["Security Story Host Facts"] --> Rail
    Scope["Loading Scope"] --> Rail
    Copy["Security Story Copy"] --> Rail
    Urls["Security Story URL Helpers"] --> Rail
    Rail --> Paragraph["Story Paragraph"]
    Rail --> Mingo["Fix With Mingo Button"]
    Rail --> Email["Email Steps Button"]
    Rail --> Link["Security Story Fix Link"]
```

The boundary is deliberately narrow:

- The rail decides placement, ordering, and top-level visibility conditions.
- `StoryParagraph` decides how the fix sentence is displayed.
- `FixWithMingoButton` decides whether to run a command or open a dialog.
- `SecurityStoryEmailStepsButton` decides how the email destination is generated.
- `SecurityStoryFixLink` decides how the fix-page URL is resolved.
- Shared UI components decide card styling, typography, button behavior, and loading skeletons.

## Maintenance Guidance

When changing this module, preserve the following invariants:

1. Keep the action order consistent: Mingo first, email second, explanatory link last.
2. Keep optional sections loading-aware so the card does not shift unnecessarily while story content is read.
3. Continue passing the complete story to child actions; each child owns its domain-specific derivation.
4. Keep host-specific wording supplied through `securityStoryReaderCopy` rather than hard-coding a single deployment's copy.
5. Keep fix-page visibility gated by both host capability and story eligibility.
6. Avoid adding remediation execution logic to the rail; execution belongs to the Mingo action child and its host integration.

## Operational Summary

At runtime, the Security Story Action Rail is a small orchestration component around a security story's remediation choices. It receives already-loaded or loading story data, preserves a predictable card structure, and delegates execution, email generation, and fix-page navigation to specialized components. Its principal integration points are the `SecurityStory` model, `SecurityStoryHostFacts`, the shared loading scope, security-story copy helpers, and security-story URL helpers.
