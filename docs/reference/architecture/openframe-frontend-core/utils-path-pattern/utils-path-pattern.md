# Utils Path Pattern

The Utils Path Pattern module provides the shared pathname-matching primitives used when a feature applies to selected pages. It treats each configured value as a regular-expression pattern matched against the entire pathname, rather than as a prefix or substring. The module is supplied by the OpenFrame Frontend Core library and is consumed by this repository's web application.

Source implementation: [OpenFrame Frontend Core path-pattern.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/path-pattern.ts)

## Purpose and Scope

The Utils Path Pattern module centralizes three related concerns:

- Validating that a configured pattern is non-empty and can be compiled as a regular expression.
- Matching one pathname against one whole-path pattern.
- Checking whether a pathname matches at least one pattern in an optional list.

A typical consumer is an administrative setting such as an announcement's hidden-on list. The same abstraction can be used for any page-scoped behavior that needs exact paths, grouped alternatives, or regular-expression wildcards.

The module is intentionally small and stateless. It does not know about routes, navigation, authentication, announcements, or persistence. Callers own the meaning of a match and the storage of the pattern strings.

## Architecture Overview

The module is a utility layer in the shared frontend library. Application features provide a pathname and configuration, while the utility compiles and evaluates the configured expression.

```mermaid
flowchart LR
    Feature["Page-scoped feature"] --> Config["Configured path patterns"]
    Config --> Utility["Utils Path Pattern"]
    Utility --> Validation["Pattern validation"]
    Utility --> SingleMatch["Single pathname match"]
    Utility --> AnyMatch["Any-pattern match"]
    SingleMatch --> Decision["Feature visibility or applicability"]
    AnyMatch --> Decision
```

## Public Components

### `isValidPathPattern`

`isValidPathPattern(pattern: string): boolean` reports whether a value is suitable for saving as a path pattern.

Its behavior is:

1. Remove leading and trailing whitespace with `trim()`.
2. Reject the value if the trimmed result is empty.
3. Attempt to compile the trimmed value as a regular expression.
4. Return `true` only when compilation succeeds.

This function checks syntax and presence, not whether the pattern matches a particular route. A syntactically valid pattern may still match no currently known page.

### `matchesPathPattern`

`matchesPathPattern(pathname: string, pattern: string): boolean` tests one pathname against one pattern.

The pattern is trimmed before compilation. Compilation wraps the expression in a non-capturing group and anchors it at both ends, effectively evaluating:

```typescript
new RegExp(`^(?:${trimmedPattern})$`)
```

If compilation fails, the function returns `false` instead of throwing. The pathname itself is passed to `RegExp.test` without trimming or normalization, so callers should provide the pathname in the canonical form they intend to match.

### `pathMatchesAny`

`pathMatchesAny(pathname: string, patterns: readonly string[] | null | undefined): boolean` returns `true` when at least one configured pattern matches.

It normalizes a missing list to an empty list and uses `Array.prototype.some`. Therefore, `null`, `undefined`, and an empty array all produce `false`. Evaluation stops as soon as a matching pattern is found.

## Pattern Semantics

Patterns are regular expressions applied to the complete pathname. The anchors added by the module prevent partial matches.

| Pattern | Matches | Does Not Match |
| --- | --- | --- |
| `/` | `/` | `/home` |
| `/blog` | `/blog` | `/blog/post` |
| `/blog/.*` | `/blog`, `/blog/post`, and deeper blog paths | `/blogs` |
| `/(pricing\|trial)` | `/pricing` and `/trial` | `/pricing/details` |
| `.*` | Any pathname, including `/` | Nothing, unless the input is not a pathname string |

A plain path behaves as an exact regular-expression pattern when it contains no regular-expression metacharacters. Characters such as `.`, `*`, `+`, `?`, `(`, `)`, `[`, `]`, `|`, `^`, and `$` retain their regular-expression meaning. Callers that need literal matching for arbitrary user-entered paths must escape those characters before passing the value to this module.

The module does not automatically add a leading slash, remove a trailing slash, decode URL components, remove query strings, or normalize duplicate slashes. Those decisions belong to the caller that supplies `pathname`.

## Validation and Matching Flow

Validation is intended for the write path, while matching is intended for the read or render path. Both use the same compilation rules, which keeps saved-pattern validation aligned with runtime behavior.

```mermaid
flowchart TD
    Input["Pattern input"] --> Trim["Trim pattern whitespace"]
    Trim --> Empty{"Empty after trim?"}
    Empty -->|"Yes"| Invalid["Invalid pattern"]
    Empty -->|"No"| Compile["Compile anchored regular expression"]
    Compile --> Syntax{"Compilation succeeds?"}
    Syntax -->|"No"| Invalid
    Syntax -->|"Yes"| Valid["Valid pattern"]
    Valid --> Runtime["Evaluate pathname"]
    Runtime --> Whole["Require whole pathname match"]
    Whole --> Result["Return boolean result"]
```

## Component Interaction

`pathMatchesAny` is the collection-level façade. It delegates each individual check to `matchesPathPattern`, so invalid entries are safely treated as non-matches and do not prevent later entries from being evaluated.

