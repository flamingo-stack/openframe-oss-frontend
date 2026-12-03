# Utils Identity Tint

The Utils Identity Tint module provides one small, deterministic styling helper for surfaces associated with an agent identity. Given an agent accent colour, `identityTint` returns a React `CSSProperties` object that combines a translucent border, a subtle surface wash, and a corner glow. When no accent is available, it returns no style so the caller's existing border and background remain unchanged.

The implementation is supplied by the OpenFrame Frontend Core library consumed by OpenFrame OSS Frontend applications. The verified source is [`identity-tint.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/identity-tint.ts).

## Purpose and Scope

Utils Identity Tint is a presentation utility rather than a component, state container, or data-access layer. It translates an optional identity colour into inline CSS properties that can be applied to a card, panel, window, or other agent-owned surface.

Its design goals are:

- Preserve the default surface appearance when an identity colour is absent.
- Give related surfaces a consistent visual identity without replacing their base theme.
- Keep the colour treatment translucent so page-surface content remains readable.
- Return a plain object that can be composed with other React inline styles.

## Architecture Overview

The module has one public function and one external type dependency. It performs no network requests, accesses no browser APIs, and maintains no state.

```mermaid
flowchart TD
    Consumer["Agent-owned surface"] --> IdentityTint["identityTint helper"]
    Accent["Optional agent accent colour"] --> IdentityTint
    IdentityTint --> Style["React CSSProperties object"]
    Style --> Border["Mixed border colour"]
    Style --> Wash["Subtle surface wash"]
    Style --> Glow["Lower-right corner glow"]
    IdentityTint --> NoStyle["Undefined when accent is absent"]
    NoStyle --> DefaultSurface["Existing surface styles remain active"]
```

The helper is part of the `@flamingo-stack/openframe-frontend-core` artifact, which the frontend application consumes at the pinned package reference recorded for this repository. The implementation itself remains in the library source linked above; this repository uses the behavior at runtime through its application surfaces.

## Public API

### `identityTint`

```typescript
identityTint(accent: string | null | undefined): CSSProperties | undefined
```

| Input | Meaning |
| --- | --- |
| `string` | A CSS colour used as the identity accent. The implementation expects a value usable inside CSS `color-mix`, such as a hexadecimal colour, RGB colour, or named colour supported by the browser. |
| `null` | No identity accent is available. |
| `undefined` | The accent has not been supplied. |

The return value is either:

- A `CSSProperties` object containing `borderColor` and `backgroundImage`.
- `undefined` when `accent` is falsy, allowing the caller to omit an override entirely.

The function does not validate or normalize the colour string. Colour parsing and support for `color-mix` are therefore delegated to CSS and the browser rendering environment.

## Styling Behavior

For a truthy accent, the helper derives a two-percent wash:

```text
wash = color-mix(in srgb, accent 2%, transparent)
```

It then returns these properties:

| Property | Generated value | Visual effect |
| --- | --- | --- |
| `borderColor` | The accent mixed at 30 percent with transparent | Establishes a visible but restrained identity border. |
| `backgroundImage` | A radial gradient and a linear gradient | Adds a lower-right glow plus a uniform, faint wash over the surface. |

The radial gradient is positioned at the lower-right corner and uses a 120 percent by 120 percent extent. Its accent opacity is four percent and fades to transparent by 70 percent. The second layer is a linear gradient using the two-percent wash at both ends, which creates a uniform translucent overlay.

The layers are emitted in this order:

1. Radial lower-right glow.
2. Uniform wash over the page surface.

Because the result uses `backgroundImage` rather than replacing `backgroundColor`, the helper is intended to sit on top of the caller's existing page-surface background. The source comment specifically identifies `bg-ods-bg` as the expected underlying surface.

## Data Flow

The input is an optional string and the output is a small immutable-style value object. There is no intermediate application state.

```mermaid
flowchart LR
    Input["Accent input"] --> Check["Check whether accent is truthy"]
    Check -->|"Falsy"| Empty["Return undefined"]
    Check -->|"Truthy"| Mix["Build translucent color-mix values"]
    Mix --> BorderValue["Create borderColor"]
    Mix --> BackgroundValue["Create layered backgroundImage"]
    BorderValue --> Output["Return CSSProperties"]
    BackgroundValue --> Output
```

## Process Flow

The implementation follows a short branch-and-build process:

```mermaid
flowchart TD
    Start["Receive accent"] --> Present{{"Accent present?"}}
    Present -->|"No"| Skip["Return undefined"]
    Present -->|"Yes"| WashStep["Create two-percent wash"]
    WashStep --> BorderStep["Mix accent at 30 percent for border"]
    BorderStep --> GlowStep["Create four-percent radial glow"]
    GlowStep --> LayerStep["Add uniform wash as second layer"]
    LayerStep --> Result["Return border and background styles"]
```

## Component Interaction

Utils Identity Tint does not render a surface itself. A consuming component owns the markup, base classes, and any existing inline styles. It calls `identityTint` when it has an agent accent and merges the returned object into the surface style.

```mermaid
sequenceDiagram
    participant Surface as Agent-owned surface
    participant Helper as identityTint
    participant Browser as Browser CSS engine
    Surface->>Helper: Provide optional accent
    alt accent is absent
        Helper-->>Surface: Return undefined
        Surface->>Browser: Keep existing border and background
    else accent is present
        Helper-->>Surface: Return CSSProperties
        Surface->>Browser: Apply borderColor and backgroundImage
        Browser-->>Surface: Render restrained identity tint
    end
```

## Usage Pattern

A caller can conditionally compose the returned value with its other inline styles. The helper does not require a special wrapper or lifecycle hook.

```typescript
const tintStyle = identityTint(agentAccent);

const surfaceStyle = {
  ...baseSurfaceStyle,
  ...tintStyle,
};
```

When `agentAccent` is `null` or `undefined`, spreading `undefined` in an object literal is safe in modern JavaScript and leaves `baseSurfaceStyle` unchanged. Callers that prefer explicit composition can check the return value before merging it.

For a known accent, the generated object has the following shape:

```typescript
{
  borderColor: "color-mix(in srgb, <accent> 30%, transparent)",
  backgroundImage: [
    "radial-gradient(120% 120% at 100% 100%, color-mix(in srgb, <accent> 4%, transparent), transparent 70%)",
    "linear-gradient(color-mix(in srgb, <accent> 2%, transparent), color-mix(in srgb, <accent> 2%, transparent))",
  ].join(", "),
}
```

The placeholder `<accent>` above represents the supplied CSS colour; it is not a literal value produced by the function.

## Runtime and Dependency Characteristics

- **Execution model:** Synchronous pure transformation.
- **State:** None.
- **Side effects:** None.
- **I/O:** None.
- **Browser APIs:** None.
- **Primary type dependency:** React's `CSSProperties` type.
- **CSS features used:** `color-mix`, `radial-gradient`, and `linear-gradient`.
- **Output granularity:** One border declaration and one composite background declaration.

The utility does not add a fallback colour, inspect computed styles, or detect browser support. If a target browser does not support one of the generated CSS functions, the browser's normal CSS handling determines the rendered result.

## Design Considerations

### Identity Consistency

Every surface that uses the same accent receives the same mix percentages and gradient geometry. This makes cards and windows belonging to one agent visually related without requiring each consumer to reproduce the styling formula.

### Non-Destructive Styling

The helper only returns `borderColor` and `backgroundImage`. It does not set dimensions, spacing, text colour, radius, opacity, or `backgroundColor`. Consumers remain responsible for those concerns.

### Missing Identity Data

A missing accent is intentionally different from a default accent. Returning `undefined` lets the surface retain its own border and background rather than imposing an arbitrary identity colour.

### Colour Input Contract

The helper interpolates the input directly into CSS strings. Consumers should provide a trusted, valid CSS colour value. The utility is not a sanitizer and should not be used as a mechanism for accepting arbitrary untrusted CSS text.

## Testing and Verification Guidance

Tests or manual verification for consumers should cover:

1. A hexadecimal accent produces a defined style object.
2. `null` returns `undefined`.
3. `undefined` returns `undefined`.
4. An empty string returns `undefined` because it is falsy.
5. The defined result contains `borderColor` and `backgroundImage`.
6. The background contains both a radial gradient and a linear gradient.
7. The border uses the 30-percent accent mix, while the glow and wash use four percent and two percent respectively.
8. Existing base styles remain responsible for the page-surface background and all unrelated visual properties.

A focused behavioral example can be expressed as follows:

```typescript
const result = identityTint("#7c3aed");

// result is defined and contains the identity border and layered background.
const noTint = identityTint(null);

// noTint is undefined.
```

## Maintenance Notes

Changes to this utility affect every consuming surface that adopts its returned style. Preserve the following invariants unless the visual system intentionally changes:

- Keep the absent-accent path non-invasive.
- Keep the output compatible with React `CSSProperties`.
- Preserve the radial glow before the uniform wash in the background layer list.
- Treat accent values as CSS colour inputs and avoid silently changing their format.
- Document any change to mix percentages or gradient geometry because those values define the shared identity language.

## Summary

Utils Identity Tint is a focused bridge between agent identity data and surface presentation. Its single `identityTint` function converts an optional CSS accent into a consistent, translucent border-and-gradient treatment, or returns `undefined` when there is no identity to display. The helper is stateless, synchronous, and intentionally limited to surface tinting so consuming components retain control over layout, content, and the rest of the theme.
