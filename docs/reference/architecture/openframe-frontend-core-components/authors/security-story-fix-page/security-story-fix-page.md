# Security Story Fix Page

The Security Story Fix Page is the dedicated “How Mingo fixes it” view for a security story. It is supplied by the OpenFrame Frontend Core library and is run by the web application in this repository. The page explains the remediation flow, presents host-supplied fix examples, and gives the reader two primary actions: return to the originating story or open the Mingo fixing experience.

Implementation source: [security-story-fix-page.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-page.tsx)

## Purpose and Scope

Security Story Fix Page is a composition component rather than a data-fetching feature. It receives the security story, the story URL, fix examples, host integration details, and optional related content from its caller. It then assembles the page layout from shared library components.

The component is responsible for:

- Establishing the article-detail page frame.
- Building the breadcrumb and title content from the story and the active agent identity.
- Rendering the three-step fix explanation.
- Rendering the supplied fix examples, including their loading-state sizing.
- Providing navigation back to the story.
- Providing the primary action that opens the Mingo fix flow.
- Displaying optional host disclosure text.
- Rendering optional host-provided content below the main page body.

The component does not create or populate fix examples. Its source explicitly describes the examples as host-driven, so the application integrating the library owns their retrieval and content.

## Module Context

The module is part of the `shared/security-story` component family in `@flamingo-stack/openframe-frontend-core`. Its closest collaborators in the supplied module tree are:

- `SecurityStoryFixSteps`, which explains the remediation process.
- `SecurityStoryFixExamples`, which displays the host-provided examples.
- `FixWithMingoButton`, which starts the Mingo interaction.
- `SecurityStoryHostFacts`, which supplies host integration data such as disclosure text.
- `security-story-copy`, which generates story-specific labels and copy.
- `security-story-page-frame`, which supplies story-parent breadcrumb information.
- Shared layout, button, typography, icon, identity, and loading components.

The surrounding security-story family also contains story cards, detail pages, CVE pages, evidence views, facts, figures, links, and phone actions. Security Story Fix Page focuses specifically on the remediation subpage and delegates those broader concerns to its sibling components.

## Architecture Overview

```mermaid
flowchart TD
    HostApp["Host Application"] --> Page["Security Story Fix Page"]
    Page --> Layout["Article Detail Layout"]
    Page --> Header["Page Title Header"]
    Page --> Steps["Security Story Fix Steps"]
    Page --> Examples["Security Story Fix Examples"]
    Page --> Back["Back to Story Button"]
    Page --> Mingo["Fix with Mingo Button"]
    Page --> Disclosure["Optional Disclosure"]
    Page --> Related["Optional Related Content"]
    Header --> Copy["Security Story Copy Utilities"]
    Header --> Identity["Agent Identity Hook"]
    Page --> StoryFrame["Story Page Frame Utilities"]
```

## Public API

### SecurityStoryFixPageProps

`SecurityStoryFixPageProps` defines the data and extension points required by the page:

| Property | Type | Required | Purpose |
| --- | --- | --- | --- |
| `story` | `SecurityStory` | Yes | The security story being remediated. |
| `storyHref` | `string` | Yes | The address of the story’s own page. It is used by the breadcrumb and back button. |
| `examples` | `readonly SecurityStoryFixExample[]` | Yes | Host-provided examples shown by the examples section. |
| `host` | `SecurityStoryFixHost & Pick<SecurityStoryHostFacts, 'disclosure'>` | Yes | Host integration values passed to the Mingo action and the optional disclosure. |
| `relatedContent` | `ReactNode` | No | Host-provided content rendered below the page’s action area, such as the story FAQ. |

The page does not expose local state or callbacks in its public props. Interaction behavior is delegated to the composed button and child components.

### SecurityStoryFixPage

`SecurityStoryFixPage` accepts `SecurityStoryFixPageProps` and returns the complete article-detail view. It is a client component because it uses the agent identity and loading-scope hooks and composes interactive controls.

## Render Structure

The rendered hierarchy is intentionally linear. The layout contains one vertical content column with system spacing between the major sections:

