# Security Story Fact Card

The Security Story Fact Card module provides a compact presentation primitive for one labeled fact in a security story or CVE experience. It renders a secondary label above a value, supports typography sizing and line limits, and participates in the shared loading-scope system so the label remains visible while the value is replaced by loading bars.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` package from the OpenFrame OSS Library and is consumed by this repository's web application. The source implementation is available in [`security-story-fact-card.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fact-card.tsx).

## Purpose and Scope

Security Story Fact Card is intentionally presentational. It does not fetch records, interpret security findings, or decide which facts should be shown. Its responsibilities are to:

- Provide a consistent fact-card surface through the shared `Card` component.
- Render the fact label with secondary typography.
- Render arbitrary React content as the fact value.
- Apply a default value size and a two-line loading skeleton.
- Combine explicit loading with the ambient loading scope.
- Mark facts that are optional without changing their visible content.
- Prevent long unbroken values, such as commit hashes or long links, from escaping the card.

The component is used by higher-level security-story sections, including `StoryAffects` and `StoryImpact`. Those sections supply domain-specific labels and values while Security Story Fact Card owns the shared visual treatment.

## Position in the Frontend Architecture

The component belongs to the shared security-story component family in the OpenFrame frontend core package. It sits between domain-oriented story sections and lower-level design-system primitives.

```mermaid
flowchart TD
    StoryData["Security Story Data"] --> StoryAffects["Story Affects"]
    StoryData --> StoryImpact["Story Impact"]
    StoryAffects --> FactCard["Security Story Fact Card"]
    StoryImpact --> FactCard
    FactCard --> Card["Shared Card"]
    FactCard --> Typography["Shared Typography"]
    FactCard --> LoadingScope["Shared Loading Scope"]
    Card --> Browser["Rendered Fact Surface"]
    Typography --> Browser
    LoadingScope --> Browser
```

The package is an upstream dependency of OpenFrame OSS Frontend through the pinned `@flamingo-stack/openframe-frontend-core` artifact. NATS and other platform dependencies are outside this component's rendering path.

## Component Contract

`SecurityStoryFactCard` is a public function component with the following contract:

| Prop | Type | Default | Behavior |
|---|---|---:|---|
| `label` | `string` | Required | Text displayed above the value in secondary `h5` typography. |
| `children` | `ReactNode` | `undefined` | Value content displayed below the label. It may be text, a link, or another renderable React value. |
| `size` | `TypographyProps['size']` | `'h4'` | Typography size passed to the value paragraph. |
| `lines` | `TypographyProps['lines']` | `2` | Line count passed to the value paragraph and used for its loading state. |
| `loading` | `TypographyProps['loading']` | `false` | Explicitly requests value loading presentation. |
| `optional` | `boolean` | `undefined` | Adds the `data-loading-optional` marker when truthy, allowing surrounding loading and presentation conventions to identify an optional fact. |

The component also accepts the selected `TypographyProps` fields through the intersection in its TypeScript props definition. It does not expose arbitrary card properties or a separate loading label prop.

## Rendering Structure

The rendered structure has three important layers:

1. A `Card` with `variant="fact"` provides the fact-specific container styling.
2. A `Span` displays the label with `size="h5"` and `tone="secondary"`.
3. A `P` displays the value with the requested size, line count, and loading state.

The card uses a column layout, a small system-token gap, and a medium system-token padding. The value paragraph applies `overflow-wrap: anywhere`, which is important for evidence links, hashes, and other values that may not contain natural break points.

```mermaid
flowchart LR
    CardNode["Fact Card Container"] --> Label["Secondary Label"]
    CardNode --> Value["Value Paragraph"]
    Label --> LabelProps["h5 and secondary tone"]
    Value --> ValueProps["size and line count"]
    Value --> Wrap["Wrap Anywhere"]
    Value --> Loading["Skeleton When Loading"]
```

## Loading Behavior

Loading is calculated as the logical OR of the ambient loading scope and the component's explicit `loading` prop:

```typescript
const loading = useLoadingScope() || !!loadingProp;
```

This gives parent sections two ways to coordinate loading:

- A page or section can establish a loading scope and automatically put all descendant fact cards into their loading state.
- A caller can set `loading` for one card when only that value is unavailable.

The label is always rendered. When loading is active, the value paragraph receives `loading={true}` and the configured `lines` count, so the typography system can draw value bars while preserving the fact's identity. The default `lines` value is the module constant `FACT_LINES`, set to `2`.

```mermaid
flowchart TD
    Parent["Parent Story Section"] --> Scope["Loading Scope"]
    Scope --> Ambient["useLoadingScope()"]
    Explicit["loading Prop"] --> Combine{{"Either Loading Source?"}}
    Ambient --> Combine
    Combine -->|"Yes"| Skeleton["Value Skeleton"]
    Combine -->|"No"| Content["Value Children"]
    Label["Fact Label"] --> Visible["Label Remains Visible"]
    Skeleton --> Visible
    Content --> Visible
```

`optional` does not suppress the card or its value. When truthy, it becomes the boolean-style `data-loading-optional` attribute on the card. This metadata lets surrounding loading or styling behavior distinguish facts that are not present for every record.

## Data Flow and Interaction

Security Story Fact Card receives already-prepared display data. It does not transform a `SecurityStory`, calculate impact, or provide fallback copy. The parent component is responsible for selecting the value before rendering the card.

