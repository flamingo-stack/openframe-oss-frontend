# Utils Release Badge

The Utils Release Badge module provides the shared release-type-to-badge-color policy for product-release metadata. It is implemented in the OpenFrame Frontend Core library and consumed by frontend applications that render product release cards.

The module has one exported mapping function, `releaseTypeToBadgeColor`. The function converts the product release `release_type` value into the `StatusBadge` color vocabulary used by the large product release card variant. It also handles legacy or unknown values safely by returning `undefined` instead of throwing.

## Purpose and Scope

The Utils Release Badge module centralizes the visual meaning of release types:

- Major releases are shown as an error or breaking-change color.
- Minor releases are shown as a cyan feature color.
- Patch releases are shown as a success or safe-update color.
- Beta and alpha releases are shown as warning or preview colors.
- Unknown, missing, or null release types do not receive a colored badge.

This policy belongs in a utility rather than in individual card or page implementations so that all product-release surfaces use the same visual hierarchy.

## Architecture Overview

The module is a small, pure policy layer between release data and the product-release presentation layer. It does not fetch data, manage state, render markup, or perform navigation.

```mermaid
flowchart LR
    ReleaseData["Product release data"] --> Mapping["releaseTypeToBadgeColor"]
    Mapping --> BadgeColor["ReleaseTypeBadgeColor"]
    BadgeColor --> ProductCard["Product release card metadata"]
    Mapping --> Fallback["undefined fallback"]
    Fallback --> Placeholder["Uncolored placeholder"]
```

### Runtime Location

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library. In this repository, the utility is part of the frontend-core code assembled by the web application rather than a locally defined application module.

Source: [release-badge.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/release-badge.ts)

## Core API

### `releaseTypeToBadgeColor`

```typescript
releaseTypeToBadgeColor(
  t: ReleaseType | string | null | undefined,
): ReleaseTypeBadgeColor | undefined
```

The function accepts the strict release-type union as well as arbitrary strings and absent values. The wider input is intentional: list API rows may contain legacy or unenforced values that are not part of the current union.

#### Input Types

| Type | Meaning |
| --- | --- |
| `major` | Breaking or substantial release. |
| `minor` | Feature release that preserves compatibility. |
| `patch` | Safe maintenance or corrective release. |
| `beta` | Preview release. |
| `alpha` | Early preview release. |
| Other string | Legacy or unrecognized value. |
| `null` or `undefined` | Missing release type. |

#### Return Type

`ReleaseTypeBadgeColor` is the badge color vocabulary used by the release-card presentation layer:

```typescript
type ReleaseTypeBadgeColor = 'error' | 'cyan' | 'success' | 'warning';
```

For a recognized value, the function returns one of these four strings. For any other value, it returns `undefined`.

## Release-Type Mapping

The mapping is deliberately explicit and uses a `switch` statement. Beta and alpha share the warning treatment because both represent preview releases.

| Release Type | Badge Color | Visual Meaning |
| --- | --- | --- |
| `major` | `error` | Breaking change or high-impact upgrade. |
| `minor` | `cyan` | Feature-oriented release or accent state. |
| `patch` | `success` | Safe maintenance or compatibility-preserving bump. |
| `beta` | `warning` | Preview release. |
| `alpha` | `warning` | Early preview release. |
| Unknown or absent | `undefined` | Do not render a colored badge. |

```mermaid
flowchart TD
    Input["Release type input"] --> Recognized{{"Recognized value?"}}
    Recognized -->|"major"| Major["error badge"]
    Recognized -->|"minor"| Minor["cyan badge"]
    Recognized -->|"patch"| Patch["success badge"]
    Recognized -->|"beta or alpha"| Preview["warning badge"]
    Recognized -->|"unknown, null, or undefined"| Unknown["undefined"]
```

## Data Flow

A typical rendering flow passes the release type through the utility before constructing the product-card properties. The utility only transforms the type; it does not decide whether the card is visible or whether the release itself exists.