1. `ArticleDetailLayout` establishes the page-level article frame.
2. `PageTitleHeader` renders the story breadcrumb, current page label, title, and supporting line.
3. `SecurityStoryFixSteps` describes how the agent fixes the issue.
4. `SecurityStoryFixExamples` renders the examples supplied by the host.
5. The action area renders navigation, the Mingo action, and optional disclosure.
6. `relatedContent` is rendered last when supplied.

```mermaid
flowchart TD
    Start["Render Security Story Fix Page"] --> Resolve["Resolve Agent Name and Story Subject"]
    Resolve --> Header["Render Breadcrumb, Title, and Supporting Line"]
    Header --> Steps["Render Fix Steps"]
    Steps --> Examples["Render Fix Examples"]
    Examples --> Actions["Render Back and Mingo Actions"]
    Actions --> Disclosure{{"Disclosure Provided?"}}
    Disclosure -->|"Yes"| ShowDisclosure["Render Secondary Disclosure Text"]
    Disclosure -->|"No"| Related{{"Related Content Provided?"}}
    ShowDisclosure --> Related
    Related -->|"Yes"| ShowRelated["Render Related Content"]
    Related -->|"No"| Finish["Complete Page"]
    ShowRelated --> Finish
```

## Title, Breadcrumb, and Copy Resolution

The page derives display text instead of hard-coding story-specific labels:

- `useAgentIdentityName(SECURITY_STORY_AGENT)` resolves the configured agent name.
- `securityStorySubject(story)` derives the product or subject associated with the story.
- `securityStoryCrumb(story)` creates the story breadcrumb label.
- `howAgentFixesLabel(agentName)` creates the current-page label.
- `howAgentFixesLabel(agentName, subject)` creates the title, which follows the “How [agent] fixes [subject]” pattern.
- `howAgentFixesLine(agentName, count)` creates the supporting sentence and receives the number of examples currently represented by the page.
- `storyParents()` supplies the parent breadcrumb entries.

The title header is marked as loading while the agent name is unavailable. This prevents the page from presenting a partially resolved agent-specific title as final content.

## Loading Behavior

Loading is obtained from `useLoadingScope()`. The value affects two page-level decisions:

1. The title header receives `loading={!agentName}`. The header can therefore present its own loading treatment while the agent identity is unresolved.
2. The examples count is set to `FIX_EXAMPLES_SKELETON_COUNT` while the loading scope is active. Otherwise, the count is `examples.length`.

That count is passed to `howAgentFixesLine` so the supporting line remains consistent with the examples section’s loading or loaded state. The page itself does not fetch data or maintain a separate examples-loading state.

The title and supporting line also provide responsive line budgets:

| Content | Phone | Medium | Large |
| --- | ---: | ---: | ---: |
| Title | 2 lines | 1 line | 1 line |
| Supporting line | 3 lines | 1 line | 1 line |

## Fix Examples

`SecurityStoryFixExamples` receives the immutable `examples` array directly. This keeps example ownership with the host application while allowing the library to control the presentation and skeleton behavior.

The page uses the same loading-aware count for copy and examples sizing, but it does not transform, sort, or synthesize example records. Any example-specific rendering, such as example rows or result content, belongs to the fix-example components in the same security-story family.

## Action Area

The action area is a responsive flex container. On narrower screens, controls use `PHONE_FULL_WIDTH_CLASS` so the actions can occupy the available phone width. At the `content-md` breakpoint, the controls can lay out horizontally, wrap, and align vertically.

### Back to the Story

The outlined `Button` navigates to `storyHref` and uses `Arrow01LeftIcon` at size 20. Its accessible visible label comes from `BACK_TO_STORY_LABEL`, keeping navigation wording centralized with the other security-story copy.

### Fix with Mingo

`FixWithMingoButton` is the accent action and receives:

- The current `story`.
- All values from `host`.
- `tryAgentLabel` as its label source.
- The same phone-width class used by the back button.

The page does not implement the Mingo conversation or fix workflow itself. It supplies the story and host contract to the dedicated action component, which owns that interaction.

### Disclosure

When `host.disclosure` is truthy, the page renders it as secondary-tone paragraph text below the buttons. The paragraph is marked with `data-loading-optional`, indicating that disclosure is optional from the loading presentation’s perspective. When no disclosure exists, no placeholder is rendered.

