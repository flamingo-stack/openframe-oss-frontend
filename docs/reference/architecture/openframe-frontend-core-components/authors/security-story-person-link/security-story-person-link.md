# Security Story Person Link

The Security Story Person Link module renders the name of a person associated with a security story. When the person has both a public author-page URL and a page slug, the name becomes an inline author link. When either value is unavailable, the module preserves the person’s name as plain text.

The module is provided by the OpenFrame Frontend Core library and is consumed by applications in this repository through the library artifact. Its implementation is intentionally small, but it centralizes an important presentation rule: a person is linked only when the server supplies enough information to identify and navigate to a public author page.

## Source And Ownership

- **Library:** OpenFrame Frontend Core
- **Component:** `StoryPersonLink`
- **Source file:** [`security-story-person-link.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-person-link.tsx)
- **Input type:** `SecurityStoryEditor` from the library’s security-story types
- **Downstream record-link component:** `StoryRecordLink`

The source file imports the `SecurityStoryEditor` type and delegates linked rendering to `StoryRecordLink`. No network request, local state, side effect, or mutation is performed by `StoryPersonLink` itself.

## Purpose And Responsibilities

`StoryPersonLink` has one presentation responsibility:

1. Receive a `SecurityStoryEditor` object through the `person` prop.
2. Check whether `person.href` and `person.slug` are both truthy.
3. Render `StoryRecordLink` with the person’s name and author-record metadata when both values are present.
4. Render only `person.name` when the link metadata is incomplete.

This makes the component safe for records that identify a person but do not expose a public author page. It also avoids producing a partially configured link with a missing URL or slug.

## Architecture Overview

The module sits at the boundary between security-story domain data and inline presentation. The story model supplies a person record, the module applies the linkability rule, and `StoryRecordLink` supplies the shared record-link behavior.

```mermaid
flowchart LR
    StoryData["Security Story Data"] --> Person["SecurityStoryEditor"]
    Person --> StoryPerson["StoryPersonLink"]
    StoryPerson --> Decision{{"Public URL and slug?"}}
    Decision -->|"Yes"| RecordLink["StoryRecordLink"]
    Decision -->|"No"| PlainName["Plain Person Name"]
    RecordLink --> LinkedName["Inline Author Link"]
```

## Component Contract

### Props

`StoryPersonLink` accepts one prop:

| Prop | Type | Required | Description |
| --- | --- | --- | --- |
| `person` | `SecurityStoryEditor` | Yes | Person data used to determine the displayed name and whether an author link can be rendered. |

### Security Story Editor Fields

The `SecurityStoryEditor` type includes the fields relevant to this module:

| Field | Type | Use In This Module |
| --- | --- | --- |
| `name` | `string` | Always rendered as the visible person name. |
| `href` | `string \| null` | Must be truthy for linked rendering. It is the server-provided author-page address. |
| `slug` | `string \| null \| undefined` | Must be truthy for linked rendering. It identifies the author page for the host’s record-link resolution. |
| `avatarUrl` | `string \| null` | Accepted by the domain type but not used by this component. |
| `editor` | `boolean \| undefined` | Describes the person’s story role but is not used to choose the rendering branch. |
| `jobTitle` | `string \| null \| undefined` | Describes credentials or role but is not rendered by this component. |

The component requires both `href` and `slug`, even though `href` alone could potentially be used to create a browser link. This keeps the component aligned with the shared `StoryRecordLink` contract, which receives the author record type, slug, and URL together.

## Rendering Behavior

The rendering rule is equivalent to the following decision table:

| `person.href` | `person.slug` | Result |
| --- | --- | --- |
| Truthy | Truthy | Render `StoryRecordLink` with `type="author"`, the person’s slug, URL, and name. |
| Truthy | Falsy | Render the person’s name as plain text. |
| Falsy | Truthy | Render the person’s name as plain text. |
| Falsy | Falsy | Render the person’s name as plain text. |

The fallback branch does not omit the person. It only omits navigation, which preserves the byline or attribution text when the public-page metadata is unavailable.

## Component Interaction

`StoryPersonLink` delegates link construction rather than creating an anchor directly. The delegated component receives the person’s name as its visible content and receives record metadata used by the shared content-card link resolver.

```mermaid
sequenceDiagram
    participant Parent as Security Story Parent
    participant PersonLink as StoryPersonLink
    participant RecordLink as StoryRecordLink
    participant Resolver as Content Card Link Resolver
    Parent->>PersonLink: Pass person
    PersonLink->>PersonLink: Check href and slug
    alt Link metadata is complete
        PersonLink->>RecordLink: Pass name, author type, slug, and URL
        RecordLink->>Resolver: Resolve shared link props
        Resolver-->>RecordLink: Return link configuration
        RecordLink-->>Parent: Render linked name
    else Link metadata is incomplete
        PersonLink-->>Parent: Render plain name
    end
```

## Data Flow

The module does not transform or enrich the person record. It reads three values and forwards two of them when linking:

```mermaid
flowchart TD
    Input["SecurityStoryEditor"] --> Name["Read name"]
    Input --> Href["Read href"]
    Input --> Slug["Read slug"]
    Href --> Linkability{{"href and slug are truthy?"}}
    Slug --> Linkability
    Name --> Linkability
    Linkability -->|"Yes"| Props["Build author record-link props"]
    Props --> OutputLink["Render linked name"]
    Linkability -->|"No"| OutputText["Render name as text"]
```

## Process Flow

The process is synchronous and deterministic. Given the same `person` object, the component always selects the same output branch.

```mermaid
flowchart TD
    Start["Receive person prop"] --> ReadName["Read person name"]
    ReadName --> ReadMetadata["Read person href and slug"]
    ReadMetadata --> HasMetadata{{"Both values present?"}}
    HasMetadata -->|"Yes"| CreateRecord["Create author record-link input"]
    CreateRecord --> RenderLink["Render StoryRecordLink"]
    HasMetadata -->|"No"| RenderText["Render person name"]
    RenderLink --> Finish["Return rendered content"]
    RenderText --> Finish
```

## Link Construction

When linkability requirements are met, the component passes the following values to `StoryRecordLink`:

```typescript
<StoryRecordLink
  name={person.name}
  type="author"
  slug={person.slug}
  url={person.href}
/>
```

`type="author"` identifies the destination as an author record. The `slug` supports record-aware navigation, while `url` carries the server-provided page address. The shared link component is responsible for applying its inline-link styling and resolving the final link behavior.

## Fallback Semantics

The fallback is deliberately minimal:

```tsx
<>{person.name}</>
```

This behavior is useful for:

- People whose author page is not public.
- Legacy or partially populated story records.
- Hosts that provide a name but do not provide a local slug.
- Data states where navigation should not be inferred from an incomplete record.

The fallback does not display a placeholder, avatar, job title, or error state. Those concerns belong to the surrounding security-story presentation components.

## Integration In Security Story Views

The module is part of the security-story component family in OpenFrame Frontend Core. A parent story view can use it wherever an editor, reviewer, or other person attribution is displayed. The parent remains responsible for surrounding copy such as “Edited by” or “Fact checked by”; `StoryPersonLink` is responsible only for the person-name presentation and optional navigation.

```mermaid
flowchart LR
    StoryPage["Security Story Page"] --> Byline["Story Byline or Attribution"]
    Byline --> PersonLink["StoryPersonLink"]
    PersonLink --> AuthorPage["Public Author Page"]
    PersonLink --> NameOnly["Name Without Navigation"]
```

The `editor` and `jobTitle` fields on `SecurityStoryEditor` can be interpreted by the parent presentation layer. They do not alter the link decision in this module.

## Usage Guidance

Use `StoryPersonLink` when the caller already has a `SecurityStoryEditor` value and wants consistent optional author navigation.

```tsx
<StoryPersonLink person={person} />
```

Callers should provide the server’s `href` and the corresponding `slug` without attempting to reconstruct either value locally. If either value is unavailable, the component intentionally renders a non-linked name.

## Operational Characteristics

- **Rendering model:** Pure functional rendering.
- **State:** None.
- **Effects:** None.
- **Data fetching:** None.
- **Mutation:** None.
- **Navigation ownership:** Delegated to `StoryRecordLink` and the host’s shared link behavior.
- **Failure behavior:** Incomplete link metadata falls back to visible plain text.
- **Accessibility behavior:** Linked rendering uses the shared link component; plain rendering remains readable text. Additional accessibility context, such as attribution labels, must be supplied by the parent.

## Testing Considerations

Tests for this module should focus on the branch condition and the values passed to the delegated component:

1. A person with both a truthy `href` and truthy `slug` renders a linked author name.
2. A person with a missing `href` renders plain text.
3. A person with a missing or undefined `slug` renders plain text.
4. A person with an empty `href` or empty `slug` renders plain text because the condition uses truthiness.
5. The visible name is preserved in both linked and fallback branches.
6. The linked branch uses the `author` record type and forwards the supplied URL and slug.
7. Unused fields such as `avatarUrl`, `editor`, and `jobTitle` do not change the branch selected by the component.

A focused test does not need network access because `StoryPersonLink` performs no I/O. If the shared link resolver is tested separately, the module test can mock or inspect `StoryRecordLink` at the component boundary.

## Maintenance Notes

The key invariant is that navigation requires both identifiers:

> A person name may be displayed without a public page, but a public author link must not be rendered from incomplete metadata.

Changes to the `SecurityStoryEditor` type should be reviewed against this invariant. Changes to shared record-link resolution should be tested at the `StoryRecordLink` layer and then verified here for compatibility with the `type`, `slug`, and `url` values passed by this module.

## Summary

Security Story Person Link is a small adapter between security-story person data and shared author-record navigation. It always displays the person’s name, adds author navigation only when both the server-provided URL and slug are present, and delegates link behavior to the shared `StoryRecordLink` component. This keeps attribution resilient while preventing incomplete person records from producing invalid links.
