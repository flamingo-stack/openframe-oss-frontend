# Page Topic Label

The Page Topic Label module provides a small, low-emphasis diagnostic stamp for pages that participate in OpenFrame's page-topic system. It renders the page's resolved address while using the page topic as the presence check and as the comparison value for its tooltip.

The component is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by shared OpenFrame surfaces such as quick-action layouts. It is not user-facing page copy; its purpose is to help maintainers verify that a page's mounted address and hub topic are aligned.

## Purpose And Scope

Page Topic Label solves one narrow problem: exposing page identity at the point where page-scoped content, such as FAQs or quick actions, is edited or reviewed.

It keeps two related values distinct:

- **Page address**: the address calculated for the mounted page. This is the value displayed in the label and stored in `data-page-address`.
- **Page topic**: the topic used to tag page-scoped content. This is stored in `data-page-topic` and determines whether the label renders.

When the host application mounts a hub page below a different path, these values can differ. For example, a mounted address can be `/help-center/faqs` while the hub topic is `/faqs`. The label displays the mounted address and changes its tooltip to identify the hub tag.

## Module Architecture

Page Topic Label is a presentation component with no local state, data fetching, navigation, or event handling. It reads page identity from the page-topics context, combines an optional caller class with its baseline classes, and returns either one paragraph element or no output.

```mermaid
flowchart TD
    Provider["Page Topics Provider"] --> Address["usePageAddress"]
    Provider --> Topic["usePageTopic"]
    Address --> Label["Page Topic Label"]
    Topic --> Label
    Label --> ClassNames["cn Class Name Merge"]
    Label --> Output["Diagnostic Paragraph"]
```

The component belongs to the frontend-core library rather than application-specific page code. Applications configure the surrounding page-topics context; Page Topic Label only presents the resulting values.

## Component Inventory

### Page Topic Label

`PageTopicLabel` is the exported React client component. Its behavior is deterministic for a given page-topics context:

1. Read the resolved topic with `usePageTopic()`.
2. Read the resolved address with `usePageAddress()`.
3. Return `null` if either value is absent.
4. Otherwise render a paragraph containing the address.
5. Add diagnostic attributes, a comparison-aware tooltip, and merged styling.

### Page Topic Label Props

`PageTopicLabelProps` contains one optional prop:

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `className` | `string` | Not set | Additional class names merged with the component's baseline classes. |

The component does not accept a label override, topic override, address override, click handler, or navigation target. Those values must come from the page-topics context so every surface reads page identity from the same source.

## Context Integration

The component depends on the page-topics context exposed by the frontend-core library. The provider can inherit a base path and a topic-visibility setting from an outer provider, while the hooks resolve the current pathname from the supplied pathname or the router pathname.

Conceptually, the resolution path is:

```mermaid
flowchart LR
    Context["Page Topics Context"] --> Path["Explicit Pathname or Router Pathname"]
    Context --> Base["Optional Base Path"]
    Path --> AddressRule["Page Address Resolution"]
    Path --> TopicRule["Page Topic Resolution"]
    Base --> TopicRule
    AddressRule --> Address["Address"]
    TopicRule --> Topic["Topic"]
    Address --> Component["Page Topic Label"]
    Topic --> Component
```

The component itself does not inspect the URL, normalize paths, or apply the base path. Those responsibilities belong to `usePageAddress` and `usePageTopic` and their page-topics context utilities.

## Rendering Contract

When both values are available, the output has the following semantic shape:

```typescript
<p
  data-page-topic={topic}
  data-page-address={address}
  title={address === topic ? 'Page topic' : `Tagged as ${topic}`}
  className={mergedClasses}
>
  {address}
</p>
```

The exact implementation uses the shared `cn` helper to merge class names. The baseline presentation classes are:

- `leading-none` for compact line height
- `text-ods-text-muted` for muted text styling
- `opacity-60` for deliberately faint presentation
- `text-badge` for the badge-sized text treatment

A caller-provided `className` is merged after these defaults through `cn`, which uses class-name normalization and Tailwind conflict resolution.

## Conditional Rendering

The component is intentionally absent unless both the topic and address are truthy.

```mermaid
flowchart TD
    Start["Render Page Topic Label"] --> Read["Read Topic and Address"]
    Read --> Complete{{"Are Both Values Present?"}}
    Complete -->|"No"| Empty["Return null"]
    Complete -->|"Yes"| Compare{{"Does Address Equal Topic?"}}
    Compare -->|"Yes"| Generic["Use Page topic Tooltip"]
    Compare -->|"No"| Tagged["Use Tagged as Topic Tooltip"]
    Generic --> Paragraph["Render Address Paragraph"]
    Tagged --> Paragraph
```

