# Security Story Evidence Story Link

The Security Story Evidence Story Link module renders the story reference at the bottom of a security-story evidence card. It converts a security story's identity and destination into the host application's content-card link, then presents the story title as a compact, truncating link with a trailing arrow.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by applications in the OpenFrame OSS Frontend repository. Its implementation is client-side because it uses the `useContentCardLink` hook to resolve navigation behavior.

## Module Location

- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib)
- **Source file:** [security-story-evidence-story-link.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-evidence-story-link.tsx)
- **Package:** `@flamingo-stack/openframe-frontend-core`
- **Feature area:** Shared security-story components
- **Runtime surface:** Client-rendered React and TypeScript

## Purpose And Responsibilities

The Security Story Evidence Story Link has three responsibilities:

1. Define the minimum story data required to identify and display a story behind an evidence card.
2. Resolve a navigation target through the shared content-card linking policy.
3. Render a consistent evidence-card footer with a divider, story title, truncation behavior, hover styling, and a right-pointing arrow.

The module does not fetch story data, perform navigation itself, or implement the destination route. It delegates link construction to `useContentCardLink` and delegates the underlying anchor behavior to the package's Next-compatible `Link` shim.

## Architecture Overview

```mermaid
flowchart LR
    EvidenceCard["Security Story Evidence Card"] --> StoryLink["Security Story Evidence Story Link"]
    StoryLink --> LinkHook["useContentCardLink"]
    LinkHook --> LinkShim["Next-Compatible Link"]
    LinkShim --> StoryPage["Security Story Destination"]
    StoryLink --> FooterClass["Evidence Card Footer Class"]
    FooterClass --> FooterLayout["Divider and Compact Footer Layout"]
    StoryLink --> ArrowIcon["Arrow Icon"]
```

The evidence card supplies a `SecurityStoryEvidenceStory` value. The link component combines that value with the security-story document type and passes the resulting link properties to the shared link shim. The footer class and icon are presentation concerns that keep the link visually aligned with other security-story cards.

## Public Components And Constants

### Security Story Evidence Story

`SecurityStoryEvidenceStory` is the input contract for a story shown beneath an evidence card.

| Property | Type | Role |
| --- | --- | --- |
| `title` | `string` | Visible story title and tooltip text. |
| `slug` | `string` | Story identifier passed to the content-card link resolver. |
| `url` | `string` | Candidate story URL passed to the content-card link resolver. |

The contract intentionally keeps display data and navigation data together. The component displays `title`, while `slug` and `url` are used to derive the final link properties.

### EVIDENCE_CARD_FOOT_CLASS

`EVIDENCE_CARD_FOOT_CLASS` is the shared class string for the evidence-card footer. It establishes:

- Automatic placement at the bottom of a flex column with `mt-auto`.
- A vertical layout with `flex flex-col`.
- Compact spacing using the system extra-extra-small spacing token.
- A top border using the ODS border token.
- Top padding using the ODS small-format spacing token.

The class is exported so the evidence-card family can reuse the same footer rule when a card needs equivalent visual treatment.

### Security Story Evidence Story Link

`SecurityStoryEvidenceStoryLink` accepts a single object prop:

```typescript
{ story: SecurityStoryEvidenceStory }
```

It returns a link containing the story title and `Arrow01RightIcon`. The title is rendered in an accent tone, remains on one line, and truncates when space is insufficient. The complete title is preserved in the native `title` attribute for hover inspection.

## Navigation Behavior

The component calls `useContentCardLink` with the following values:

```typescript
useContentCardLink({
  type: SECURITY_STORY_DOCUMENT_TYPE,
  slug: story.slug,
  url: story.url,
})
```

This is the key integration boundary. The component identifies the destination as a security-story document and lets the shared resolver apply the host's content-link rules. As a result, callers do not need to decide independently whether the story should use an internal route, a host-specific URL, or another supported content-card navigation behavior.

The returned link properties are spread onto the imported `Link` component. The component then adds its own footer classes and the `group/story` group name used by the title's hover underline rule.

## Rendering Structure

```mermaid
flowchart TD
    Input["Story Title, Slug, and URL"] --> Resolve["Resolve Content Card Link"]
    Resolve --> Anchor["Render Link Element"]
    Anchor --> Footer["Apply Footer Layout and Border"]
    Footer --> Text["Render Accent Story Title"]
    Text --> Truncate["Truncate Long Title"]
    Truncate --> Tooltip["Expose Full Title on Hover"]
    Anchor --> Arrow["Render Right Arrow"]
```

The title and arrow are siblings inside the accent-toned text container. The title span is allowed to shrink and truncate, while the arrow has `shrink-0`, so the navigation affordance remains visible even when the title is long.

## Visual And Interaction Contract

### Footer Layout

The link itself owns the footer layout. `EVIDENCE_CARD_FOOT_CLASS` places the footer after the card's main content, separates it with a top border, and provides tokenized spacing. This makes the story reference read as supporting metadata rather than as part of the evidence body.

### Title Handling

