# Security Story Affects

The Security Story Affects module presents the audience-facing answer to two related questions: who a security story affects and who it does not affect. It also displays a short discovery instruction when the story provides one. The module is a small client-side React component in the OpenFrame Frontend Core security-story component family and is consumed by applications through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose And Scope

The Security Story Affects module turns a narrow subset of a `SecurityStory` record into a consistently structured section:

- An **affected** fact card containing `whoAffected`, falling back to `forYou`.
- A **not affected** fact card containing `notAffected`, falling back to the literal message `The sources do not say.`.
- An optional secondary paragraph beginning with `How to find out:` and containing `howToFind`.

The module does not determine whether a reader is affected. It renders the content already supplied by the story data model. It also does not perform a self-check, make a network request, navigate to another page, or render remediation steps.

## Source And Ownership

The implementation is defined in the OpenFrame OSS Library and made available to this repository through the OpenFrame Frontend Core package:

- [Security Story Affects source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-affects.tsx)
- Artifact: `@flamingo-stack/openframe-frontend-core`
- Consumed version: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`

The source file is marked `'use client'`, so the component is intended for a client-rendered React boundary.

## Architecture Overview

`StoryAffects` is an orchestration component. It owns the section layout and fallback policy, while presentation details are delegated to shared primitives.

```mermaid
flowchart TD
    StoryData["Security Story Fields"] --> StoryAffects["StoryAffects"]
    StoryAffects --> AffectedCard["SecurityStoryFactCard: Affected"]
    StoryAffects --> NotAffectedCard["SecurityStoryFactCard: Not Affected"]
    StoryAffects --> FindOut["P: How to Find Out"]
    AffectedCard --> CardPrimitive["Fact Card And Typography"]
    NotAffectedCard --> CardPrimitive
    FindOut --> TypographyPrimitive["Paragraph Typography"]
```

The component receives only the fields needed by this view. Although its parameter is typed as a `Pick<SecurityStory, ...>`, the caller may pass a complete story object without exposing unrelated story data to the component's contract.

## Component Contract

### `StoryAffects`

`StoryAffects` accepts an object with these properties:

| Property | Type | Required | Rendering Behavior |
|---|---|---:|---|
| `whoAffected` | `string \| null` | Yes | Shown in the affected card unless it is `null`. |
| `notAffected` | `string \| null` | Yes | Shown in the not-affected card when it is truthy. |
| `forYou` | `string` | Yes | Fallback content for the affected card when `whoAffected` is `null`. |
| `howToFind` | `string \| null` | Yes | Produces the discovery paragraph only when truthy. |

The declared input shape is intentionally narrower than the full `SecurityStory` interface. The full story model also includes impact, remediation steps, evidence, software, history, and correction metadata, but those fields are outside this module's responsibility.

### Rendered Structure

At runtime, the component produces a vertical flex container. Its first child is a responsive two-column grid containing two fact cards. Its second child is present only when `howToFind` contains a value.

```mermaid
flowchart LR
    Input["Selected Story Fields"] --> AffectedValue{{"whoAffected present?"}}
    AffectedValue -->|"yes"| Affected["Use whoAffected"]
    AffectedValue -->|"no"| ForYou["Use forYou"]
    Input --> NotAffectedValue{{"notAffected truthy?"}}
    NotAffectedValue -->|"yes"| NotAffected["Use notAffected"]
    NotAffectedValue -->|"no"| Unknown["Use The sources do not say."]
    Input --> FindValue{{"howToFind truthy?"}}
    FindValue -->|"yes"| FindOut["Render How to find out"]
    FindValue -->|"no"| Omit["Omit discovery paragraph"]