This guard prevents an empty diagnostic artifact from appearing when a page has not been configured for topics or when the address cannot be resolved. It also means consumers do not need to add a separate feature flag around the component for basic safety.

## Tooltip Semantics

The tooltip communicates whether the page address and topic are identical:

- When `address === topic`, the title is **Page topic**. The page is using the topic directly as its address.
- When the values differ, the title is **Tagged as _topic_**. The visible address remains the host-mounted address, while the topic explains how the page's content is tagged in the hub.

This distinction is useful for embedded or mounted pages, where navigation paths and content taxonomy may intentionally differ.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Page
    participant Context as Page Topics Context
    participant Label as Page Topic Label
    participant DOM as Browser DOM
    Host->>Context: Provide pathname and optional base path
    Label->>Context: Request page topic
    Context-->>Label: Return resolved topic
    Label->>Context: Request page address
    Context-->>Label: Return resolved address
    alt Topic or address is absent
        Label-->>Host: Render nothing
    else Both values are present
        Label->>Label: Compare address with topic
        Label->>DOM: Render paragraph with address and data attributes
    end
```

## Usage Pattern

Place `PageTopicLabel` inside a page or shared surface that is already below a configured page-topics provider. The component should not be used as a replacement for page headings or navigation labels.

```tsx
import { PageTopicLabel } from '@flamingo-stack/openframe-frontend-core';

export function QuickActionSurface() {
  return (
    <section>
      <PageTopicLabel className="mb-2" />
      {/* Page-scoped quick actions */}
    </section>
  );
}
```

The example supplies only presentation customization. It deliberately does not pass a topic or address because those values are resolved by the shared context.

## Integration Boundaries

The module has four meaningful boundaries:

| Boundary | Responsibility |
| --- | --- |
| Page-topics context | Supplies the pathname, base path, and page-topic resolution environment. |
| `usePageTopic` | Resolves the content-tagging topic. |
| `usePageAddress` | Resolves the mounted page address. |
| `cn` | Merges baseline and caller-provided class names. |

Page Topic Label does not own any of these upstream concerns. Changes to path normalization, topic matching, or provider configuration should be made in the page-topics context and utility layer rather than duplicated in this component.

## Accessibility And Diagnostics

The rendered paragraph is non-interactive and contains the page address as visible text. Its `title` attribute provides a native hover explanation for maintainers. The `data-page-topic` and `data-page-address` attributes make the resolved values inspectable in browser developer tools and available to diagnostic or test selectors.

Because the label is intentionally faint and diagnostic, it should remain adjacent to the page-scoped surface it explains. It should not be treated as a primary heading, a link, or an interactive control.

## Testing Considerations

The frontend-core library contains a dedicated test file for this component at `openframe-frontend-core/src/components/__tests__/page-topic-label.test.tsx`. Tests should preserve the following contract:

- No output is produced when the topic is absent.
- No output is produced when the address is absent.
- The address is rendered as the paragraph text when both values exist.
- `data-page-topic` contains the topic.
- `data-page-address` contains the address.
- Equal address and topic values produce the `Page topic` title.
- Different values produce the `Tagged as ...` title.
- Caller classes are merged with the baseline classes.

The component has no asynchronous behavior, local state, or side effects, so tests can focus on context-hook results and rendered output.

## Dependency And Ownership Notes

The Page Topic Label implementation is part of the OpenFrame OSS Library's `@flamingo-stack/openframe-frontend-core` artifact. This repository consumes that artifact at the pinned package URL recorded in the repository ecosystem metadata.

Source implementation: [Page Topic Label source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/page-topic-label.tsx)

The component's known shared-library callers include quick-action wall surfaces. Because the component is public in the library artifact, application consumers should treat its exported name and prop shape as part of the reusable frontend-core API.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between the displayed address and the tagging topic.
2. Keep the absence guard so unconfigured pages render no diagnostic element.
3. Keep both data attributes stable; they are useful for inspection and tests.
4. Update the tooltip contract and tests together if the comparison semantics change.
5. Prefer shared page-topics resolution over local pathname parsing.
6. Keep the label visually subordinate to the page content it diagnoses.
