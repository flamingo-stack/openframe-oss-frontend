# Utils Ods Spacing

The Utils Ods Spacing module defines the canonical spacing vocabulary used by OpenFrame Design System (ODS) integrations. It does not generate CSS classes or runtime class names. Instead, it exports immutable spacing-token data, the spacing properties covered by the conversion policy, and the small set of Tailwind spacing steps that have an exact ODS-token equivalent.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and is consumed by this repository through the frontend-core dependency. Its source is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/ods-spacing.ts).

## Purpose And Scope

Utils Ods Spacing provides a single source of truth for translating compatible Tailwind spacing steps into ODS spacing tokens. It supports tooling, static checks, and tests that need to inspect spacing metadata without importing React or constructing CSS classes.

The module intentionally does not:

- Define a Tailwind `spacing` scale.
- Build arbitrary-value class strings at runtime.
- Emit CSS declarations.
- Choose a spacing token for values that do not have an exact ODS equivalent.

This boundary is important because Tailwind must find arbitrary-value class strings literally in source code during its scan. A dynamically assembled class name may resolve its CSS variable at runtime but still produce no generated CSS rule.

## Architecture Overview

Utils Ods Spacing is a JSX-free leaf module. Consumers read its data exports during build-time checks, tests, or application-level styling decisions. Literal JSX class strings remain responsible for causing Tailwind to emit the actual CSS rules.

```mermaid
flowchart LR
    Consumer["Frontend Consumer"] --> Metadata["Utils Ods Spacing Metadata"]
    Metadata --> Tokens["ODS Spacing Tokens"]
    Metadata --> Props["ODS Spacing Properties"]
    Metadata --> Mapping["Tailwind Step Mapping"]
    Consumer --> Literal["Literal JSX Arbitrary-Value Class"]
    Literal --> CSS["Generated Tailwind CSS"]
    Tokens --> Variables["ODS Spacing CSS Variables"]
    Variables --> CSS
```

### Module Placement

The module belongs to the `utils` area of `openframe-frontend-core`. It is a leaf because it has no React component surface and its exported values are self-contained. The package also exposes a dedicated subpath so plain Node or TSX tooling can import the spacing pattern without loading React-oriented code.

```mermaid
flowchart TD
    App["OpenFrame Application"] --> Core["openframe-frontend-core"]
    Core --> Utils["Utils Ods Spacing"]
    Utils --> Tooling["Allowlist Scripts And Tests"]
    Utils --> Styling["Application Styling Decisions"]
    Styling --> Tailwind["Tailwind Scanner"]
    Tailwind --> Output["Generated CSS"]
```

## Exported Data Model

### ODS_SPACING_TOKENS

`ODS_SPACING_TOKENS` is an ascending, readonly tuple containing every supported `--spacing-system-*` token:

```typescript
export const ODS_SPACING_TOKENS = [
  'zero',
  'xxs',
  'xs',
  'xsf',
  's',
  'sf',
  'm',
  'mf',
  'l',
  'lf',
  'xl',
  'xlf',
  'xxl',
] as const
```

The tuple also produces the `OdsSpacingToken` union type. Because the value is declared with `as const`, consumers can use the same list both at runtime and in type-level validation without maintaining a second manually duplicated union.

The tokens are ordered from no spacing through progressively larger ODS spacing values. The source does not assign pixel values directly; those values are defined by the ODS responsive token CSS and verified by the module's tests.

### ODS_SPACING_PROPS

`ODS_SPACING_PROPS` is a readonly tuple of spacing-related property prefixes covered by the conversion policy:

| Category | Properties |
| --- | --- |
| General spacing | `gap` |
| Padding | `p`, `px`, `py`, `pt`, `pb`, `pl`, `pr` |
| Margin | `m`, `mx`, `my`, `mt`, `mb`, `ml`, `mr` |
| Sibling spacing | `space-x`, `space-y` |

The tuple produces the `OdsSpacingProp` union type. Keeping this list as runtime data allows scanners and validation tools to enumerate the supported properties instead of reimplementing the list in several places.

### TAILWIND_STEP_TO_ODS_TOKEN

`TAILWIND_STEP_TO_ODS_TOKEN` is the exact conversion table from Tailwind numeric spacing steps to ODS tokens:

