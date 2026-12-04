# Utils Announcement Surface

The Utils Announcement Surface module provides the surface-targeting predicate used to decide whether an announcement should be rendered in a particular part of the application. It implements the shared rule that an announcement with no configured surfaces is global, while an announcement with configured surfaces is visible only on a listed surface.

The module contains one exported function, `isAnnouncementOnSurface`, from the OpenFrame Frontend Core library. The function is consumed by applications such as the web frontend through the `@flamingo-stack/openframe-frontend-core` package.

## Purpose and Scope

The Utils Announcement Surface module answers one focused question:

> Should this announcement be shown on the requested surface?

It does not fetch announcements, persist dismissals, validate announcement forms, render announcement UI, or determine which surface is being displayed. Those responsibilities belong to surrounding application and library layers. This module only applies the surface-selection rule to an announcement-like object.

The implementation is intentionally small and side-effect free. Given the same announcement surface list and requested surface, it always returns the same Boolean result.

## Architecture Overview

The module sits between announcement data and a surface-specific presentation component. The data model supplies the optional `surfaces` collection, and a caller supplies the surface currently being rendered. The predicate returns whether the announcement is eligible for that surface.

```mermaid
flowchart LR
    AnnouncementData["Announcement data"] --> SurfacePredicate["isAnnouncementOnSurface"]
    RequestedSurface["Requested announcement surface"] --> SurfacePredicate
    SurfacePredicate --> Eligibility["Render eligibility"]
    Eligibility --> SurfaceRenderer["Surface-specific renderer"]
```

### Component Responsibility

| Component | Responsibility |
| --- | --- |
| `Announcement` surface data | Provides the optional list of surfaces associated with an announcement. |
| `AnnouncementSurface` value | Identifies the surface currently asking for eligibility. |
| `isAnnouncementOnSurface` | Applies the global-or-explicit surface matching rule. |
| Calling renderer | Uses the Boolean result to include or omit the announcement. |

## Core Component

### `isAnnouncementOnSurface`

**Signature:**

```typescript
function isAnnouncementOnSurface(
  announcement: Pick<Announcement, 'surfaces'>,
  surface: AnnouncementSurface,
): boolean
```

The first argument is deliberately narrowed to `Pick<Announcement, 'surfaces'>`. Callers do not need to provide the complete announcement record; the predicate depends only on its `surfaces` property. The second argument identifies the surface being evaluated.

### Matching Rules

The function reads `announcement.surfaces` and applies two cases:

1. **No surfaces configured:** If `surfaces` is absent, empty, or otherwise falsy, the function returns `true`. The announcement is treated as global and is eligible for every surface.
2. **Surfaces configured:** If the collection contains values, the function returns the result of `surfaces.includes(surface)`. The announcement is eligible only when the requested surface is explicitly listed.

The behavior can be summarized as follows:

| Announcement surfaces | Requested surface | Result |
| --- | --- | --- |
| Missing or empty | Any valid surface | `true` |
| Contains requested surface | That surface | `true` |
| Contains other surfaces | A surface not in the list | `false` |
| Contains multiple surfaces | Any listed surface | `true` |

## Decision Flow

```mermaid
flowchart TD
    Start["Receive announcement and requested surface"] --> ReadSurfaces["Read announcement surfaces"]
    ReadSurfaces --> HasSurfaces{{"Are surfaces configured?"}}
    HasSurfaces -->|"No"| GlobalMatch["Treat announcement as global"]
    GlobalMatch --> Show["Return true"]
    HasSurfaces -->|"Yes"| ContainsSurface["Check whether surfaces include requested surface"]
    ContainsSurface --> Listed{{"Is requested surface listed?"}}
    Listed -->|"Yes"| Show
    Listed -->|"No"| Hide["Return false"]
```

## Data Flow

The data flow is synchronous and local to the caller. No network request, cache lookup, storage access, event emission, or mutation occurs inside the module.

```mermaid
sequenceDiagram
    participant Renderer as Surface renderer
    participant Predicate as Surface predicate
    Renderer->>Predicate: Pass announcement surfaces and requested surface
    Predicate->>Predicate: Evaluate global or explicit match
    Predicate-->>Renderer: Return eligibility Boolean
    Renderer->>Renderer: Render or omit announcement
```

### Input Contract

The function expects:

- An object with a `surfaces` property compatible with the `Announcement` type.
- A valid `AnnouncementSurface` value representing the current display surface.

The function does not normalize surface names, infer aliases, or handle malformed surface identifiers. Surface vocabulary and type safety are supplied by the shared announcement types.

### Output Contract

The result is a Boolean:

