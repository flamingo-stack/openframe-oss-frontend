# Release Badge

The Release Badge module provides the shared mapping between a product release's release type and the badge color used by the large Product Release Card variant. It is implemented in the OpenFrame Frontend Core library and consumed by this repository's web application through the pinned `@flamingo-stack/openframe-frontend-core` artifact.

The module contains one pure function, `releaseTypeToBadgeColor`, plus the `ReleaseType` and `ReleaseTypeBadgeColor` TypeScript types. It centralizes presentation semantics so every embedder uses the same visual hierarchy for major, minor, patch, beta, and alpha releases.

## Purpose and Scope

The Release Badge module solves a narrow presentation problem:

- It translates a release type into the `StatusBadge` color scheme expected by the Product Release Card.
- It accepts both the known release-type union and wider, potentially legacy API values.
- It returns `undefined` for unsupported values so callers can omit a colored badge without crashing.
- It keeps release-type badge semantics separate from administrative release-type option colors, which use a different vocabulary and serve a different concern.

The module does not fetch release data, validate API responses, render markup, manage state, or perform logging. Rendering remains the responsibility of the Product Release Card and its callers.

## Location and Ownership

The implementation is supplied by the OpenFrame Frontend Core library rather than being defined locally in the application:

- **Source repository:** [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/release-badge.ts)
- **Source file:** `openframe-frontend-core/src/utils/release-badge.ts`
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Current pinned artifact reference:** `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`
- **Application role:** The web application passes the returned color to large Product Release Card instances through `releaseTypeBadgeColor`.

```mermaid
flowchart LR
    Library["OpenFrame Frontend Core library"] -->|"releaseTypeToBadgeColor"| App["OpenFrame web application"]
    App -->|"releaseTypeBadgeColor"| Card["Product Release Card, large variant"]
    Card --> Badge["StatusBadge color scheme"]
```

## Architecture Overview

The module is intentionally a leaf-level presentation utility. Release data enters from a list or content API, a caller supplies its `release_type` value to the mapper, and the resulting color is included in the card's presentation props. The mapper has no dependency on network services or mutable application state.

```mermaid
flowchart TD
    ReleaseRow["Product release API row"] --> Caller["Release card caller"]
    Caller --> Mapper["releaseTypeToBadgeColor"]
    Mapper --> KnownColor["Known badge color"]
    Mapper --> UnknownColor["undefined for unknown input"]
    KnownColor --> CardProps["releaseTypeBadgeColor prop"]
    UnknownColor --> CardFallback["Card fallback behavior"]
    CardProps --> ProductCard["Product Release Card"]
    CardFallback --> ProductCard
```

## Public Types

### ReleaseType

`ReleaseType` is the canonical set of supported product release types:

| Value | Meaning in the badge hierarchy |
| --- | --- |
| `major` | Breaking or high-impact change |
| `minor` | Feature or accent release |
| `patch` | Safe maintenance bump |
| `beta` | Preview release |
| `alpha` | Early preview release |

The type is useful when a caller already has validated release data. It is not used as a runtime validator because TypeScript unions are erased at runtime.

### ReleaseTypeBadgeColor

`ReleaseTypeBadgeColor` is the set of badge schemes that the mapper may return:

| Value | Visual intent |
| --- | --- |
| `error` | Red, used for breaking changes |
| `cyan` | Accent color, used for features |
| `success` | Green, used for safe bumps |
| `warning` | Yellow, used for previews |

The vocabulary belongs to the `StatusBadge` presentation layer. It should not be replaced with the color values used by administrative release-type options.

## Function Reference

### `releaseTypeToBadgeColor`

```typescript
releaseTypeToBadgeColor(
  t: ReleaseType | string | null | undefined,
): ReleaseTypeBadgeColor | undefined
```

The function performs an exact, case-sensitive lookup:

1. `major` returns `error`.
2. `minor` returns `cyan`.
3. `patch` returns `success`.
4. `beta` and `alpha` return `warning`.
5. Any other string, `null`, or `undefined` returns `undefined`.

The wider input type is deliberate. List API rows can contain legacy or unenforced values even though the canonical application model is represented by `ReleaseType`.

## Mapping Contract

```mermaid
flowchart LR
    Major["major"] -->|"error"| Error["Red error badge"]
    Minor["minor"] -->|"cyan"| Cyan["Cyan feature badge"]
    Patch["patch"] -->|"success"| Success["Green success badge"]
    Beta["beta"] -->|"warning"| Warning["Yellow preview badge"]
    Alpha["alpha"] -->|"warning"| Warning
    Legacy["Unknown, null, or undefined"] -->|"undefined"| Hidden["No colored badge"]
```

