# Identity Tint

The Identity Tint module provides the shared visual treatment for surfaces associated with an agent identity. Its single utility converts an optional CSS accent color into a React `CSSProperties` object containing a blended border color and two background layers: a subtle page-surface wash and a lower-right radial glow.

The utility is implemented in the OpenFrame OSS Library and consumed by applications in this repository through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The source is available in [`identity-tint.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/identity-tint.ts).

## Purpose

Identity Tint makes agent-owned cards, panels, and windows recognizable without replacing their existing layout or component styling. When an accent is present, the utility applies the same three visual signals to a surface:

- A border mixed from the identity accent at 30% opacity-equivalent strength.
- A very faint full-surface wash mixed from the accent at 2% strength.
- A lower-right radial glow mixed from the accent at 4% strength.

When no accent is available, the utility returns no style. This preserves the component's own border and background instead of imposing a fallback identity.

## Module Scope

| Item | Description |
| --- | --- |
| Module | Identity Tint |
| Source artifact | `@flamingo-stack/openframe-frontend-core` |
| Source file | `openframe-frontend-core/src/utils/identity-tint.ts` |
| Public utility | `identityTint` |
| Input | `string`, `null`, or `undefined` |
| Output | React `CSSProperties` or `undefined` |
| Styling mechanism | CSS `color-mix()` and layered CSS gradients |
| Side effects | None |

The only imported symbol is the `CSSProperties` type from React. Because it is a type-only import, the utility does not require React runtime behavior and performs no DOM, state, network, or storage operations.

## Architecture Overview

Identity Tint sits at the boundary between identity data and presentational surface styles. A caller supplies an already-resolved CSS color, and the utility returns an inline-style object suitable for spreading onto a React surface.

```mermaid
flowchart LR
    IdentityData["Agent Identity Data"] --> Accent["Resolved Accent Color"]
    Accent --> Tint["identityTint"]
    Tint --> Style["CSSProperties Style Object"]
    Style --> Surface["Agent-Owned Surface"]
    Surface --> Render["Tinted Border and Background"]
```

The function does not resolve an agent, choose a color, or persist identity information. Those responsibilities remain with the caller and the surrounding identity or platform configuration code.

## Core API

### `identityTint`

```typescript
identityTint(accent: string | null | undefined): CSSProperties | undefined
```

#### Parameters

| Parameter | Type | Behavior |
| --- | --- | --- |
| `accent` | `string` | Used as the CSS color in all generated `color-mix()` expressions. |
| `accent` | `null` | Treated as no identity color. Returns `undefined`. |
| `accent` | `undefined` | Treated as no identity color. Returns `undefined`. |
| `accent` | Empty string | Falsy, so it returns `undefined`. |

The function accepts a CSS color string rather than a restricted hexadecimal type. The documented identity source stores a hex accent, but the implementation interpolates the value directly into CSS and therefore relies on the caller to provide a valid CSS color expression.

#### Return Value

With a truthy accent, the function returns an object with exactly two properties:

```typescript
{
  borderColor: string,
  backgroundImage: string
}
```

With a falsy accent, it returns `undefined`. A caller can therefore conditionally apply the result without adding a neutral or default style:

```tsx
<section style={identityTint(agentAccent)}>
  Agent content
</section>
```

If the surface already has its own inline styles, the returned object can be merged according to the caller's precedence rules:

```tsx
<section style={{ ...baseSurfaceStyle, ...identityTint(agentAccent) }}>
  Agent content
</section>
```

## Styling Construction

### Border Color

The border is generated as follows:

```text
color-mix(in srgb, ACCENT 30%, transparent)
```

This keeps the border visually related to the agent accent while mixing it with transparency rather than replacing the surface's entire border treatment.

### Background Layers

The utility creates two comma-separated background layers. CSS renders the first layer above the second layer:

1. A radial gradient covering `120% 120%`, anchored at the lower-right corner, with a 4% accent mix fading to transparent at 70%.
2. A linear gradient using the 2% accent wash as both endpoints, which produces a faint full-surface tint.

Conceptually, the output is:

```text
radial-gradient(
  120% 120% at 100% 100%,
  color-mix(in srgb, ACCENT 4%, transparent),
  transparent 70%
),
linear-gradient(
  color-mix(in srgb, ACCENT 2%, transparent),
  color-mix(in srgb, ACCENT 2%, transparent)
)
```

The implementation computes the wash once and reuses it for both linear-gradient stops. This keeps the full-surface wash uniform while allowing the radial layer to provide directional emphasis.

## Processing Flow

```mermaid
flowchart TD
    Start["Receive accent"] --> HasAccent{{"Accent is truthy?"}}
    HasAccent -->|"No"| NoStyle["Return undefined"]
    HasAccent -->|"Yes"| BuildWash["Build 2% transparent wash"]
    BuildWash --> BuildBorder["Build 30% mixed border color"]
    BuildBorder --> BuildGlow["Build lower-right 4% radial glow"]
    BuildGlow --> BuildWashLayer["Build full-surface linear wash"]
    BuildWashLayer --> JoinLayers["Join background layers"]
    JoinLayers --> ReturnStyle["Return CSSProperties"]
```

The branch occurs before any CSS strings are constructed. This is important for unassigned or partially loaded identities: no empty or invalid style object is emitted for a surface without an accent.

## Component Interaction

A typical rendering path has four conceptual stages:

```mermaid
sequenceDiagram
    participant Owner as "Identity Owner"
    participant Caller as "Surface Component"
    participant Utility as "Identity Tint"
    participant Browser as "Browser CSS Renderer"
    Owner->>Caller: Provide agent accent
    Caller->>Utility: Call identityTint(accent)
    Utility-->>Caller: Return CSSProperties or undefined
    Caller->>Browser: Apply returned style to surface
    Browser-->>Caller: Render border, wash, and glow
```

Identity Tint is deliberately synchronous and deterministic. The same accent string produces the same style object contents, and no asynchronous operation or external service is involved.

## Data Flow and CSS Output

```mermaid
flowchart TD
    Input["accent: CSS color string"] --> MixBorder["30% accent plus transparent"]
    Input --> MixWash["2% accent plus transparent"]
    Input --> MixGlow["4% accent plus transparent"]
    MixBorder --> Border["borderColor"]
    MixGlow --> Radial["Lower-right radial-gradient"]
    MixWash --> Linear["Uniform linear-gradient"]
    Radial --> Background["backgroundImage layer 1"]
    Linear --> Background
    Border --> Output["Surface style"]
    Background --> Output
```

The output uses CSS composition rather than precomputed color values. The browser evaluates `color-mix()` at render time, so the utility preserves the supplied color's CSS representation and delegates final color blending to the CSS engine.

## Design Decisions

### Preserve Unassigned Surfaces

Returning `undefined` for a missing accent allows the component to retain its normal styles. This avoids guessing an identity, introducing an arbitrary color, or masking a data-loading state as a real identity.

### Use Transparency Instead of Opaque Recoloring

Each generated color is mixed with `transparent`. The result supports the existing page surface and component content rather than replacing the surface with a solid agent color.

### Combine Directional and Uniform Treatments

The radial gradient gives the surface a recognizable lower-right glow, while the linear gradient provides a consistent faint wash across the entire surface. Together they make the identity perceptible without requiring a separate badge or layout element.

### Keep the Utility Presentation-Only

Identity Tint accepts a color and returns styles. It does not know how identities are loaded, how agents are selected, or which component owns a surface. This keeps it reusable across cards, windows, and other agent-associated surfaces.

## Usage Guidance

### Recommended Usage

- Pass a validated identity accent supplied by the identity model or configuration layer.
- Apply the result to the outer surface that represents the agent-owned unit.
- Keep the page-surface background underneath the tinted surface so the transparent mixes remain subtle.
- Allow the component's existing style to remain in control when the accent is absent.

### Caller Responsibilities

The caller should:

- Decide which agent owns the surface.
- Resolve the agent's stored accent color.
- Validate or constrain the accent before passing it to the utility.
- Decide how the returned styles interact with class-based styles and existing inline styles.
- Provide a compatible browser or CSS processing path for `color-mix()` and layered gradients.

Identity Tint does not perform these tasks itself.

## Edge Cases and Compatibility

| Case | Result |
| --- | --- |
| `undefined` accent | No style is returned. |
| `null` accent | No style is returned. |
| `''` accent | No style is returned because the value is falsy. |
| Whitespace-only string | CSS strings are generated; validity is the caller's responsibility. |
| Invalid CSS color string | CSS declarations may be ignored by the browser. The utility does not validate the value. |
| Valid hex color | Border and both background layers are generated. |
| CSS variable or other CSS color expression | Interpolated into the output; browser support and expression validity determine the result. |

The function does not include a fallback color or a browser capability check. Applications that must support environments without `color-mix()` should provide an application-level fallback strategy rather than assuming this utility supplies one.

## Testing Considerations

Tests for Identity Tint should focus on observable return values and should cover:

1. `undefined`, `null`, and empty-string inputs return `undefined`.
2. A representative accent returns a style object.
3. `borderColor` contains a 30% `color-mix()` with `transparent`.
4. `backgroundImage` contains both a lower-right radial gradient and a linear gradient.
5. The radial layer uses a 4% accent mix and fades at 70%.
6. The uniform wash uses a 2% accent mix at both linear-gradient stops.
7. The two background layers are joined with `, ` in the expected order.
8. The utility does not mutate the input string or any external state.

Because the utility produces CSS text rather than computed pixel values, unit tests should assert the generated declaration strings. Browser-level visual tests can additionally verify how the blends appear against the application's page surface.

## Failure Modes

Identity Tint has a narrow failure surface:

- A missing accent is handled intentionally by returning `undefined`.
- A malformed accent is not rejected by the utility and may result in invalid CSS at render time.
- A browser that does not support `color-mix()` may omit the affected declarations or render them without the intended tint.
- A caller that overwrites `borderColor` or `backgroundImage` after applying the result will hide part or all of the tint.

These behaviors are consequences of keeping the module small and presentation-only. Validation, fallback handling, and style precedence belong at the application boundary.

## Summary

Identity Tint is a deterministic presentation helper for agent-associated surfaces. It maps a truthy identity accent to a transparent mixed border and two layered background gradients, or returns `undefined` when no accent exists. Its implementation is intentionally stateless and independent of identity resolution, making it suitable for consistent use across surface components while preserving each component's normal appearance when identity data is unavailable.