```mermaid
sequenceDiagram
    participant Feature as Page feature
    participant Any as pathMatchesAny
    participant Match as matchesPathPattern
    participant Compiler as Pattern compiler
    Feature->>Any: pathname and pattern list
    Any->>Match: evaluate next pattern
    Match->>Compiler: trim and compile pattern
    Compiler-->>Match: regular expression or null
    Match-->>Any: true or false
    Any-->>Feature: first match result or false
```

## Runtime Behavior

### Valid Patterns

A valid pattern is compiled on every call to `matchesPathPattern`. The compiled expression is anchored and tested against the supplied pathname. This means `/tickets` and `/tickets/123` are distinct matches unless the pattern explicitly allows the additional path segment.

### Invalid Patterns

An invalid regular expression never escapes the utility as an exception:

- `isValidPathPattern` returns `false`.
- `matchesPathPattern` returns `false`.
- `pathMatchesAny` ignores the invalid entry and continues checking the remaining entries.

This fail-closed behavior is appropriate for configuration-driven visibility rules: a malformed pattern does not accidentally enable a feature on a page.

### Whitespace

Pattern whitespace at the beginning and end is ignored by all public operations. Whitespace inside the expression remains meaningful. Pathname whitespace is not removed, so a pathname containing unexpected whitespace will not match unless the expression accounts for it.

## Usage Examples

The following examples illustrate the public API without coupling it to a particular feature.

```typescript
import {
  isValidPathPattern,
  matchesPathPattern,
  pathMatchesAny,
} from '@flamingo-stack/openframe-frontend-core'

isValidPathPattern('/blog/.*')
// true

matchesPathPattern('/blog/updates', '/blog/.*')
// true

matchesPathPattern('/blog/updates', '/blog')
// false: the match must cover the whole pathname

pathMatchesAny('/pricing', ['/home', '/(pricing|trial)'])
// true

pathMatchesAny('/settings', null)
// false
```

When patterns originate from an editable form, validate before saving and use the matching functions when applying the setting:

```typescript
const pattern = formValue.trim()

if (!isValidPathPattern(pattern)) {
  throw new Error('Enter a non-empty, valid path pattern.')
}

const hidden = pathMatchesAny(currentPathname, savedPatterns)
```

The error-handling policy in the example is application-specific. The utility itself does not throw for malformed patterns.

## Integration Guidance

### Configuration Boundaries

Validate patterns at the boundary where users or administrators create or update configuration. Runtime matching should still use `matchesPathPattern` or `pathMatchesAny`, because configuration may come from older data, imports, or another client.

### Literal Paths

Use a literal path directly only when its characters are intended to be interpreted literally. For arbitrary paths supplied by users, escape regular-expression metacharacters before constructing a pattern. Do not assume that a value named `path` is automatically treated as a literal string.

### Whole-Path Expectations

Document whether a feature expects exact pages or descendants. Use an exact pattern such as `/blog` for one page and an explicit expression such as `/blog/.*` for descendants. Avoid implementing a second prefix-matching convention in the feature layer.

### Path Normalization

Normalize the pathname and pattern policy at the application boundary if the product treats trailing slashes, encoded characters, or query strings as equivalent. This module deliberately performs no such normalization.

### Pattern Lists

Use `pathMatchesAny` for optional configuration lists instead of duplicating null checks and loops in feature code. Keep list ordering meaningful only if the caller later adds precedence behavior; this module returns a boolean and does not expose which pattern matched.

## Performance and Safety Considerations

The implementation compiles a new `RegExp` for each individual match. This is suitable for ordinary administrative lists, but callers evaluating large lists repeatedly during rendering should avoid unnecessary calls or provide a higher-level memoization strategy where appropriate.

Patterns are regular expressions, so trusted configuration is preferable. If untrusted users can author patterns, impose product-level limits on pattern length and list size and consider restricting the accepted syntax. The utility catches compilation errors, but it does not protect callers from the runtime cost of pathological regular expressions.

## Testing Considerations

Tests for consumers should cover both the utility contract and the feature's interpretation of the result. Important cases include:

- A blank or whitespace-only pattern is invalid.
- A malformed expression is invalid and never throws during matching.
- Exact matching does not match a longer descendant path.
- Wildcard and alternation expressions match the intended whole paths.
- Leading and trailing pattern whitespace is ignored.
- Pathname whitespace and other normalization differences are not silently changed.
- `pathMatchesAny` returns `false` for `null`, `undefined`, and empty lists.
- An invalid entry does not prevent a later valid entry from matching.
- A list containing one matching entry returns `true`.

## Role in the Frontend System

The Utils Path Pattern module is a low-level shared dependency of page-scoped behavior. It sits below feature configuration and presentation code, providing a consistent interpretation of route applicability across the application. Because the implementation is part of the published `@flamingo-stack/openframe-frontend-core` artifact, applications consume the behavior from the library rather than reimplementing regular-expression anchoring or invalid-pattern handling locally.

## Summary

The Utils Path Pattern module offers a small, fail-closed API for whole-path regular-expression matching:

- `isValidPathPattern` validates non-empty compilable patterns.
- `matchesPathPattern` evaluates one trimmed pattern against one complete pathname.
- `pathMatchesAny` evaluates an optional list and returns whether any entry matches.

Its most important contract is whole-path matching. Prefix behavior, pathname normalization, literal escaping, and configuration persistence remain responsibilities of the calling feature.