| Input | Return value | Card result |
| --- | --- | --- |
| `major` | `error` | Render a red type badge |
| `minor` | `cyan` | Render a cyan type badge |
| `patch` | `success` | Render a green type badge |
| `beta` | `warning` | Render a yellow preview badge |
| `alpha` | `warning` | Render a yellow preview badge |
| Any other string | `undefined` | Use the card's fallback rather than a colored badge |
| `null` | `undefined` | Use the card's fallback rather than a colored badge |
| `undefined` | `undefined` | Use the card's fallback rather than a colored badge |

## Runtime Data Flow

The Release Badge module is synchronous and side-effect free. It does not transform the release type, normalize case, infer values, or mutate the input. The caller decides whether and where to pass the result.

```mermaid
sequenceDiagram
    participant Api as "Release API"
    participant Caller as "Card caller"
    participant Mapper as "Release Badge mapper"
    participant Card as "Product Release Card"
    Api-->>Caller: "Release row with release_type"
    Caller->>Mapper: "releaseTypeToBadgeColor(release_type)"
    Mapper-->>Caller: "Color or undefined"
    Caller->>Card: "Render with releaseType and releaseTypeBadgeColor"
    Card-->>Caller: "Colored badge or fallback placeholder"
```

## Rendering Behavior

A large Product Release Card requires both `releaseType` and `releaseTypeBadgeColor` to paint a colored badge. The mapper therefore supports a safe degradation path:

- When both values are present and the type is recognized, the card can display the type with the mapped color.
- When the API supplies an unknown or missing type, the mapper returns `undefined`.
- The card can then fall back to its em-dash placeholder instead of receiving an invalid color or throwing an exception.

This behavior is particularly important for older list rows and data produced before release-type values were enforced.

## Integration Guidance

Call the mapper at the boundary between release data and card props. Keep the original release type for the card's text or metadata and use the mapped result only for the badge color.

```typescript
const releaseTypeBadgeColor = releaseTypeToBadgeColor(release.release_type)

return {
  releaseType: release.release_type,
  releaseTypeBadgeColor,
}
```

Recommended integration practices:

- Prefer the `ReleaseType` type for trusted, application-owned release objects.
- Preserve the wider input type when handling list API rows or legacy records.
- Pass the returned value through unchanged; do not substitute a guessed color for `undefined`.
- Do not merge this mapping with administrative `releaseTypeOptions.color` values.
- Keep the mapper close to the card-prop construction boundary so all card surfaces share the same behavior.

## Error and Compatibility Semantics

The function treats unsupported input as a presentation omission, not an application error. This is appropriate because the card can render useful release information without a colored type badge.

The mapper does not:

- Throw for unknown release types.
- Convert uppercase or differently formatted values.
- Treat `null` or `undefined` as a default release type.
- Log malformed data.
- Make network requests.

If a future API adds a release type that should have a colored badge, update the `ReleaseType` union, `ReleaseTypeBadgeColor` contract if necessary, and the switch mapping together. Callers should not independently assign a color for the new value.

## Testing Considerations

Tests for the module should focus on the complete mapping contract and its safe fallback behavior:

| Test category | Expected assertion |
| --- | --- |
| Canonical types | Each of `major`, `minor`, `patch`, `beta`, and `alpha` returns its documented color |
| Preview grouping | `beta` and `alpha` return the same `warning` value |
| Unknown legacy value | An arbitrary unsupported string returns `undefined` |
| Missing values | `null` and `undefined` return `undefined` |
| Case sensitivity | Values such as `Major` do not silently map to `major` |
| Purity | Repeated calls with the same input produce the same result and no side effects |

## Maintenance Notes

The mapping is a product-UX contract, not merely a type conversion. Changes should be reviewed for their effect on the visual hierarchy operators use to distinguish breaking changes, features, maintenance updates, and previews.

When changing this module, verify the following:

1. The source library and published artifact remain aligned.
2. The Product Release Card still accepts the returned `StatusBadge` color vocabulary.
3. Unknown values continue to degrade to `undefined` unless the card contract changes intentionally.
4. Administrative release-type colors remain separate from card badge colors.
5. All callers that render large Product Release Cards pass the mapped value.

## Summary

The Release Badge module is a small, centralized, dependency-light presentation boundary. `releaseTypeToBadgeColor` converts recognized release types into the four badge schemes used by Product Release Card metadata and safely returns `undefined` for legacy or missing values. This keeps release visuals consistent across application surfaces while allowing incomplete data to render without a crash.
