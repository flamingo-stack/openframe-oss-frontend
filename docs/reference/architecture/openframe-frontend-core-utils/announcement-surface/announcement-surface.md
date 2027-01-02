# Announcement Surface

The Announcement Surface module provides the surface-targeting predicate used to decide whether an announcement is eligible for a particular presentation surface. It is a small, pure utility from the OpenFrame frontend core library and is consumed by applications that render announcements in locations such as an announcement bar or a hero news pill.

The module does not fetch announcements, persist dismissal state, match URL paths, or render UI. It only interprets the `surfaces` field on an announcement and returns a boolean result.

## Purpose

An announcement can target one or more named surfaces. The targeting contract is intentionally permissive:

- A non-empty `surfaces` array restricts the announcement to the surfaces listed in that array.
- A missing, `null`, or empty `surfaces` value means the announcement applies to every surface.
- The caller supplies the surface being evaluated.
- The predicate does not modify the announcement or the surface value.

This gives every renderer the same selection rule while allowing announcements created without a surface restriction to remain globally visible.

## Module Location and Ownership

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` library consumed by OpenFrame OSS Frontend. The source file is [`announcement-surface.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/announcement-surface.ts).

The module exports one public function:

| Symbol | Responsibility |
| --- | --- |
| `isAnnouncementOnSurface` | Determines whether an announcement is shown on a requested surface. |

## Architecture Overview

Announcement Surface sits between announcement data and a presentation-specific renderer. It depends on the announcement type contract for the `surfaces` field and does not depend on storage, networking, routing, or UI components.

```mermaid
flowchart LR
    AnnouncementData["Announcement Data"] --> SurfacePredicate["isAnnouncementOnSurface"]
    RequestedSurface["Requested Surface"] --> SurfacePredicate
    SurfacePredicate -->|"eligible"| SurfaceRenderer["Surface Renderer"]
    SurfacePredicate -->|"not eligible"| SkipRenderer["Skip Rendering"]
    AnnouncementType["Announcement Type Contract"] --> SurfacePredicate
```

## Core API

### `isAnnouncementOnSurface`

```typescript
function isAnnouncementOnSurface(
  announcement: Pick<Announcement, 'surfaces'>,
  surface: AnnouncementSurface,
): boolean
```

The function accepts only the portion of the announcement needed for this decision. Using `Pick<Announcement, 'surfaces'>` keeps the API independent of unrelated announcement fields such as title, CTA configuration, assets, and activation metadata.

#### Inputs

| Input | Type | Description |
| --- | --- | --- |
| `announcement` | `Pick<Announcement, 'surfaces'>` | An object containing the optional surface targeting configuration. |
| `surface` | `AnnouncementSurface` | The surface currently asking whether it should show the announcement. |

#### Output

The function returns `true` when the announcement is eligible for the requested surface and `false` otherwise.

## Selection Semantics

The implementation reads `announcement.surfaces` and applies two branches:

1. If the value is absent, `null`, or an empty array, the function returns `true`.
2. Otherwise, it returns the result of checking whether the requested surface is present in the array.

```mermaid
flowchart TD
    Start["Receive Announcement and Surface"] --> ReadSurfaces["Read announcement.surfaces"]
    ReadSurfaces --> HasTargets{{"Has at Least One Target?"}}
    HasTargets -->|"No"| AllSurfaces["Return true for Every Surface"]
    HasTargets -->|"Yes"| ContainsSurface["Check Whether Targets Include Requested Surface"]
    ContainsSurface --> Match{{"Surface Is Included?"}}
    Match -->|"Yes"| Eligible["Return true"]
    Match -->|"No"| Ineligible["Return false"]
```

### Truth Table

| `surfaces` value | Requested surface listed? | Result |
| --- | ---: | ---: |
| Missing or `undefined` | Not applicable | `true` |
| `null` | Not applicable | `true` |
| `[]` | Not applicable | `true` |
| Non-empty list | Yes | `true` |
| Non-empty list | No | `false` |

The fallback behavior is important for backward compatibility and for announcements intended to appear everywhere. A surface-specific announcement must provide a non-empty list containing that surface.

## Component Interaction

A typical renderer evaluates each announcement before deciding whether to mount its visual component. The predicate is shared by any renderer that uses the same announcement model, so the bar and a secondary news presentation do not need to duplicate surface-selection logic.

