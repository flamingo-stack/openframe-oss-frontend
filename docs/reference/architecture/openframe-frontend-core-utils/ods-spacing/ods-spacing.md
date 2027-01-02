# Ods Spacing

Ods Spacing is a small, JSX-free utility module in the OpenFrame frontend core library. It defines the canonical Open Design System spacing vocabulary, identifies the spacing properties governed by ODS tokens, and provides the only supported conversion table from exact Tailwind spacing steps to ODS token names.

The module intentionally does not build Tailwind class names at runtime. Consumers must write arbitrary-value classes as literal strings in JSX so Tailwind's source scanner can generate the corresponding CSS rule.

## Purpose and Scope

Ods Spacing provides three primary data exports:

- `ODS_SPACING_TOKENS`: the ordered set of valid ODS spacing token names.
- `ODS_SPACING_PROPS`: the spacing utility properties covered by the tokenization policy.
- `TAILWIND_STEP_TO_ODS_TOKEN`: the exact conversion table for compatible Tailwind spacing steps.

The source also exports `ODS_SPACING_TOKEN_PATTERN`, a regular expression used by tooling to find `--spacing-system-<token>` references, plus the TypeScript types derived from the runtime constants.

The module belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by this repository's web application. Its implementation is maintained in the [OpenFrame OSS Library source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/ods-spacing.ts).

## Architectural Role

Ods Spacing is a leaf-level design-system data module. It has no React dependency, does not render UI, and does not perform runtime DOM operations. This makes it usable by both frontend code and non-React tooling, including scripts that inspect source files for allowed ODS spacing references.

```mermaid
flowchart LR
    App["OpenFrame Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Spacing["Ods Spacing"]
    Spacing --> Tokens["Spacing Token Data"]
    Spacing --> Mapping["Tailwind Step Mapping"]
    Spacing --> Pattern["Token Reference Pattern"]
    Tokens --> CSS["ODS Responsive Token CSS"]
    Mapping --> Classes["Literal Tailwind Arbitrary Classes"]
    Pattern --> Tooling["Allowlist and Source Scanning"]
```

### Dependency Boundaries

The module is deliberately self-contained:

| Dependency or consumer | Relationship |
| --- | --- |
| TypeScript | Supplies literal tuple inference and derived union types. |
| ODS responsive token CSS | Defines the CSS variables whose names are represented by the token data. |
| Tailwind source scanning | Requires spacing class names to be discoverable as literals. |
| ODS allowlist tooling | Uses the token pattern and token data to inspect source references. |
| React or JSX runtime | Not required by the module. |

No spacing scale is supplied by the ODS Tailwind preset. Consequently, a class such as `gap-lf` is not expected to generate CSS. The supported form is an arbitrary-value class containing the CSS variable reference, such as `gap-[var(--spacing-system-lf)]`.

## Token Model

`ODS_SPACING_TOKENS` is an ascending, readonly tuple. Its element type is exposed as `OdsSpacingToken`, so TypeScript consumers can validate token names against the same vocabulary used by tooling.

| Order | Token | CSS variable form |
| ---: | --- | --- |
| 1 | `zero` | `--spacing-system-zero` |
| 2 | `xxs` | `--spacing-system-xxs` |
| 3 | `xs` | `--spacing-system-xs` |
| 4 | `xsf` | `--spacing-system-xsf` |
| 5 | `s` | `--spacing-system-s` |
| 6 | `sf` | `--spacing-system-sf` |
| 7 | `m` | `--spacing-system-m` |
| 8 | `mf` | `--spacing-system-mf` |
| 9 | `l` | `--spacing-system-l` |
| 10 | `lf` | `--spacing-system-lf` |
| 11 | `xl` | `--spacing-system-xl` |
| 12 | `xlf` | `--spacing-system-xlf` |
| 13 | `xxl` | `--spacing-system-xxl` |

The `zero` entry is part of the token vocabulary even though the conversion table only contains Tailwind steps with an exact nonzero ODS match.

## Spacing Properties

`ODS_SPACING_PROPS` is a readonly runtime tuple rather than only a TypeScript union. This allows source scanners and validation scripts to enumerate the policy without duplicating the property list. Its element type is `OdsSpacingProp`.

The covered properties are:

- `gap`
- `p`, `px`, `py`, `pt`, `pb`, `pl`, and `pr`
- `m`, `mx`, `my`, `mt`, `mb`, `ml`, and `mr`
- `space-x` and `space-y`

These names correspond to gap, padding, margin, and sibling-spacing utility families. The list describes which properties participate in the conversion policy; it does not itself generate classes or CSS declarations.

## Tailwind Conversion Table

`TAILWIND_STEP_TO_ODS_TOKEN` is the authoritative mapping for Tailwind spacing steps that have an exact ODS token. It is constrained with `satisfies Record<number, OdsSpacingToken>`, which preserves the literal key and value types while checking that every mapped value is a valid ODS token.

| Tailwind step | Tailwind pixel basis | ODS token | CSS variable |
| ---: | ---: | --- | --- |
| `1` | `4px` | `xxs` | `--spacing-system-xxs` |
| `2` | `8px` | `xsf` | `--spacing-system-xsf` |
| `3` | `12px` | `sf` | `--spacing-system-sf` |
| `4` | `16px` | `mf` | `--spacing-system-mf` |
| `6` | `24px` | `lf` | `--spacing-system-lf` |
| `10` | `40px` | `xlf` | `--spacing-system-xlf` |

The corresponding `TailwindSpacingStep` type is the union of the mapped numeric keys: `1 | 2 | 3 | 4 | 6 | 10`.

