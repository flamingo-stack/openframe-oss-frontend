# Ods Color Tokens Stub

The Ods Color Tokens Stub module provides a small, immutable color-token object and a lookup helper for Open Design System (ODS) color access. It is implemented in the `@flamingo-stack/openframe-frontend-core` library and is consumed by applications in this repository through the frontend-core dependency.

This module is intentionally a stub rather than a complete design-token registry. It supplies representative colors for development and integration paths, but its lookup behavior does not currently resolve arbitrary token paths.

## Module Scope

The Ods Color Tokens Stub module contains two public exports:

| Export | Kind | Purpose |
| --- | --- | --- |
| `colorTokens` | Constant object | Exposes the supported sample color-token structure. |
| `getColorValue` | Function | Returns a color value based on whether a token path contains the word `primary`. |

The implementation source is maintained by the OpenFrame OSS Library:

[Ods Color Tokens Stub source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/ods-color-tokens-stub.ts)

## Architecture Overview

The module is a leaf utility in the frontend-core library. It has no network access, persistence, framework lifecycle, or runtime configuration. Consumers either read the exported token object directly or pass a string token path to the lookup function.

```mermaid
flowchart LR
    App["OpenFrame Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Stub["Ods Color Tokens Stub"]
    Stub --> Tokens["colorTokens"]
    Stub --> Lookup["getColorValue"]
    Lookup --> Result["Color String"]
```

## Token Structure

`colorTokens` is declared with `as const`, so TypeScript preserves the literal values and readonly shape at compile time. The current token hierarchy is:

```typescript
export const colorTokens = {
  primary: '#FFC008',
  secondary: '#161616',
  background: '#FAFAFA',
  surface: '#FFFFFF',
  text: {
    primary: '#161616',
    secondary: '#666666',
    inverse: '#FFFFFF',
  },
  border: '#E5E5E5',
} as const;
```

| Token Path | Value | Typical Role |
| --- | --- | --- |
| `primary` | `#FFC008` | Primary accent or brand color. |
| `secondary` | `#161616` | Secondary accent or dark neutral. |
| `background` | `#FAFAFA` | Application or page background. |
| `surface` | `#FFFFFF` | Elevated surface or card background. |
| `text.primary` | `#161616` | Main text color. |
| `text.secondary` | `#666666` | Supporting or muted text. |
| `text.inverse` | `#FFFFFF` | Text on a dark or accented background. |
| `border` | `#E5E5E5` | Subtle dividers and borders. |

The object is shallow at the root and contains one nested `text` group. The token values are hexadecimal CSS color strings.

## Public API

### `colorTokens`

`colorTokens` is a readonly object containing the sample ODS palette. Direct property access is appropriate when a consumer knows the token shape at compile time.

```typescript
const accent = colorTokens.primary;
const mutedText = colorTokens.text.secondary;
```

Because the object uses `as const`, consumers cannot assign new values to its properties without bypassing TypeScript's readonly typing. The declaration does not, however, provide runtime deep-freezing beyond the normal JavaScript object behavior.

### `getColorValue`

```typescript
function getColorValue(tokenPath: string): string
```

The function applies a simple substring rule:

1. Receive a token path as a string.
2. Check whether the string includes `primary`.
3. Return `#FFC008` when it does.
4. Return `#161616` for every other input.

```typescript
const primary = getColorValue('primary');
// '#FFC008'

const textPrimary = getColorValue('text.primary');
// '#FFC008'

const surface = getColorValue('surface');
// '#161616'
```

The result is not derived from a traversal of `colorTokens`. Consequently, `getColorValue('surface')` does not return `colorTokens.surface`, and unknown paths silently receive the dark fallback.

## Lookup Data Flow

```mermaid
flowchart TD
    Start["Caller Provides Token Path"] --> Check["Check Whether Path Includes primary"]
    Check -->|"Yes"| Accent["Return #FFC008"]
    Check -->|"No"| Fallback["Return #161616"]
    Accent --> EndNode["Caller Receives Color String"]
    Fallback --> EndNode
```

The lookup path is synchronous and deterministic. It has no side effects and does not mutate the token object.

## Component Interaction