```mermaid
sequenceDiagram
    participant Renderer as Surface Renderer
    participant Predicate as Announcement Surface
    participant Data as Announcement
    Renderer->>Predicate: isAnnouncementOnSurface(Data, currentSurface)
    Predicate->>Predicate: Read surfaces
    alt No surface restriction
        Predicate-->>Renderer: true
        Renderer->>Renderer: Render announcement
    else Surface restriction exists
        Predicate->>Predicate: Check requested surface membership
        alt Requested surface is listed
            Predicate-->>Renderer: true
            Renderer->>Renderer: Render announcement
        else Requested surface is not listed
            Predicate-->>Renderer: false
            Renderer->>Renderer: Omit announcement
        end
    end
```

## Data Flow and Boundaries

The module participates in a broader announcement flow but owns only one stage of it:

```mermaid
flowchart TD
    Source["Announcement Source"] --> Model["Announcement Model"]
    Model --> ActiveCheck["Application Active-State Handling"]
    ActiveCheck --> PathCheck["Application Path Handling"]
    PathCheck --> SurfaceCheck["Announcement Surface Predicate"]
    SurfaceCheck --> Presentation["Selected Presentation Surface"]
    Presentation --> Dismissal["Application Dismissal Handling"]
```

The surrounding stages are deliberately outside this module:

- **Active-state handling:** The predicate does not inspect `is_active`.
- **Path handling:** The predicate does not inspect `excluded_paths` or perform regular-expression matching.
- **Dismissal handling:** The predicate does not read or write cookies or other storage.
- **Presentation:** The predicate does not select icons, colors, CTA behavior, or layout.
- **Data loading:** The predicate does not query an API or transform a response.

Consequently, callers should apply any required active, path, permission, or dismissal rules separately and use this function specifically for surface eligibility.

## Usage Pattern

A renderer can use the predicate as a filter over announcements. The example intentionally leaves the concrete surface value abstract because `AnnouncementSurface` is the canonical type for valid surface identifiers.

```typescript
const visibleAnnouncements = announcements.filter((announcement) =>
  isAnnouncementOnSurface(announcement, currentSurface),
);
```

For a single announcement, the result can guard rendering directly:

```typescript
if (isAnnouncementOnSurface(announcement, currentSurface)) {
  renderAnnouncement(announcement);
}
```

The announcement object may contain many additional properties, but only `surfaces` affects this decision.

## Invariants and Design Considerations

### Pure and Deterministic Evaluation

For the same announcement surface list and requested surface, the function always returns the same result. It has no side effects and does not depend on browser state, time, network responses, or storage.

### Default Visibility

No surface restriction means universal visibility. This is represented by all falsy or empty collection cases supported by the type: an absent value, `null`, or an empty array.

### Exact Membership

When a non-empty list is present, eligibility is based on array membership. The function does not normalize, partially match, or pattern-match surface identifiers. Callers and producers should therefore use the canonical `AnnouncementSurface` values.

### Minimal Coupling

The function accepts a narrow structural input rather than requiring a fully populated `Announcement`. This makes it suitable for hydrated records, fixtures, and render-time projections that contain only surface targeting data.

## Testing Guidance

Tests for this module should focus on the contract boundary and include at least these cases:

1. An announcement with no `surfaces` property returns `true`.
2. An announcement with `surfaces: null` returns `true`.
3. An announcement with an empty list returns `true`.
4. An announcement whose non-empty list contains the requested surface returns `true`.
5. An announcement whose non-empty list omits the requested surface returns `false`.
6. The input object remains unchanged after evaluation.

A compact behavioral test shape is:

```typescript
describe('isAnnouncementOnSurface', () => {
  it('shows an unrestricted announcement everywhere', () => {
    expect(isAnnouncementOnSurface({}, currentSurface)).toBe(true);
  });

  it('shows a targeted announcement only on a listed surface', () => {
    expect(
      isAnnouncementOnSurface({ surfaces: [currentSurface] }, currentSurface),
    ).toBe(true);
    expect(
      isAnnouncementOnSurface({ surfaces: [otherSurface] }, currentSurface),
    ).toBe(false);
  });
});
```

The concrete `currentSurface` and `otherSurface` values in a test should come from the `AnnouncementSurface` type rather than from ad hoc strings.

## Operational Summary

Announcement Surface is the shared, pure policy function for announcement-to-surface matching. It provides an allow-list when surfaces are configured and an explicit global default when they are not. Application code remains responsible for all other announcement lifecycle and presentation concerns.