The title span uses `truncate`, which provides the expected single-line overflow behavior. The `title` attribute retains the complete value for users who hover over truncated text. The `group-hover/story:underline` class adds an underline when the surrounding link is hovered.

### Arrow Placement

`Arrow01RightIcon` is rendered at size `16` with `aria-hidden="true"`. It is marked as non-shrinking so it stays immediately after the visible title rather than being pushed out of the available width.

### Accessibility

The component relies on the link element for the primary interactive semantics and marks the decorative arrow as hidden from assistive technology. The story title is available as link content. When visual truncation occurs, the native title attribute provides access to the full title through a browser tooltip.

## Component Interaction

```mermaid
sequenceDiagram
    participant Card as Evidence Card
    participant StoryLink as Story Link
    participant Resolver as Content Link Resolver
    participant LinkShim as Link Shim
    Card->>StoryLink: Provide story title, slug, and URL
    StoryLink->>Resolver: Resolve security-story document link
    Resolver-->>StoryLink: Return link properties
    StoryLink->>LinkShim: Render resolved properties and footer classes
    LinkShim-->>Card: Display title and arrow as a navigable footer
```

The component is synchronous from the caller's perspective. Link resolution occurs during render through the hook, and no asynchronous loading or mutation is defined in this file.

## Dependencies

| Dependency | Source | Responsibility |
| --- | --- | --- |
| `Link` from `embed-shims/next-link` | `@flamingo-stack/openframe-frontend-core` | Provides the package's Next-compatible link boundary. |
| `SECURITY_STORY_DOCUMENT_TYPE` from security-story types | `@flamingo-stack/openframe-frontend-core` | Identifies the destination as a security-story document. |
| `cn` from `utils/cn` | `@flamingo-stack/openframe-frontend-core` | Combines the exported footer class with the local group class. |
| `useContentCardLink` from chat entity cards | `@flamingo-stack/openframe-frontend-core` | Resolves host-aware content-card navigation properties. |
| `Arrow01RightIcon` from generated icons | `@flamingo-stack/openframe-frontend-core` | Supplies the trailing navigation icon. |
| `Span` from UI typography | `@flamingo-stack/openframe-frontend-core` | Provides the accent-toned inline text container. |

The broader security-story feature also includes evidence-card, evidence-strip, story-detail, record-link, named-link, and story-link components. Those neighboring components are complementary integration points, but this module only directly defines the evidence-card story footer described above.

## Data Flow

```mermaid
flowchart LR
    StoryData["Security Story Evidence Story"] --> Fields["title, slug, url"]
    Fields --> ResolverInput["Document Type plus Story Identity"]
    ResolverInput --> ResolvedLink["Resolved Link Props"]
    ResolvedLink --> RenderedLink["Rendered Story Footer Link"]
    Fields --> VisibleTitle["Visible and Tooltip Title"]
    RenderedLink --> Destination["Host-Resolved Story Destination"]
```

Only the story identity and candidate URL participate in link resolution. The title is presentation data and is not used to construct the destination.

## Usage Pattern

A parent evidence-card component can provide a story object to the link component:

```tsx
<SecurityStoryEvidenceStoryLink
  story={{
    title: 'Example security story',
    slug: 'example-security-story',
    url: '/security-stories/example-security-story',
  }}
/>
```

The example illustrates the shape of the contract. The final navigation behavior remains controlled by `useContentCardLink`, rather than by manually concatenating a route in the caller.

## Process Flow

```mermaid
flowchart TD
    Start["Evidence Card Has Story"] --> Validate["Receive Required Story Fields"]
    Validate --> Resolve["Resolve Security Story Content Link"]
    Resolve --> Render["Render Footer Link"]
    Render --> Fit{"Title Fits Available Width?"}
    Fit -->|"Yes"| Full["Show Full Title"]
    Fit -->|"No"| Short["Show Truncated Title"]
    Short --> Hover["Expose Full Title in Tooltip"]
    Full --> Arrow["Keep Arrow Visible"]
    Hover --> Arrow
    Arrow --> End["User Can Open Story"]
```

The component has no explicit error or empty-state branch. Its contract requires `title`, `slug`, and `url` strings, so callers are responsible for supplying the story data needed for meaningful output.

## Maintenance Notes

- Preserve `SECURITY_STORY_DOCUMENT_TYPE` when changing link construction; it keeps the destination in the security-story content domain.
- Use the shared `useContentCardLink` resolver instead of assembling a route locally.
- Keep the arrow non-shrinking so long titles do not remove the navigation cue.
- Preserve the `title` attribute when changing truncation behavior so the full story title remains discoverable.
- Prefer the existing ODS spacing and border tokens in `EVIDENCE_CARD_FOOT_CLASS` rather than introducing one-off dimensions.
- If the shared link contract changes, update the component and its callers together because the component spreads the resolver's returned properties directly onto `Link`.

## Source Components

The implementation defines these public symbols:

- `EVIDENCE_CARD_FOOT_CLASS`
- `SecurityStoryEvidenceStory`
- `SecurityStoryEvidenceStoryLink`

The authoritative implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-evidence-story-link.tsx).
