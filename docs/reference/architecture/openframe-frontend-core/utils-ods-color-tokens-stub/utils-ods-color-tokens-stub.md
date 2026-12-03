# Utils Ods Color Tokens Stub

The Utils Ods Color Tokens Stub module provides a small, immutable color-token map and a lookup helper for code that needs a minimal Open Design System (ODS)-style color interface. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and consumed at runtime by applications in OpenFrame OSS Frontend.

This module is intentionally a stub: it exposes representative colors and a simplified lookup rule rather than a complete token registry or semantic token resolver.

## Module Role

The module has two public exports:

- `colorTokens`: an immutable TypeScript object containing primary, secondary, background, surface, text, and border colors.
- `getColorValue(tokenPath)`: a fallback-oriented resolver that returns the primary color when the supplied path contains `primary`, and the secondary dark color otherwise.

The implementation contains no network calls, persistence, platform detection, DOM access, or imports from other modules. Its behavior is deterministic and synchronous.

## Architecture Overview

The module sits at the boundary between shared design-system data and application consumers. The shared library supplies the stub, while an application can either read the token object directly or resolve a token path through the helper.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend Application"] --> Core["openframe-frontend-core Library"]
    Core --> Stub["Utils Ods Color Tokens Stub"]
    Stub --> Tokens["colorTokens"]
    Stub --> Resolver["getColorValue"]
    Tokens --> Styles["Styles or Component Props"]
    Resolver --> Styles
```

### Distribution Context

The module is part of the `@flamingo-stack/openframe-frontend-core` artifact supplied by the OpenFrame OSS Library repository. The frontend consumes that artifact from the pinned package preview URL recorded for this application.

Source implementation: [ODS color token stub](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/ods-color-tokens-stub.ts)

## Public Data Model

### Color Token Map

`colorTokens` is declared with `as const`, so TypeScript preserves its nested structure and literal string values. The current token groups are:

| Token | Value | Intended Use |
| --- | --- | --- |
| `primary` | `#FFC008` | Primary accent color |
| `secondary` | `#161616` | Secondary or dark color |
| `background` | `#FAFAFA` | Page or application background |
| `surface` | `#FFFFFF` | Raised surfaces and cards |
| `text.primary` | `#161616` | Main readable text |
| `text.secondary` | `#666666` | Supporting or muted text |
| `text.inverse` | `#FFFFFF` | Text rendered on a dark or accent surface |
| `border` | `#E5E5E5` | Borders and dividers |

The object is shallow at the top level and has one nested `text` group. Consumers should use the exact property names shown above; the file does not define a generic type for arbitrary token paths.

### Resolver Contract

`getColorValue` accepts a string token path and always returns a string color value:

| Input Condition | Return Value |
| --- | --- |
| `tokenPath` contains the substring `primary` | `#FFC008` |
| Any other input | `#161616` |

The helper does not traverse `colorTokens`, validate a path, distinguish `text.primary` from top-level `primary`, or return `undefined` for an unknown token. Because matching uses substring inclusion, any path containing `primary` selects the accent color.

## Component Interaction

The two exports serve different use cases. Direct token access preserves the token hierarchy, while the resolver offers a deliberately simple string-based fallback.

```mermaid
sequenceDiagram
    participant Consumer as Application Consumer
    participant Tokens as colorTokens
    participant Resolver as getColorValue
    Consumer->>Tokens: Read known token property
    Tokens-->>Consumer: Return literal color value
    Consumer->>Resolver: Pass token path string
    Resolver-->>Consumer: Return accent or dark fallback
```

## Resolution Flow

The resolver performs one operation: a substring check. It does not perform normalization, case folding, path parsing, or lookup against the exported object.

```mermaid
flowchart TD
    Start["Receive token path"] --> Check{"Contains primary?"}
    Check -->|"Yes"| Accent["Return #FFC008"]
    Check -->|"No"| Dark["Return #161616"]
```

This means the following conceptual inputs produce the same result:

- `primary`
- `text.primary`
- `button-primary-hover`

Inputs such as `secondary`, `background`, `surface`, `border`, and unknown strings all produce `#161616` through the current stub implementation, even when a corresponding value exists in `colorTokens`.

