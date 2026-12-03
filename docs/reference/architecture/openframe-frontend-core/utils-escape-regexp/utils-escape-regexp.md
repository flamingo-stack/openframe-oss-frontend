# Utils Escape Regexp

The Utils Escape Regexp module provides one small, dependency-free helper for converting arbitrary text into a literal-safe regular-expression fragment. It prevents user-provided search text, URL prefixes, and other runtime values from being interpreted as regular-expression syntax when they are interpolated into `new RegExp(...)`.

The implementation is supplied by the OpenFrame Frontend Core library and is used by this repository's web applications. The module contains one exported function and has no child modules.

## Module At a Glance

| Item | Details |
| --- | --- |
| Display name | Utils Escape Regexp |
| Implementation | `src/utils/escape-regexp.ts` |
| Export | `escapeRegExp` |
| Input | A string containing arbitrary text |
| Output | A string with RegExp metacharacters escaped |
| Dependencies | None in the implementation |
| Runtime safety | Server-safe and browser-safe |
| Owning library | `@flamingo-stack/openframe-frontend-core` |

## Purpose And Scope

Regular expressions give special meaning to characters such as `.`, `*`, `+`, `?`, `(`, and `|`. That behavior is useful when a caller intentionally builds a pattern, but it is unsafe or surprising when the caller wants to search for text literally.

`escapeRegExp` establishes the boundary between literal input and regular-expression syntax:

- Callers provide a string that must be matched as text.
- The helper escapes every supported RegExp metacharacter.
- The escaped result can be embedded in a larger pattern or passed directly to `new RegExp(...)`.
- Ordinary characters and whitespace remain unchanged.

The helper does not create a `RegExp` object, perform a match, validate a query, or add flags. Those responsibilities remain with the calling module.

## Architecture Overview

Utils Escape Regexp is a leaf utility in the shared OpenFrame Frontend Core library. The application supplies input and chooses how to use the escaped fragment; the helper performs only the transformation.

```mermaid
flowchart LR
    App["Web Application"] --> Core["OpenFrame Frontend Core"]
    Core --> Utility["Utils Escape Regexp"]
    Utility --> Result["Escaped RegExp Fragment"]
    App --> Consumer["RegExp Consumer"]
    Result --> Consumer
```

The utility has no application state, network access, storage access, framework dependency, or configuration. Its output is deterministic for a given input string.

## Core Component

### `escapeRegExp`

**Signature**

```typescript
export function escapeRegExp(value: string): string
```

**Behavior**

The function calls `String.prototype.replace` with a character class that recognizes the following RegExp metacharacters:

| Character | Why It Is Escaped |
| --- | --- |
| `.` | Matches an arbitrary character |
| `*` | Repeats the preceding expression zero or more times |
| `+` | Repeats the preceding expression one or more times |
| `?` | Makes a term optional or changes quantifier behavior |
| `^` | Anchors a match at the beginning of a string or line |
| `$` | Anchors a match at the end of a string or line |
| `{` and `}` | Define repetition bounds |
| `(` and `)` | Define capturing or grouping expressions |
| `|` | Defines alternation |
| `[` and `]` | Define a character class |
| `\\` | Introduces escapes and special sequences |

Each matched character is replaced with a backslash followed by the original character. The replacement expression `\\$&` preserves the matched character while prefixing it with an escape character.

## Transformation Flow

The operation is synchronous and has no observable side effects.

```mermaid
flowchart TD
    Input["Input string"] --> Scan["Scan for RegExp metacharacters"]
    Scan --> Decision{{"Character is special?"}}
    Decision -->|"Yes"| Escape["Prefix character with backslash"]
    Decision -->|"No"| Preserve["Preserve character"]
    Escape --> Output["Escaped string"]
    Preserve --> Output
```

Conceptually, the transformation can be represented as:

```text
literal character -> unchanged
RegExp metacharacter -> backslash plus character
```

## Matching And Composition

The escaped value is intended to be composed into a pattern selected by the caller. A typical flow is:

```mermaid
sequenceDiagram
    participant Caller as "Calling Module"
    participant Helper as "escapeRegExp"
    participant Engine as "RegExp Engine"
    Caller->>Helper: "Provide literal text"
    Helper-->>Caller: "Return escaped fragment"
    Caller->>Engine: "Construct pattern with escaped fragment"
    Engine-->>Caller: "Match literal text"
```

For example, a caller can safely construct a case-insensitive search pattern:

```typescript
const query = "a+b (c)";
const pattern = new RegExp(escapeRegExp(query), "i");

pattern.test("A+B (C)"); // true
pattern.test("aaaa"); // false
```

Without escaping, `a+b (c)` would be interpreted as a pattern containing a quantifier, grouping, and literal-looking syntax rather than as the exact search text.

