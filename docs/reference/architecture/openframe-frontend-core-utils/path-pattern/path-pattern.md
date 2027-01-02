# Path Pattern

The Path Pattern module provides small, pure functions for validating and matching pathname patterns. It is supplied by the `@flamingo-stack/openframe-frontend-core` library and is used by OpenFrame applications wherever a feature must apply to selected pages, such as an announcement that is hidden on specific paths.

The module treats each pattern as a regular expression matched against the entire pathname. It supports exact paths, regular-expression expressions, and lists of patterns without introducing application state, browser dependencies, or network calls.

## Purpose and Scope

Path Pattern centralizes three related concerns:

- **Validation**: determine whether a user-entered pattern is non-empty after trimming and can be compiled as a regular expression.
- **Single-pattern matching**: determine whether one pathname matches one complete pattern.
- **Collection matching**: determine whether a pathname matches at least one pattern in an optional list.

The implementation is intentionally narrow. It does not normalize pathnames, decode URL segments, add a leading slash, or interpret glob syntax independently of JavaScript regular-expression syntax.

## Architecture Overview

Path Pattern is a dependency-free utility layer in the shared frontend library. Consumers provide a pathname and either a single pattern or a list of patterns. The module compiles patterns into anchored regular expressions and returns boolean results.

```mermaid
flowchart LR
    Consumer["OpenFrame application"] --> Library["OpenFrame frontend core library"]
    Library --> PatternModule["Path Pattern module"]
    PatternModule --> Compiler["Anchored RegExp compiler"]
    PatternModule --> BooleanResult["Validation or match result"]
```

The source file is maintained in the OpenFrame OSS Library:

- [Path Pattern source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/path-pattern.ts)

## Component Relationships

The three exported functions form a simple two-level API. `isValidPathPattern` and `matchesPathPattern` both depend on the private compiler. `pathMatchesAny` delegates individual comparisons to `matchesPathPattern`.

```mermaid
flowchart TD
    Input["Pattern input"] --> Valid["isValidPathPattern"]
    Input --> Match["matchesPathPattern"]
    List["Pattern list"] --> Any["pathMatchesAny"]
    Any --> Match
    Valid --> Compile["compile"]
    Match --> Compile
    Compile --> Regex["Anchored regular expression"]
    Regex --> Result["Boolean result"]
```

### Private Compiler

`compile(pattern: string): RegExp | null` is the shared implementation primitive. It wraps the supplied pattern in a non-capturing group and anchors it at both ends:

```typescript
new RegExp(`^(?:${pattern})$`)
```

If the JavaScript regular-expression constructor throws, the compiler returns `null` instead of allowing invalid user input to escape as an exception.

The anchors make matching whole-path based rather than substring based. Consequently, `/blog` matches `/blog` but not `/blog/post`.

### `isValidPathPattern`

`isValidPathPattern(pattern: string): boolean` performs two checks:

1. The trimmed pattern must contain at least one character.
2. The trimmed pattern must compile successfully as a regular expression.

It returns `false` for blank input and malformed expressions. The function is suitable for form validation before a pattern is persisted.

### `matchesPathPattern`

`matchesPathPattern(pathname: string, pattern: string): boolean` trims the pattern, compiles it, and tests the supplied pathname. A compilation failure results in `false` rather than an exception.

Only the pattern is trimmed. The pathname is tested as supplied, so callers should provide the canonical pathname representation they intend to match.

### `pathMatchesAny`

`pathMatchesAny(pathname: string, patterns: readonly string[] | null | undefined): boolean` returns `true` when at least one list entry matches. It treats `null` and `undefined` as an empty list and uses `Array.prototype.some`, so evaluation stops after the first successful match.

## Pattern Semantics

A Path Pattern is a JavaScript regular-expression source string applied to the whole pathname.

| Pattern | Matching behavior |
| --- | --- |
| `/` | Matches the home pathname `/` only. |
| `/blog` | Matches `/blog` only, not `/blog/post`. |
| `/blog/.*` | Matches `/blog/` and deeper paths below it. |
| `/(pricing\|trial)` | Matches `/pricing` or `/trial`. |
| `^/docs/` | Still receives the module's outer anchors; the caller's expression remains part of the pattern. |

A plain path is therefore an exact pattern, while regular-expression operators can express alternatives or descendants. The module does not convert `*` into a glob wildcard. For example, `/blog/*` is interpreted according to JavaScript regular-expression rules, not shell-glob rules.

```mermaid
flowchart TD
    Pathname["Incoming pathname"] --> Candidate["Candidate pattern"]
    Candidate --> Trim["Trim pattern"]
    Trim --> CompileStep["Compile with start and end anchors"]
    CompileStep --> Compiles{{"Compiles successfully?"}}
    Compiles -->|"No"| NoMatch["Return false"]
    Compiles -->|"Yes"| Test["Test complete pathname"]
    Test --> MatchResult["Return test result"]
```

## Data Flow

The normal matching flow is synchronous and side-effect free:

1. A consumer supplies a pathname and pattern.
2. The pattern is trimmed.
3. The compiler wraps the pattern with `^(?:` and `)$`.
4. JavaScript attempts to construct a `RegExp`.
5. Invalid expressions become a `null` compilation result.
6. Valid expressions test the original pathname.
7. The function returns a boolean.