| Tailwind step | ODS token | ODS variable reference |
| ---: | --- | --- |
| `1` | `xxs` | `--spacing-system-xxs` |
| `2` | `xsf` | `--spacing-system-xsf` |
| `3` | `sf` | `--spacing-system-sf` |
| `4` | `mf` | `--spacing-system-mf` |
| `6` | `lf` | `--spacing-system-lf` |
| `10` | `xlf` | `--spacing-system-xlf` |

The object is declared with `as const satisfies Record<number, OdsSpacingToken>`. This preserves literal keys and values while ensuring that every mapped value is a valid `OdsSpacingToken`. Its keys produce the `TailwindSpacingStep` type.

A Tailwind step not present in this table does not have an exact ODS-token match according to this module. Such a value must remain explicitly documented in the consuming component's untokenized-spacing allowlist rather than being silently converted.

### ODS_SPACING_TOKEN_PATTERN

The file also exports `ODS_SPACING_TOKEN_PATTERN`, a regular expression matching references shaped like `--spacing-system-<token>`:

```typescript
export const ODS_SPACING_TOKEN_PATTERN = /--spacing-system-([a-z]+)/g
```

This pattern is used by the ODS allowlist tooling to locate token references. The expression identifies the naming shape; the ordered token tuple remains the authoritative list of supported token names.

## Data Flow

The normal styling flow separates metadata lookup from CSS generation. A consumer first identifies whether a Tailwind step has an exact mapping. It then writes the corresponding ODS arbitrary-value class literally in JSX so the Tailwind scanner can see it.

```mermaid
sequenceDiagram
    participant Consumer as Frontend Consumer
    participant Mapping as Utils Ods Spacing
    participant Scanner as Tailwind Scanner
    participant Browser as Browser
    Consumer->>Mapping: Check numeric step in TAILWIND_STEP_TO_ODS_TOKEN
    Mapping-->>Consumer: Return exact token or no mapping
    Consumer->>Scanner: Provide literal gap or padding class
    Scanner-->>Browser: Emit CSS declaration referencing ODS variable
    Browser->>Browser: Resolve spacing-system variable
```

For example, a mapped `lf` token should be represented as a literal class in source rather than assembled from a runtime token value:

```tsx
<div className="gap-[var(--spacing-system-lf)]">Content</div>
```

The class string is illustrative of the required integration pattern. Utils Ods Spacing deliberately does not export a helper that constructs this string.

## Processing Rules

### Exact Mappings Only

The conversion table records only Tailwind steps whose pixel values exactly match an ODS token. It is not a general approximation table. Consumers must not infer that a nearby token is acceptable when a step is absent.

### Literal Tailwind Classes

Arbitrary-value classes must be present verbatim in JSX or another scanned source file. This is why the module exports token data but no class builder:

```typescript
const token = 'lf'
const className = `gap-[var(--spacing-system-${token})]`
```

The dynamically assembled form above is intentionally not the supported pattern. Tailwind may not discover it during scanning, so the browser can receive no spacing declaration.

### Untokenized Spacing

A spacing step without an entry in `TAILWIND_STEP_TO_ODS_TOKEN` remains a normal Tailwind value only when the consuming component explicitly permits it through its untokenized-spacing allowlist. This keeps exceptions visible to reviewers and tooling.

### Property Coverage

The conversion policy applies to the properties listed in `ODS_SPACING_PROPS`. Code that introduces a spacing-related property outside that tuple is outside this module's declared coverage and must not be treated as automatically ODS-tokenized.

## Type-Safety And Invariants

The module establishes several compile-time and test-time invariants:

1. `OdsSpacingToken` can only contain values from `ODS_SPACING_TOKENS`.
2. `OdsSpacingProp` can only contain values from `ODS_SPACING_PROPS`.
3. `TailwindSpacingStep` can only contain keys from `TAILWIND_STEP_TO_ODS_TOKEN`.
4. Every conversion-table value must be an `OdsSpacingToken`.
5. Mapped Tailwind steps must match ODS responsive-token pixel values at every breakpoint, as asserted by the leaf's Vitest coverage.
6. Token references can be located by `ODS_SPACING_TOKEN_PATTERN` for allowlist and source-scanning workflows.