## Input And Output Contract

### Accepted Input

The function accepts any JavaScript string, including:

- Empty strings.
- Strings containing punctuation.
- Strings containing brackets, braces, parentheses, or backslashes.
- URLs and URL prefixes.
- User-entered search terms.
- Text containing Unicode characters or whitespace.

### Output Guarantees

For every input string:

1. Every RegExp metacharacter recognized by the implementation is prefixed with a backslash.
2. Non-metacharacters retain their original order and value.
3. The output is a string, including when the input is empty.
4. The function does not mutate the input value.
5. The result can be used as a literal fragment inside a regular-expression pattern.

The helper does not guarantee that a larger pattern assembled by the caller is valid. Anchors, flags, lookarounds, alternation outside the escaped fragment, and other surrounding syntax remain the caller's responsibility.

## Examples

### Literal Search Text

```typescript
const searchText = "status: open (urgent)";
const literal = escapeRegExp(searchText);
const matcher = new RegExp(literal);

matcher.test("status: open (urgent)"); // true
```

### URL Prefix Matching

```typescript
const prefix = "https://example.test/path?x=1";
const matcher = new RegExp(`^${escapeRegExp(prefix)}`);

matcher.test("https://example.test/path?x=1/item"); // true
```

The `?` in the URL is treated as a literal question mark rather than as a regular-expression quantifier.

### Empty Input

```typescript
const matcher = new RegExp(escapeRegExp(""));

matcher.test("any text"); // true, because the empty pattern matches at a position
```

This behavior comes from the JavaScript RegExp engine, not from special handling in Utils Escape Regexp. Callers that interpret an empty search query differently should check for it before constructing a pattern.

## Error And Edge-Case Behavior

Utils Escape Regexp deliberately has a narrow contract:

- **Empty string:** Returns an empty string.
- **Already escaped text:** Escapes the existing backslash again. The function does not attempt to detect or normalize prior escaping.
- **Repeated metacharacters:** Escapes each occurrence independently.
- **Backslashes:** Escapes them so they remain literal when the fragment is parsed by the RegExp engine.
- **Invalid JavaScript input:** A non-string value does not satisfy the TypeScript contract and may fail at runtime because the implementation calls `.replace` on the value. Callers should normalize external data before calling the helper.
- **Replacement semantics:** The helper returns an escaped fragment only; it does not wrap the result with anchors or flags.

## Performance Characteristics

The implementation performs one linear string replacement. For an input of length `n`, the expected work is O(`n`) and the returned string requires space proportional to the input plus any inserted backslashes. There is no cache, recursion, I/O, or shared mutable state.

Because the helper is synchronous and deterministic, it is suitable for rendering, filtering, validation-adjacent formatting, and server-side code, provided that callers still apply appropriate limits to untrusted input and to the complete regular expression they construct.

## Security Considerations

Escaping protects the meaning of a value when it is inserted into a regular-expression pattern. It does not by itself address all regular-expression risks:

- A caller can still create an expensive pattern around the escaped fragment.
- Very large inputs can still consume memory and processing time.
- A caller can still pass unsafe or unintended flags.
- Escaping does not sanitize HTML, URLs, SQL, shell input, or other languages.
- Escaping does not replace authorization or input validation.

Use this helper specifically for the boundary between literal text and JavaScript regular-expression syntax.

## Testing Guidance

Tests for this module should verify both preservation and escaping behavior. A focused test set should include:

- A plain alphanumeric string that remains unchanged.
- An empty string.
- A string containing every supported metacharacter.
- A URL containing query punctuation.
- A string containing a backslash.
- A repeated metacharacter sequence.
- A constructed `RegExp` that matches the original literal text but not an unintended regex interpretation.

A useful invariant is that matching the escaped fragment as a pattern should behave like matching the original input literally for the tested strings.

## Integration And Ownership

The implementation is defined in the OpenFrame Frontend Core library rather than in this application repository. The source file is available at [OpenFrame Frontend Core `escape-regexp.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/escape-regexp.ts).

The consumed artifact is `@flamingo-stack/openframe-frontend-core`, pinned for this repository through the package preview reference recorded in the repository ecosystem metadata. Changes to the implementation should therefore be reviewed as library changes and validated against all consumers that compose the returned fragment into regular expressions.

## Maintenance Notes

When changing this utility:

1. Preserve the string-only contract unless all callers are deliberately migrated.
2. Keep the implementation free of browser-only APIs so server-side callers remain supported.
3. Add regression tests for any new syntax or behavior.
4. Avoid adding pattern construction, flags, matching, or input-policy concerns to this helper.
5. Recheck callers that depend on exact escaping output, especially code that composes anchors or larger patterns.
