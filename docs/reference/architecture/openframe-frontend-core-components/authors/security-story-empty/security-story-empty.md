# Security Story Empty

The Security Story Empty module defines the canonical placeholder value used while a security story is being read. It supplies a complete, schema-shaped `SecurityStory` object whose fields are intentionally empty or neutral, allowing each security-story view component to render its loading state without repeatedly checking for an absent object.

The implementation is a single exported constant, `EMPTY_SECURITY_STORY`, from the OpenFrame frontend core library. This repository consumes that library through the `@flamingo-stack/openframe-frontend-core` package.

## Purpose And Scope

The Security Story Empty module is a loading-state fixture rather than a data-fetching or presentation component. Its responsibilities are to:

- Provide every field expected by the `SecurityStory` type.
- Preserve stable primitive, nullable, array, and nested-object shapes during loading.
- Supply neutral defaults that do not represent a real security story.
- Let downstream security-story components render skeletons or empty placeholders from one consistent object.

The module does not fetch data, transform API responses, subscribe to events, perform navigation, or initiate security actions.

## Source And Ownership

The implementation is maintained in the OpenFrame OSS Library and consumed by applications in this repository:

- [Security Story Empty source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/shared/security-story/security-story-empty.ts)
- Exported symbol: `EMPTY_SECURITY_STORY`
- Declared type: `SecurityStory`
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`

The source comment describes the object as the story drawn while it is being read. That contract is important: the value is intentionally not a valid published story and should not be treated as persisted or user-provided data.

## Architecture Overview

`EMPTY_SECURITY_STORY` sits at the boundary between story loading state and security-story presentation. A loader or parent view can initialize its local story state with the placeholder, while individual child components read their expected fields and render skeleton content until the real story replaces it.

```mermaid
flowchart LR
    Loader["Story Loader"] --> State["Security Story State"]
    Empty["EMPTY_SECURITY_STORY"] --> State
    State --> Detail["Security Story Detail View"]
    State --> Cards["Security Story Cards"]
    State --> Facts["Security Story Facts"]
    State --> Actions["Security Story Actions"]
    Real["Loaded Security Story"] --> State
```

The placeholder and the loaded value share the same top-level shape. This makes replacement an ordinary state update instead of a change from `undefined` to a partially initialized object.

## Exported Component

### `EMPTY_SECURITY_STORY`

`EMPTY_SECURITY_STORY` is a typed constant with the complete `SecurityStory` structure. It contains identity and display fields, story content, evidence, impact information, operational metadata, and correction state.

The constant is intended to be used as a read-only baseline. Consumers should replace it with loaded story data rather than mutating it in place. If a consumer needs to derive temporary state, it should create a copy or use a state-management pattern that preserves the module's neutral baseline.

## Default Value Contract

The object uses the following default categories:

| Category | Representative fields | Default behavior |
| --- | --- | --- |
| Identity and routing | `id`, `slug`, `url` | Empty strings indicate that no story identity has been loaded. |
| Text content | `title`, `subtitle`, `fixLine` | Required text is empty; optional text is `null`. |
| Classification | `urgency`, `kind` | Uses the neutral initial values `watch` and `weakness`. |
| Dates and status | `firstReportedAt`, `publishedAt`, `checkedAt`, `correctedAt` | Dates are `null`; boolean lifecycle flags are `false`. |
| Collections | `highlights`, `softwareNames`, `cveIds`, `voices`, `sources`, `steps`, `software`, `evidence`, `itDetails`, `changes` | Empty arrays preserve iterable collection fields. |
| Presentation media | `softwareLogo`, `coverUrl` | `null` indicates that no media has loaded. |
| Impact | `impact` | Nested impact fields are `null`, with an empty `revenueBands` array. |
| Engagement statistics | `postCount`, `linkCount`, `stats` | Counts are zero and `stats` contains zero voices and outlets. |
| Optional story sections | `whoAffected`, `notAffected`, `whatHappened`, `howToFind`, `providerMessage`, `script`, `fixDisruption`, `officialEvidence`, `correctionNote` | `null` indicates that the section has no loaded value. |
| Lifecycle flags | `noLongerUpdated`, `withdrawn` | Both are `false`, avoiding a misleading withdrawn or stale status while loading. |

The `urgency` and `kind` values are shape-valid classification defaults, not assertions about the eventual story. A consumer must not use the placeholder to make security, notification, or remediation decisions.

## Data Shape

The following diagram groups the fields by the responsibilities they support. It describes the exported value, not an additional runtime object or API response.

```mermaid
classDiagram
    class EmptySecurityStory {
        +string id
        +string slug
        +string url
        +string title
        +string urgency
        +string kind
        +array highlights
        +array sources
        +array steps
        +object impact
        +object stats
        +boolean withdrawn
        +boolean noLongerUpdated
    }
    class Impact {
        +nullable money
        +nullable time
        +nullable data
        +nullable law
        +nullable revenueBands
        +nullable note
    }
    class Stats {
        +number voices
        +number outlets
    }
    EmptySecurityStory *-- Impact
    EmptySecurityStory *-- Stats