- `true` means the announcement is eligible to appear on the requested surface.
- `false` means the caller should not display it on that surface.

A `true` result does not imply that the announcement should definitely be displayed. A caller may still apply additional conditions such as publication state, audience, permissions, expiration, feature flags, or dismissal state.

## Integration with Announcement Presentation

The function is designed to be called by more than one presentation surface. The source implementation specifically describes a bar asking for its own surface and other announcement presentations, such as a hero news pill, asking the same predicate. This keeps surface targeting consistent across different renderers.

```mermaid
flowchart TD
    Announcement["Announcement"] --> SurfaceBar["Announcement bar"]
    Announcement --> HeroPill["Hero news pill"]
    Announcement --> OtherSurface["Other announcement surface"]
    SurfaceBar --> SharedPredicate["isAnnouncementOnSurface"]
    HeroPill --> SharedPredicate
    OtherSurface --> SharedPredicate
    SharedPredicate --> SurfaceDecision["Surface eligibility decision"]
```

Using the shared predicate prevents each renderer from implementing slightly different interpretations of an omitted or empty surface list.

## Relationship to Related Announcement Concerns

The module is part of the announcement support area in OpenFrame Frontend Core. Its responsibility is narrower than adjacent concerns:

- **Announcement types** define the announcement surface vocabulary and related data contracts.
- **Announcement storage** handles dismissal persistence and dismissal checks.
- **Announcement presentation** consumes the Boolean result to decide whether a surface should render an eligible announcement.

These concerns should remain separate. Surface eligibility should not be coupled to dismissal storage or UI state because the same predicate can then be reused consistently by multiple renderers.

## Processing Characteristics

### Complexity

For an announcement with no configured surfaces, the check is constant time. For a configured list, `includes` performs a linear membership scan:

- Time complexity: `O(n)`, where `n` is the number of configured surfaces.
- Space complexity: `O(1)` additional space.

Announcement surface lists are expected to be small, so a linear scan is appropriate and keeps the implementation straightforward.

### Side Effects and Mutability

The function:

- Does not mutate the announcement.
- Does not mutate the surface list.
- Does not access browser APIs.
- Does not access network or storage services.
- Does not throw for ordinary missing or empty surface configuration.

This makes it safe to use during render-time eligibility checks, provided the caller supplies values conforming to the shared types.

## Usage Pattern

A surface renderer can use the predicate before rendering an announcement. The complete announcement object is not required by the predicate; only its surface configuration is relevant.

```typescript
const shouldRender = isAnnouncementOnSurface(
  announcement,
  currentSurface,
)

if (shouldRender) {
  renderAnnouncement(announcement)
}
```

The surrounding renderer should perform any additional checks required by its own lifecycle. For example, surface matching does not replace publication or dismissal checks.

## Edge Cases

### Omitted Surface List

An omitted `surfaces` value is interpreted as no restriction. This supports announcements created before surface targeting was introduced and announcements intended to appear globally.

### Empty Surface List

An empty list is also interpreted as no restriction because it has no entries and is falsy under the implementation's configured-surface check. It therefore behaves like an omitted list.

### Multiple Surfaces

An announcement may list multiple surfaces. The requested surface matches when it appears anywhere in the list.

### Unlisted Surface

When a non-empty list does not contain the requested surface, the function returns `false`. The caller should omit the announcement from that surface.

### Duplicate Surface Entries

Duplicate entries do not change the result. Membership is Boolean, so one matching entry is sufficient.

## Testing Guidance

Tests for this module should focus on the observable matching contract rather than implementation details. At minimum, cover:

1. A missing surface list returns `true`.
2. An empty surface list returns `true`.
3. A single listed surface returns `true` for that surface.
4. A single listed surface returns `false` for another surface.
5. Multiple listed surfaces return `true` for each listed value.
6. Multiple listed surfaces return `false` for an unlisted value.

Because the function is pure, these tests can be table-driven and require no provider, browser environment, network mock, or storage fixture.

## Maintenance Notes

When changing this module, preserve the distinction between:

- **Eligibility:** whether the announcement targets the current surface.
- **Visibility:** whether the announcement is published, permitted, undismissed, and otherwise renderable.

If surface semantics change, update the shared announcement type definitions and all callers that provide or consume `AnnouncementSurface` values. Keep the global fallback explicit in tests so that omitted and empty surface configurations remain intentional behavior rather than accidental behavior.

## Source and Dependency Information

The implementation is supplied by the OpenFrame Frontend Core library consumed by this application. The source file is available in the library repository at [`announcement-surface.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/announcement-surface.ts).

In this repository, the library is consumed as `@flamingo-stack/openframe-frontend-core` at the generated package reference `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.