The two exports serve different integration styles. Direct token reads preserve the declared token hierarchy, while `getColorValue` offers a string-based compatibility surface for callers that already store token paths dynamically.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Module as Ods Color Tokens Stub
    participant Store as colorTokens
    participant Resolver as getColorValue

    Consumer->>Module: Import token API
    alt Direct token access
        Consumer->>Store: Read known property
        Store-->>Consumer: Hex color string
    else Dynamic lookup
        Consumer->>Resolver: Pass token path
        Resolver-->>Consumer: Primary color or dark fallback
    end
```

## Processing Characteristics

| Characteristic | Behavior |
| --- | --- |
| Execution model | Synchronous. |
| Input | Any string accepted by `getColorValue`. |
| Output | Always a string containing a hexadecimal color value. |
| Mutation | None performed by the module. |
| Error handling | No exceptions are raised for unknown or empty paths by the current implementation. |
| Configuration | No environment variables or runtime configuration. |
| External dependencies | None within the implementation file. |
| Complexity | Constant-time substring check for `getColorValue`. |

## Integration Boundaries

The module sits between application UI code and the broader design-system utilities supplied by the frontend-core library. A consumer can use the token object for static styling or use the lookup function where a token path is represented as data.

```mermaid
flowchart TD
    Consumer["UI Consumer"] --> Static["Static Token Read"]
    Consumer --> Dynamic["Dynamic Token Path"]
    Static --> TokenObject["colorTokens"]
    Dynamic --> Resolver["getColorValue"]
    TokenObject --> CSS["CSS or Component Style"]
    Resolver --> CSS
    CSS --> Rendered["Rendered Interface"]
```

The module should not be treated as the complete source of ODS semantics. Related utilities may provide token validation, platform selection, semantic colors, or color conversion in the frontend-core library, but those concerns are outside this stub's implementation.

## Limitations And Compatibility Behavior

The stub's most important behavior is its intentionally permissive fallback:

- It does not validate that a token path exists.
- It does not parse dot-separated paths such as `text.secondary`.
- It treats any string containing `primary` as the primary accent, including unrelated strings such as `not-primary-token`.
- It returns `#161616` for `secondary`, `background`, `surface`, `border`, `text.secondary`, `text.inverse`, empty strings, and unknown paths.
- It does not expose token metadata, categories, aliases, themes, or platform-specific variants.

These behaviors can be useful for keeping a consuming code path operational while a real token registry is unavailable. They should not be interpreted as a design-system contract for production color resolution.

## Usage Guidance

Use direct token access when the required token is known at development time:

```typescript
import { colorTokens } from '@flamingo-stack/openframe-frontend-core';

const panelStyle = {
  backgroundColor: colorTokens.surface,
  color: colorTokens.text.primary,
  borderColor: colorTokens.border,
};
```

Use `getColorValue` only when compatibility with a string-based token input is more important than exact token resolution:

```typescript
import { getColorValue } from '@flamingo-stack/openframe-frontend-core';

const color = getColorValue(tokenPath);
```

For exact resolution of non-primary tokens, read the corresponding property from `colorTokens` directly rather than assuming that `getColorValue` traverses the object.

## Testing Considerations

Tests for consumers should distinguish between the declared token values and the stub resolver's fallback behavior. At minimum, cover:

- Direct access to root tokens such as `primary`, `surface`, and `border`.
- Direct access to nested text tokens.
- A `getColorValue` call with `primary`.
- A `getColorValue` call with a nested path containing `primary`.
- A non-primary token path and an unknown path, both of which currently return `#161616`.
- Empty-string input, which also currently returns `#161616`.

A future implementation that performs actual token-path resolution would change the expected results for non-primary inputs and should be treated as an intentional compatibility change.

## Maintenance Notes

When replacing this stub with a production token system, preserve or explicitly version the public exports. In particular, decide whether `getColorValue` should:

1. Traverse dot-separated paths against `colorTokens`.
2. Reject unknown paths instead of returning a fallback.
3. Return a typed token value or a nullable result.
4. Support semantic aliases and platform themes.
5. Share its source of truth with the broader ODS color utilities.

Until those decisions are implemented, document any consumer that relies on the current dark fallback, because changing fallback semantics can alter rendered text, borders, and surfaces without changing the consumer's code.