```

The complete object also includes software, evidence, author or voice, fix, correction, and timeline fields. The source file is the authoritative definition of the exact `SecurityStory` contract.

## Loading Flow

A typical loading sequence is a state replacement flow:

```mermaid
sequenceDiagram
    participant View as Security Story View
    participant State as Story State
    participant Source as Story Data Source
    View->>State: Initialize with EMPTY_SECURITY_STORY
    State-->>View: Return stable story shape
    View->>Source: Request story data
    Source-->>State: Return loaded SecurityStory
    State-->>View: Replace placeholder with loaded story
    View-->>View: Render story content
```

While the request is pending, child components can inspect arrays, nested impact data, and scalar fields without handling a missing root object. Once the request succeeds, the loaded story takes the same position in state and the presentation layer can transition from skeletons to content.

## Component Interaction

The module has no direct imports from view components. Its relationship with the surrounding security-story area is structural: components consume the same `SecurityStory` shape and decide how to present empty values.

```mermaid
flowchart TD
    Placeholder["EMPTY_SECURITY_STORY"] --> Header["Story Header"]
    Placeholder --> Body["Story Body"]
    Placeholder --> Evidence["Evidence And Sources"]
    Placeholder --> Impact["Impact And Facts"]
    Placeholder --> Fix["Fix And Steps"]
    Header --> Skeletons["Field-Level Loading Presentation"]
    Body --> Skeletons
    Evidence --> Skeletons
    Impact --> Skeletons
    Fix --> Skeletons
```

The placeholder does not prescribe how skeletons look. It only guarantees that consumers receive the fields they need to choose an appropriate loading representation.

## State And Rendering Semantics

The defaults support the following rendering behavior:

1. Empty strings allow required text slots to remain mounted while text is loading.
2. `null` optional values let components distinguish “not available yet” from an empty string or empty collection.
3. Empty arrays let list and map operations run without guards.
4. Zero counts prevent loading cards from displaying fabricated activity.
5. Nested `impact` and `stats` objects preserve access to their child properties.
6. False lifecycle flags avoid presenting the story as withdrawn, corrected, or no longer updated before data arrives.

A component should still use an explicit loading signal when the visual distinction between an empty story and a loaded story with no content matters. The placeholder alone does not identify whether the request is pending, failed, or returned an intentionally empty result.

## Usage Guidance

Use `EMPTY_SECURITY_STORY` when initializing or resetting a security-story state that must satisfy the `SecurityStory` type immediately.

```typescript
import { EMPTY_SECURITY_STORY } from '@flamingo-stack/openframe-frontend-core';

const story = EMPTY_SECURITY_STORY;
```

When using the value in mutable application state, avoid modifying the exported object directly. Prefer a copied value when local code may update fields:

```typescript
import { EMPTY_SECURITY_STORY } from '@flamingo-stack/openframe-frontend-core';

const initialStory = { ...EMPTY_SECURITY_STORY };
```

A shallow copy is sufficient only when consumers replace top-level properties. Code that mutates nested objects or arrays should clone those structures as well, or use immutable state updates.

## Error And Empty-Result Considerations

`EMPTY_SECURITY_STORY` represents an in-progress read, not every non-content condition. Applications should keep loading, error, not-found, and successfully loaded states distinguishable outside the object itself. In particular:

- Do not interpret an empty `id` as proof that the requested story does not exist.
- Do not send the placeholder to an API, cache, analytics pipeline, or notification system as if it were a real story.
- Do not use its default `urgency` or `kind` for filtering, alerting, or authorization.
- Do not infer that zero statistics mean the real story has no sources, voices, or links.
- Replace or reset the value only at the state boundary where loading behavior is intentionally managed.

## Dependencies And Integration Boundaries

The implementation has one source-level dependency: the `SecurityStory` type imported from the shared security-story type definitions in the OpenFrame OSS Library. It has no runtime dependency, network dependency, browser API usage, or NATS interaction.

At the package level, this repository consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The placeholder therefore follows the library's type contract and should be updated whenever the `SecurityStory` shape gains required fields.

## Maintenance Notes

When the `SecurityStory` type changes:

1. Add every new required field to `EMPTY_SECURITY_STORY`.
2. Choose a neutral default that preserves the field's expected runtime shape.
3. Keep optional absence represented consistently with the type, usually `null` for singular optional values and `[]` for collections.
4. Check consumers that use the field to render loading skeletons or conditional sections.
5. Confirm that the placeholder cannot be mistaken for real security-story data.

The source file's short implementation is intentional. Domain behavior belongs to the story loader, type definitions, and presentation components; this module should remain a predictable, complete loading fixture.

## Summary

Security Story Empty provides a complete, neutral `SecurityStory` value for the period before a real security story is available. By preserving the full object shape, it simplifies loading-state rendering across headers, body content, evidence, impact, and remediation views while keeping data acquisition and application behavior outside the module's scope.