## Related Content Extension Point

`relatedContent` is rendered after the action area without additional wrapping or transformation. This allows the host application to append story-specific material, such as a FAQ, while keeping the fix page’s core composition reusable.

Because the slot is optional, callers can use the same page for experiences that do not have related content. The component does not assume the slot’s concrete structure.

## Data and Interaction Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Page as Security Story Fix Page
    participant Identity as Agent Identity Hook
    participant Copy as Security Story Copy
    participant Examples as Fix Examples
    participant Mingo as Fix with Mingo Button

    Host->>Page: Provide story, storyHref, examples, host, and relatedContent
    Page->>Identity: Resolve SECURITY_STORY_AGENT name
    Page->>Copy: Derive subject, crumb, title, and supporting line
    Page->>Examples: Pass examples for presentation
    Page->>Mingo: Pass story and host integration values
    Mingo-->>Host: Start the Mingo fix interaction
    Host-->>Page: Render optional disclosure and related content
```

## Responsive and Layout Behavior

The component uses shared layout primitives rather than defining page-specific breakpoints:

- `ArticleDetailLayout` owns the outer article-detail presentation.
- The inner container is a minimum-width-safe vertical flex column.
- Major sections are separated using the system extra-large spacing token.
- The action group switches from a column layout to a wrapping row at `content-md`.
- Both primary actions apply the shared phone full-width class.
- The title header receives explicit line budgets for phone, medium, and large layouts.

This arrangement keeps the explanatory content readable on small screens while allowing the actions to share a row on wider screens.

## Dependency Responsibilities

| Dependency | Responsibility in Security Story Fix Page |
| --- | --- |
| `SecurityStory` and `SecurityStoryFixExample` types | Define the story and example data contracts. |
| `SecurityStoryFixHost` and `SecurityStoryHostFacts` | Define host integration data and disclosure support. |
| `useAgentIdentityName` | Resolves the configured security-story agent display name. |
| Security-story copy utilities | Produce labels, title text, story subject text, and supporting copy. |
| `storyParents` | Supplies the parent breadcrumb entries for the story page family. |
| `ArticleDetailLayout` | Provides the article-detail page frame. |
| `PageTitleHeader` | Renders breadcrumb, current label, title, loading state, and supporting line. |
| `SecurityStoryFixSteps` | Presents the remediation steps. |
| `SecurityStoryFixExamples` | Presents host-supplied examples and example skeletons. |
| `FixWithMingoButton` | Starts the Mingo fix experience. |
| `Button` and `Arrow01LeftIcon` | Provide the outlined return action and its leading icon. |
| `P` | Presents optional disclosure text with secondary tone. |
| `useLoadingScope` | Coordinates the page’s loading-aware title and example count. |

## Integration Guidance

A host should provide a stable story URL and pass the same URL to both `storyHref` and any surrounding routing mechanism. The `examples` value should represent the examples the host wants displayed; the page will not retrieve them. Host integration values required by `FixWithMingoButton` should be passed through `host` unchanged, along with optional disclosure text when the experience needs to explain the action.

A typical integration sequence is:

1. Resolve the security story and its canonical page URL.
2. Resolve or prepare the host-specific fix examples.
3. Construct the `SecurityStoryFixHost` values required by the Mingo action.
4. Render `SecurityStoryFixPage` with the story, URL, examples, host data, and any FAQ or related content.
5. Let the composed Mingo button own the fix interaction and let the back button return to the canonical story page.

## Design Constraints and Non-Responsibilities

Security Story Fix Page deliberately does not:

- Fetch or mutate story data.
- Generate fix examples.
- Implement the Mingo conversation UI.
- Decide how related content is structured.
- Duplicate the rendering logic owned by the fix steps or examples components.
- Maintain independent application state for routing or remediation progress.

These boundaries make the module a predictable page composition layer. Data acquisition and host-specific behavior remain in the application, while shared security-story presentation remains in the frontend core library.

## Source Reference

The implementation and exported `SecurityStoryFixPageProps` contract are defined in the OpenFrame OSS Library source file:

[Security Story Fix Page source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fix-page.tsx)