```

## Data Flow And Fallbacks

The fallback rules are part of the component's behavior and should be preserved when changing the implementation.

1. The caller supplies story facts.
2. The affected value is selected with nullish fallback: `whoAffected ?? forYou`.
3. The not-affected value is selected with a truthiness fallback: `notAffected || 'The sources do not say.'`.
4. The discovery paragraph is conditionally rendered only when `howToFind` is truthy.
5. Selected values are passed to the fact-card and typography primitives.

The distinction between nullish and truthy fallback is meaningful. An empty string in `whoAffected` is retained because only `null` triggers the `forYou` fallback. An empty string in `notAffected` does trigger the source-uncertainty message. The discovery paragraph is omitted for both `null` and other falsy values.

## Layout And Presentation

### Affects Grid

The exported `AFFECTS_GRID_CLASS` constant defines the two-card layout:

- One column by default.
- Two columns at the `content-md` breakpoint.
- Start-aligned items so each card can remain as tall as its own text.
- A shared spacing token between cards.

This layout makes the affected and not-affected statements easy to compare on wider content areas while preserving a readable vertical flow on narrow screens.

### Fact Cards

Each statement is rendered with `SecurityStoryFactCard`. That shared component provides:

- A fact-card visual variant.
- A secondary label line.
- Paragraph typography for the value.
- Loading support through the shared loading scope.
- Anywhere wrapping for long unbroken values such as commit hashes or URLs.

`StoryAffects` supplies the labels from `SECURITY_STORY_AFFECTS_LABELS`, keeping copy centralized with the rest of the security-story experience. The module does not hard-code the affected and not-affected labels.

### Discovery Guidance

When available, `howToFind` is rendered through the shared `P` typography component with `tone="secondary"`. The component prepends the fixed reader-facing prefix `How to find out:`. This guidance is intentionally always visible when supplied; it is not hidden behind an interaction.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Security Story Parent
    participant Affects as StoryAffects
    participant Labels as Security Story Copy
    participant FactCard as SecurityStoryFactCard
    participant Paragraph as P Typography

    Parent->>Affects: Pass selected story fields
    Affects->>Labels: Read affected and not affected labels
    Affects->>Affects: Resolve affected and not affected fallbacks
    Affects->>FactCard: Render affected fact card
    Affects->>FactCard: Render not affected fact card
    Affects->>Paragraph: Render discovery guidance when present
    FactCard-->>Parent: Render fact-card content
    Paragraph-->>Parent: Render secondary guidance
```

The two fact-card calls are independent. A missing not-affected statement does not prevent the affected statement from rendering, and missing discovery guidance does not prevent either card from rendering.

## Process Flow

```mermaid
flowchart TD
    Start["Receive StoryAffects Props"] --> ResolveAffected["Resolve Affected Text"]
    ResolveAffected --> RenderAffected["Render Affected Fact Card"]
    RenderAffected --> ResolveNotAffected["Resolve Not Affected Text"]
    ResolveNotAffected --> RenderNotAffected["Render Not Affected Fact Card"]
    RenderNotAffected --> CheckHowToFind{{"howToFind available?"}}
    CheckHowToFind -->|"yes"| RenderHowToFind["Render Secondary Discovery Guidance"]
    CheckHowToFind -->|"no"| Complete["Complete Section"]
    RenderHowToFind --> Complete
```

## Relationship To The Security Story Experience

The module is a focused section within the broader security-story presentation. Related security-story components can provide the surrounding header, body, impact, evidence, figures, remediation steps, and action controls. `StoryAffects` should remain focused on audience scope and reader discovery guidance rather than duplicating those concerns.

In particular:

- Story identity and summary belong to the surrounding security-story header or detail composition.
- Risk and consequence information belongs to the security-story impact presentation.
- Fix instructions belong to the security-story steps and fix presentation.
- Evidence belongs to the security-story evidence presentation.
- The fact-card visual behavior belongs to `SecurityStoryFactCard`.
- Story field definitions belong to the shared security-story types.
- Affects copy belongs to the shared security-story copy utilities.

These boundaries allow the module to be reused by story detail and specialized story pages while keeping the audience-scope wording consistent.

## Accessibility And Content Behavior

The module uses semantic, library-provided typography and card primitives rather than introducing custom HTML semantics. Content is rendered as text supplied by the story record, with long unbroken values configured to wrap inside fact cards. The fallback message makes missing source information explicit instead of leaving an empty card.

The component does not infer security impact from an absent value. A missing `notAffected` value is represented as uncertainty: `The sources do not say.`. This is a content decision and should not be replaced with a claim that the audience is unaffected.

## Loading And State Considerations

`StoryAffects` itself does not accept a loading prop and does not manage asynchronous state. Loading behavior is inherited from `SecurityStoryFactCard`, which can consult the shared loading scope. The optional discovery paragraph is conditional on the resolved story data and is not skeletonized by this component.

Consumers that need loading placeholders should provide the loading scope expected by the shared fact-card implementation or handle loading at the surrounding security-story composition level.

## Change Guidance

When modifying this module:

1. Preserve the four-field input contract unless the story data model changes.
2. Preserve the `whoAffected ?? forYou` fallback semantics.
3. Preserve the `notAffected || 'The sources do not say.'` uncertainty message unless product copy is intentionally revised.
4. Keep discovery guidance visible when `howToFind` is present.
5. Reuse `SecurityStoryFactCard` and shared typography rather than recreating their presentation rules.
6. Keep the responsive two-card layout and shared spacing token aligned with the security-story design system.
7. Update the source implementation in the OpenFrame OSS Library when changing the shared artifact behavior.

## Summary

Security Story Affects is a presentation boundary for audience scope. It receives four story fields, applies explicit content fallbacks, renders two responsive fact cards, and optionally shows a concise way for the reader to determine whether the story applies to them. Its behavior is deterministic, has no external side effects, and delegates visual consistency to shared OpenFrame Frontend Core primitives.