For a pattern list, `pathMatchesAny` repeats this flow until a match is found or the list is exhausted.

```mermaid
sequenceDiagram
    participant Consumer as Consumer
    participant Any as pathMatchesAny
    participant Match as matchesPathPattern
    participant Compiler as compile
    Consumer->>Any: pathname and pattern list
    Any->>Match: Test one pattern
    Match->>Compiler: Compile trimmed pattern
    Compiler-->>Match: RegExp or null
    Match-->>Any: Boolean result
    Any-->>Consumer: True on first match, otherwise false
```

## API Reference

### `isValidPathPattern`

```typescript
function isValidPathPattern(pattern: string): boolean
```

Returns `true` only when `pattern.trim()` is non-empty and compiles as a JavaScript regular expression.

Use this function at input boundaries, such as an administrative form, to reject values that would never produce a useful stored pattern.

### `matchesPathPattern`

```typescript
function matchesPathPattern(pathname: string, pattern: string): boolean
```

Returns whether the complete `pathname` matches the trimmed `pattern`. Invalid expressions and expressions that do not match return `false`.

### `pathMatchesAny`

```typescript
function pathMatchesAny(
  pathname: string,
  patterns: readonly string[] | null | undefined,
): boolean
```

Returns whether `pathname` matches at least one pattern. A missing or null list behaves like an empty list and returns `false`.

The `readonly` list type allows callers to pass immutable arrays and tuples without copying them.

## Validation and Matching Behavior

### Invalid Expressions

The compiler catches errors thrown by `RegExp`, including malformed character classes, groups, or escape sequences. Matching functions fail closed: they return `false` for a pattern that cannot compile.

Validation and matching have deliberately different treatment of blank patterns:

- `isValidPathPattern` rejects a blank or whitespace-only pattern.
- `matchesPathPattern` trims the pattern and attempts the match. Consumers should validate patterns before saving them so blank expressions do not enter persisted configuration.

### Whole-Path Matching

The compiler adds both start and end anchors outside the caller's expression. This prevents an otherwise valid expression from matching only a substring of a pathname.

For example:

```typescript
matchesPathPattern('/blog', '/blog');
// true

matchesPathPattern('/blog/post', '/blog');
// false

matchesPathPattern('/blog/post', '/blog/.*');
// true
```

### First-Match Evaluation

`pathMatchesAny` uses `some`, which provides short-circuit behavior. Once a pattern returns `true`, later patterns are not compiled or tested. This preserves the expected any-match semantics and avoids unnecessary work for longer lists.

## Typical Integration Flow

A page-level feature can validate patterns when configuration is edited and evaluate them when the page renders:

```mermaid
flowchart TD
    AdminInput["Administrator enters patterns"] --> Validate["isValidPathPattern"]
    Validate --> ValidInput{{"Every pattern valid?"}}
    ValidInput -->|"No"| ShowError["Show validation error"]
    ValidInput -->|"Yes"| SaveConfig["Save page configuration"]
    SaveConfig --> RenderPage["Render current pathname"]
    RenderPage --> Evaluate["pathMatchesAny"]
    Evaluate --> Suppress{{"Any pattern matches?"}}
    Suppress -->|"Yes"| HideFeature["Suppress feature"]
    Suppress -->|"No"| ShowFeature["Show feature"]
```

The module itself does not perform persistence or rendering. Those responsibilities remain with the consuming application.

## Operational Considerations

- **Input contract**: Pass pathname strings in the same form used by the consuming router or page system. The module does not normalize trailing slashes or query strings.
- **Regular-expression safety**: Patterns are executable regular expressions. Administrative interfaces should explain that syntax and may want additional policy checks if patterns are user-generated at scale.
- **Failure mode**: Invalid patterns do not throw during validation or matching. They are reported as invalid by `isValidPathPattern` and treated as non-matching by the matching functions.
- **Performance**: Each match operation compiles its pattern. For ordinary page configuration lists this keeps the utility simple; callers with very large, repeatedly evaluated lists should manage their own validated or precompiled strategy rather than changing the module's public contract.
- **No side effects**: The functions do not mutate the pathname, pattern list, or shared state, making them straightforward to use in render logic and unit tests.

## Testing Strategy

Tests for consumers of Path Pattern should cover both syntax and boundary behavior:

- exact home and non-home paths;
- exact path matching versus descendant paths;
- regular-expression alternatives;
- descendant expressions such as `/blog/.*`;
- malformed expressions;
- blank and whitespace-only validation input;
- null and undefined pattern lists;
- empty lists;
- first-match success and no-match cases;
- preservation of the supplied pathname, including trailing-slash behavior.

A useful test matrix distinguishes validation from matching, because validation rejects blank input while matching is designed primarily as a safe boolean operation over any supplied pattern.

## Summary

Path Pattern is a small shared utility with a clear contract: validate regular-expression path patterns, match one complete pathname, or test a pathname against any configured pattern. Its anchored compilation, caught regular-expression failures, trimming behavior, and short-circuit list matching provide predictable building blocks for page-scoped frontend behavior without coupling the module to routing, storage, or UI concerns.