A Tailwind step absent from this table has no exact ODS token according to the module's contract. Such a step must remain explicitly documented in the consuming component's exported untokenized-spacing allowlist rather than being silently approximated.

## Literal Class Requirement

Tailwind generates CSS only for class strings that its scanner can find verbatim in source. Therefore, tokenized spacing must be represented as a literal arbitrary-value class.

```tsx
const panelClassName = "gap-[var(--spacing-system-lf)]";
```

The following runtime construction is intentionally unsupported because the scanner cannot reliably discover the resulting class name:

```tsx
const token = "lf";
const panelClassName = `gap-[var(--spacing-system-${token})]`;
```

The CSS variable may resolve at runtime in the second example, but no generated Tailwind declaration may reference it. The result is that the spacing can silently disappear.

Ods Spacing therefore exports token data and validation metadata, but no class-name builder. This is an architectural constraint, not a missing convenience function.

## Reference-Scanning Support

`ODS_SPACING_TOKEN_PATTERN` matches CSS variable references in the form `--spacing-system-<token>`:

```typescript
const tokenPattern = /--spacing-system-([a-z]+)/g;
```

The capture group extracts the lowercase token suffix. Tooling can combine the pattern with `ODS_SPACING_TOKENS` and `ODS_SPACING_PROPS` to check whether source uses known ODS tokens and covered spacing properties.

The pattern is intentionally a lexical matcher. It identifies a token-shaped reference, while the token tuple remains the authority for determining whether the extracted name is one of the supported values.

## Data Flow

```mermaid
flowchart TD
    Source["Component Source"] --> Decision{{"Exact ODS match?"}}
    Decision -->|"Yes"| Mapping["Read Tailwind Step Mapping"]
    Mapping --> Literal["Write Literal Arbitrary Class"]
    Literal --> Scanner["Tailwind Scanner"]
    Scanner --> Rule["Generated CSS Rule"]
    Rule --> Variable["ODS CSS Variable"]
    Decision -->|"No"| Allowlist["Declare Untokenized Spacing"]
    Allowlist --> Review["Component Validation and Review"]
```

## Integration Pattern

A consumer should follow this sequence:

1. Identify the spacing property, such as `gap`, `p`, or `mt`.
2. Determine whether the Tailwind step has an exact entry in `TAILWIND_STEP_TO_ODS_TOKEN`.
3. If it does, use the corresponding `--spacing-system-<token>` variable in a literal arbitrary-value class.
4. If it does not, preserve the spacing value and add it to the component's exported untokenized-spacing allowlist.
5. Keep the class string statically visible to Tailwind's scanner.

```mermaid
sequenceDiagram
    participant Component as Component Source
    participant Mapping as Ods Spacing Mapping
    participant Tailwind as Tailwind Scanner
    participant Browser as Browser CSS
    Component->>Mapping: Check spacing step
    alt exact ODS token exists
        Mapping-->>Component: Return token name
        Component->>Tailwind: Provide literal arbitrary class
        Tailwind-->>Browser: Emit declaration using ODS variable
    else no exact token
        Mapping-->>Component: No conversion entry
        Component->>Tailwind: Preserve and allowlist untokenized spacing
    end
```

## Public API Summary

| Export | Kind | Role |
| --- | --- | --- |
| `ODS_SPACING_TOKENS` | readonly tuple | Ordered ODS token vocabulary. |
| `OdsSpacingToken` | type | Union derived from `ODS_SPACING_TOKENS`. |
| `ODS_SPACING_TOKEN_PATTERN` | regular expression | Finds ODS spacing variable references. |
| `ODS_SPACING_PROPS` | readonly tuple | Runtime list of governed spacing properties. |
| `OdsSpacingProp` | type | Union derived from `ODS_SPACING_PROPS`. |
| `TAILWIND_STEP_TO_ODS_TOKEN` | readonly mapping | Exact Tailwind-step conversion table. |
| `TailwindSpacingStep` | type | Union of supported conversion keys. |

## Validation Invariants

The module's comments and types establish several invariants:

- Token names must come from `ODS_SPACING_TOKENS`.
- Conversion values must be valid `OdsSpacingToken` values.
- Conversion entries represent exact ODS matches, not nearest-value approximations.
- The listed Tailwind pixel basis is evaluated against ODS responsive tokens and remains fixed across breakpoints.
- Missing conversion entries must not be treated as implicit matches.
- Spacing classes that depend on ODS variables must remain literal in JSX source.
- The module must remain JSX-free so scripts can import it without a React environment.

## Maintenance Guidance

When adding or changing a spacing token:

1. Update the ordered `ODS_SPACING_TOKENS` tuple.
2. Confirm the corresponding CSS variable exists in the ODS responsive token CSS.
3. Update the token reference validation that uses `ODS_SPACING_TOKEN_PATTERN` if the token syntax changes.
4. Add a conversion entry only when a Tailwind step has an exact ODS value at every supported breakpoint.
5. Keep the conversion table and derived types aligned through the existing `satisfies` constraint.
6. Verify that consumer classes remain literal rather than dynamically assembled.

When changing a governed property, update `ODS_SPACING_PROPS` so runtime scanners and TypeScript consumers receive the same policy.

## Summary

Ods Spacing is the frontend's authoritative metadata layer for ODS spacing. It keeps the token vocabulary, governed utility properties, exact Tailwind conversions, and source-scanning pattern in one JSX-free module. Its most important design rule is that tokenized spacing is data-driven for validation but class-name driven by literal source text, ensuring Tailwind emits the CSS needed for the ODS variables to take effect.