## Usage Guidance

### Direct Token Consumption

Use the exported object when the consumer needs the explicitly defined token hierarchy and a known token is available.

```typescript
import { colorTokens } from '@flamingo-stack/openframe-frontend-core/utils/ods-color-tokens-stub'

const accent = colorTokens.primary
const mutedText = colorTokens.text.secondary
const cardSurface = colorTokens.surface
```

### String-Based Resolution

Use `getColorValue` only where the simplified fallback behavior is acceptable.

```typescript
import { getColorValue } from '@flamingo-stack/openframe-frontend-core/utils/ods-color-tokens-stub'

const accent = getColorValue('text.primary')
const fallback = getColorValue('surface')
```

The first call returns `#FFC008` because the path contains `primary`. The second returns `#161616`; it does not return the `surface` value from `colorTokens`.

## Data Flow And Boundaries

The module has a local, one-way data flow:

1. The shared library initializes the constant token object.
2. An application imports the object or the resolver.
3. Direct consumers read a literal token value, or resolver consumers pass a string.
4. The module returns a color string to the caller.
5. The caller applies that value to a style, component prop, visualization, or other presentation concern.

```mermaid
flowchart TD
    Define["Define immutable token map"] --> Import["Import from shared library"]
    Import --> Mode{"Choose access mode"}
    Mode -->|"Known token"| Direct["Read nested property"]
    Mode -->|"Token path string"| Resolve["Call getColorValue"]
    Direct --> Color["Color string"]
    Resolve --> Color
    Color --> Present["Apply to presentation layer"]
```

The module does not own presentation. It does not apply CSS, create CSS variables, alter themes, or coordinate with runtime platform configuration.

## Relationship To Nearby ODS Utilities

The module tree also contains ODS-oriented utilities for broader color operations, including token application, semantic color selection, platform configuration, token validation, and color conversion. Those capabilities are separate from this file and are not imported by the stub shown here.

In practical terms:

- Use this module for the minimal static token map and fallback resolver documented above.
- Use the broader ODS color utilities when an application needs token validation, platform-aware themes, semantic colors, RGB/HSL conversion, interpolation, or Tailwind class conversion.
- Do not assume that `getColorValue` provides the behavior of a full ODS token utility. Its implementation is intentionally narrower.

## Invariants And Edge Cases

- `colorTokens` is exposed as a read-only literal structure at the TypeScript type level through `as const`.
- `getColorValue` is synchronous and has no observable side effects.
- The resolver is case-sensitive because `String.prototype.includes` is case-sensitive.
- Empty strings and missing-token-like strings fall through to `#161616`.
- The resolver does not throw for unknown paths.
- A path containing `primary` anywhere in the string receives the accent color, regardless of whether that path corresponds to a declared token.
- The exported token map and resolver can disagree. For example, `getColorValue('surface')` returns `#161616`, while `colorTokens.surface` is `#FFFFFF`.

## Testing Considerations

Tests for this module should verify both the data shape and the intentionally limited resolver behavior:

1. The top-level token values match the declared palette.
2. The nested text values are available under `colorTokens.text`.
3. A path containing `primary` returns `#FFC008`.
4. A non-primary path returns `#161616`.
5. Unknown, empty, and mixed-purpose paths do not throw.
6. Case-sensitive behavior is preserved unless the implementation is deliberately changed.

If the stub evolves into a complete token resolver, tests should be expanded to define path syntax, unknown-token behavior, normalization, and consistency between direct access and helper-based access.

## Maintenance Notes

This module is a compatibility-oriented stub rather than a complete design-system source of truth. Changes to token names or fallback behavior can affect visual output in any consumer that imports these exports. Before changing the public exports, inspect consumers in the shared library and frontend applications, then update the resolver contract and tests together.

When replacing the stub with a complete implementation, preserve a clear distinction between:

- Static token definitions.
- Semantic or platform-specific token resolution.
- Color-format conversion and contrast calculations.
- CSS or component-level application of resolved colors.

Keeping those responsibilities separate will make the module easier to migrate without silently changing the appearance of existing consumers.