For example, `StoryAffects` passes `story.whoAffected` or `story.forYou` to the affected fact and supplies fallback copy for the not-affected fact. `StoryImpact` uses the card for the story's own at-risk value and changes the value size to `h3`; it also renders a loading-only card while impact data is being fetched.

```mermaid
sequenceDiagram
    participant Section as "Story Section"
    participant Card as "Security Story Fact Card"
    participant Scope as "Loading Scope"
    participant UI as "Typography and Card UI"
    Section->>Card: "Provide label, value, and presentation props"
    Card->>Scope: "Read ambient loading state"
    Scope-->>Card: "Return loading or ready"
    Card->>Card: "Combine ambient and explicit loading"
    Card->>UI: "Render fact card, label, and value"
    UI-->>Card: "Render value or line skeleton"
    Card-->>Section: "Display consistent fact surface"
```

## Consumers and Composition

The code graph identifies two direct consumers in the OpenFrame OSS Library:

- `StoryAffects` uses two cards for affected and not-affected information, then optionally renders a separate “how to find out” paragraph.
- `StoryImpact` uses a card for the at-risk fact and supplies `size="h3"`; in its loading branch it renders a one-line loading card before its impact tiles.

These consumers demonstrate the intended composition boundary: Security Story Fact Card handles one fact, while the surrounding section handles grids, ordering, domain labels, fallbacks, and additional explanatory content.

The broader security-story family also contains cards and sections for evidence, figures, history, fixes, sources, and story details. Those components should compose with Security Story Fact Card rather than duplicate its label/value/loading treatment.

## Layout and Accessibility Considerations

- The card's internal layout is a vertical flex column, so the label precedes the value in the accessibility and visual reading order.
- Labels use secondary tone to distinguish metadata from the primary fact value.
- The component does not manufacture an HTML definition-list relationship or an accessible name. If a caller needs a semantic relationship between a label and value, the parent composition must provide it.
- `overflow-wrap: anywhere` prevents a long single token from forcing horizontal overflow.
- `data-loading-optional` is a state marker, not visible copy. It should not be treated as a replacement for an accessible explanation of missing optional data.
- The component does not add links or click handlers. Interactive behavior belongs in the child content or the parent section.

## Styling and Design-System Dependencies

Security Story Fact Card relies on shared primitives rather than defining its own visual tokens:

| Dependency | Role |
|---|---|
| `Card` with `variant="fact"` | Supplies the fact-card surface and variant styling. |
| `Span` | Displays the label using `h5` sizing and secondary tone. |
| `P` | Displays the value, applies typography sizing and line loading, and receives the wrapping class. |
| `useLoadingScope` | Provides section-level loading coordination. |
| `TypographyProps` | Supplies the supported `size`, `lines`, and `loading` prop types. |

The layout uses the design-system spacing tokens `--spacing-system-xsf` and `--spacing-system-mf` instead of hard-coded spacing values.

## State Matrix

| Ambient Scope | Explicit `loading` | `optional` | Value Presentation |
|---|---:|---:|---|
| Ready | Omitted or false | Omitted or false | Children render normally. |
| Ready | True | Any | Children are replaced by the typography loading presentation. |
| Loading | Omitted or false | Omitted or false | Children are replaced by the typography loading presentation. |
| Loading | Any | True | Loading presentation plus `data-loading-optional` metadata. |
| Ready | Omitted or false | True | Children render normally plus `data-loading-optional` metadata. |

## Usage Guidance

Use Security Story Fact Card when a section needs a labeled, single-value fact with the standard security-story card treatment. Keep the value prepared and concise at the parent level.

```tsx
<SecurityStoryFactCard label="Who is affected">
  {story.whoAffected ?? story.forYou}
</SecurityStoryFactCard>
```

For a larger value style or an explicitly controlled loading state, pass the supported typography props:

```tsx
<SecurityStoryFactCard label="At risk" size="h3" lines={1} loading={isLoading}>
  {impact.data?.value}
</SecurityStoryFactCard>
```

For facts that are not available on every record, mark the card as optional:

```tsx
<SecurityStoryFactCard label="Fixed in" optional loading={isLoading}>
  {fixedVersion}
</SecurityStoryFactCard>
```

The examples show the component contract; callers should use the exact typography size values exported by the installed OpenFrame frontend core version.

## Maintenance Notes

- Preserve the ambient-loading OR explicit-loading behavior when changing the component. Removing either source can make parent loading states inconsistent.
- Keep the label outside the loading replacement so users retain context during skeleton rendering.
- Retain arbitrary wrapping for values that may be long, opaque, or externally supplied.
- Treat `FACT_LINES` as a presentation default. Callers with a known one-line or multi-line value can override `lines` without changing the component.
- Keep domain decisions, fallback text, and data fetching in higher-level security-story components.
- The component is defined in the OpenFrame OSS Library, not locally in OpenFrame OSS Frontend. Changes to its implementation should be coordinated with the pinned `@flamingo-stack/openframe-frontend-core` artifact version consumed by this application.

## Related Source Components

The following verified source components are the primary composition points for Security Story Fact Card:

- `StoryAffects` — composes affected and not-affected facts.
- `StoryImpact` — composes the at-risk fact and its loading state.
- `Card`, `Span`, `P`, and `useLoadingScope` — provide the lower-level UI and loading primitives imported by the component.

For implementation details, consult the [Security Story Fact Card source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-fact-card.tsx).