The tuple-plus-derived-type design prevents runtime lists and TypeScript unions from drifting apart.

## Integration Guidance

When adding or reviewing spacing in an application:

1. Identify the Tailwind spacing step and property, such as `gap-4` or `px-6`.
2. Check whether the numeric step exists in `TAILWIND_STEP_TO_ODS_TOKEN`.
3. If it maps exactly, use the corresponding ODS CSS variable in a literal arbitrary-value class.
4. If it does not map, keep the value verbatim only with an explicit untokenized-spacing justification.
5. Do not construct an arbitrary-value class from a runtime token string.
6. Use `ODS_SPACING_PROPS` when a scanner or test needs to enumerate covered properties.
7. Use `ODS_SPACING_TOKENS` and `ODS_SPACING_TOKEN_PATTERN` when validating token references.

## Example Decision Flow

```mermaid
flowchart TD
    Start["Spacing Requirement"] --> Property["Is The Property In ODS_SPACING_PROPS?"]
    Property -->|"No"| Review["Review As Out Of Scope"]
    Property -->|"Yes"| Step["Is The Tailwind Step In The Exact Mapping?"]
    Step -->|"Yes"| Token["Use The Mapped ODS Token"]
    Token --> Literal["Write A Literal Arbitrary-Value Class"]
    Step -->|"No"| Allowlist["Document An Untokenized Spacing Exception"]
    Literal --> Result["Tailwind Emits A Referencing Declaration"]
    Allowlist --> Result
```

## Failure Modes

### Runtime Class Construction

**Symptom:** The ODS variable exists, but the element has no effective spacing.

**Cause:** The Tailwind class was assembled dynamically and was not found by the scanner.

**Resolution:** Write the complete arbitrary-value class literally in source.

### Approximate Token Substitution

**Symptom:** A spacing value is changed to a visually similar ODS token without a mapping entry.

**Cause:** The conversion table was treated as an approximation guide rather than an exact-match table.

**Resolution:** Preserve the original value and record it as an explicit untokenized exception, or change the design requirement to an exact mapped step.

### Duplicated Property Lists

**Symptom:** A scanner or test recognizes a different set of spacing properties from the module.

**Cause:** The consumer re-spelled the property list instead of reading `ODS_SPACING_PROPS`.

**Resolution:** Import and enumerate the runtime tuple.

### Token And Type Drift

**Symptom:** Tooling accepts a token that the runtime list does not contain, or vice versa.

**Cause:** A separate union or list was added outside the module.

**Resolution:** Derive types from the exported readonly tuples and extend the source tuple when the ODS vocabulary changes.

## Testing And Maintenance

The conversion table is expected to remain synchronized with `ods-responsive-tokens.css`. Changes to the ODS spacing scale should therefore be made as a coordinated update:

1. Update the ODS CSS token source.
2. Confirm the exact pixel values at every supported breakpoint.
3. Update `ODS_SPACING_TOKENS` if the token vocabulary changed.
4. Update `TAILWIND_STEP_TO_ODS_TOKEN` only for exact matches.
5. Update any allowlist or scanner fixtures that depend on the exported tuples or pattern.
6. Run the leaf's Vitest tests and the consuming application's styling checks.

Because the module is JSX-free, its tests and tooling can run in a plain Node or TSX environment without React rendering setup.

## Dependency And Ownership

| Item | Role |
| --- | --- |
| `@flamingo-stack/openframe-frontend-core` | Publishes the Utils Ods Spacing implementation |
| `openframe-oss-frontend` | Consumes the frontend-core artifact in the application |
| `ods-responsive-tokens.css` | Defines the responsive CSS values validated by the mapping tests |
| Tailwind scanner | Discovers literal arbitrary-value classes and emits CSS |
| Browser CSS engine | Resolves the ODS spacing custom properties at runtime |

The frontend-core artifact is consumed by this application at the pinned package URL recorded for the repository's dependency graph: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`.

## Summary

Utils Ods Spacing is a metadata and validation boundary for ODS spacing. Its three primary data exports describe the supported token vocabulary, covered CSS utility properties, and exact Tailwind-step conversions. The module's most important design constraint is deliberate non-generation: spacing classes must remain literal in scanned source so Tailwind can emit declarations that reference the ODS variables.