```mermaid
sequenceDiagram
    participant Api as Release API row
    participant Surface as Release surface
    participant Utility as Release badge utility
    participant Card as Product release card
    Api->>Surface: Provide release_type
    Surface->>Utility: Call releaseTypeToBadgeColor(release_type)
    Utility-->>Surface: Return badge color or undefined
    Surface->>Card: Pass release type and badge color
    Card-->>Surface: Render colored badge or placeholder
```

### Badge Rendering Contract

The large product-release card requires both the release type and its mapped badge color to render a colored badge. If either value is absent, the card uses its placeholder behavior. This makes `undefined` the correct result for unsupported input: the release remains renderable without presenting a misleading color.

The utility therefore provides a presentation value, not validation. Callers should preserve the original release type for display or diagnostics and use the returned value only for badge styling.

## Integration Guidance

Use the utility at the boundary where API data becomes product-release card properties:

```typescript
const releaseTypeBadgeColor = releaseTypeToBadgeColor(release.release_type);

const cardProps = {
  releaseType: release.release_type,
  releaseTypeBadgeColor,
};
```

The example intentionally keeps the original `release_type` and the derived color separate. This preserves the distinction between source data and presentation data.

### Recommended Caller Behavior

1. Read the release type from the release row.
2. Call `releaseTypeToBadgeColor` once while preparing card or view-model properties.
3. Pass the original release type and returned color together to the release-card surface.
4. Allow `undefined` to select the card's placeholder behavior.
5. Do not invent a fallback color for unknown values unless the product-release design explicitly changes.

### Avoid Duplicating the Mapping

Do not implement separate `if` or `switch` mappings in cards, pages, embeds, or admin surfaces. Duplicated mappings can cause the same release to receive different visual treatment depending on where it is displayed.

The admin release form has its own color vocabulary for option configuration. That vocabulary represents form-option styling and is intentionally separate from `ReleaseTypeBadgeColor`; the two concerns should not be unified without an explicit design change.

## Failure and Compatibility Behavior

The function is defensive by design:

- It does not throw for arbitrary strings.
- It does not throw for `null` or `undefined`.
- It returns `undefined` for values outside the supported release-type union.
- It allows a card to fall back to an uncolored placeholder rather than displaying an incorrect semantic color.

This behavior is particularly important for list APIs that may contain legacy or unenforced `release_type` values. A caller should treat an `undefined` result as a normal presentation state, not as an exceptional condition.

## Dependency Relationships

The utility is part of the shared frontend-core library consumed by this frontend application. Its immediate responsibility is limited to converting release metadata into the badge-color vocabulary expected by the product-release presentation components.

```mermaid
flowchart TD
    App["OpenFrame frontend application"] --> Core["OpenFrame Frontend Core library"]
    Core --> Utility["Utils Release Badge"]
    Utility --> ReleaseView["Product release presentation"]
    ReleaseView --> Badge["Status badge styling"]
```

The utility does not depend on network clients, authentication, stores, routing, or NATS behavior. Its output is deterministic for a given input.

## Testing Considerations

Tests for this module should verify the complete mapping and the defensive fallback behavior:

| Case | Expected Result |
| --- | --- |
| `major` | `error` |
| `minor` | `cyan` |
| `patch` | `success` |
| `beta` | `warning` |
| `alpha` | `warning` |
| Unknown string | `undefined` |
| Empty string | `undefined` |
| `null` | `undefined` |
| `undefined` | `undefined` |

Because the function is pure, these tests can be table-driven and do not require a browser, network, React renderer, or application provider.

## Maintenance Notes

When adding a new release type, update all of the following together:

1. The `ReleaseType` union.
2. The `ReleaseTypeBadgeColor` vocabulary if a new badge color is required.
3. The `releaseTypeToBadgeColor` switch.
4. Product-release display and form types that expose the new value.
5. Mapping tests and any release-card snapshots.

When changing an existing color, review every product-release surface that uses the shared utility. The mapping is a visual contract for operators scanning release metadata, so changes should be treated as a presentation and product-semantics change rather than a local refactor.
