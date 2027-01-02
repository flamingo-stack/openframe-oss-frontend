# Escape Regexp

The Escape Regexp module provides one small, server-safe utility for converting arbitrary text into a literal-safe fragment for JavaScript regular expressions. It is implemented in the OpenFrame Frontend Core library and is consumed at runtime by applications in OpenFrame OSS Frontend.

The utility is useful whenever user-controlled or dynamically constructed text must be inserted into `new RegExp(...)` without changing the meaning of the text. For example, a search value such as `(c)` or `a+b` should match those characters literally rather than act as a regular-expression expression.

## Module Scope

Escape Regexp is intentionally narrow:

- It accepts one string value.
- It escapes JavaScript regular-expression metacharacters.
- It returns a new string suitable for use as a literal pattern fragment.
- It has no runtime dependencies and does not require browser APIs.
- It does not create a `RegExp` object or select flags such as `i`, `g`, or `u`.

The implementation is part of the `@flamingo-stack/openframe-frontend-core` artifact supplied by the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/escape-regexp.ts).

## Architecture Overview

The module sits at the boundary between application text and JavaScript's regular-expression parser. Callers remain responsible for deciding when regular expressions are appropriate, while Escape Regexp protects the text fragment before pattern construction.

```mermaid
flowchart LR
    Caller["Frontend Caller"] --> Input["User Or Dynamic Text"]
    Input --> Escape["escapeRegExp"]
    Escape --> Fragment["Literal-Safe Pattern Fragment"]
    Fragment --> Pattern["new RegExp Pattern"]
    Pattern --> Match["Search Or Match Operation"]
    Core["OpenFrame Frontend Core Library"] --> Escape
    App["OpenFrame OSS Frontend Apps"] --> Caller
```

### Dependency Boundary

OpenFrame OSS Frontend consumes the utility from the OpenFrame OSS Library rather than defining a second local implementation. The relevant runtime relationship is:

```mermaid
flowchart TD
    Frontend["OpenFrame OSS Frontend"] --> Package["openframe-frontend-core Package"]
    Package --> Utility["Escape Regexp Utility"]
    Utility --> Runtime["JavaScript RegExp API"]
```

The utility itself does not depend on the NATS client, application state, network services, storage, or DOM APIs. Its only operation is a string replacement.

## Public API

### `escapeRegExp`

```typescript
function escapeRegExp(value: string): string
```

**Input**

- `value`: The text that should be treated literally inside a regular-expression pattern.

**Output**

A string in which every supported regular-expression metacharacter is prefixed with a backslash. Ordinary characters are preserved.

**Example**

```typescript
const query = "a+b (c)"
const pattern = new RegExp(escapeRegExp(query))

pattern.test("a+b (c)")
// true
```

Without escaping, the plus sign, parentheses, and other syntax-bearing characters could be interpreted as operators or grouping syntax instead of literal text.

## Processing Algorithm

The implementation uses a single `String.prototype.replace` call with a character-class regular expression:

```typescript
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
```

The replacement expression works in three stages:

1. The character class identifies regular-expression metacharacters.
2. The global flag finds every occurrence, not only the first one.
3. The replacement `\\$&` adds a backslash before the complete matched character, represented by `$&`.

The escaped character set includes:

| Character | Why It Is Escaped |
| --- | --- |
| `.` | Matches an arbitrary character in a pattern |
| `*` | Repetition quantifier |
| `+` | Repetition quantifier |
| `?` | Optionality or quantifier modifier |
| `^` | Start-of-input or start-of-line anchor |
| `$` | End-of-input or end-of-line anchor |
| `{` and `}` | Repetition bounds |
| `(` and `)` | Capturing or grouping parentheses |
| `|` | Alternation operator |
| `[` and `]` | Character-class delimiters |
| `\\` | Escape-character introducer |

### Data Flow

```mermaid
flowchart TD
    Start["Input String"] --> Scan["Scan For RegExp Metacharacters"]
    Scan --> Found{{"Character Matches Set?"}}
    Found -->|"Yes"| Prefix["Prefix Character With Backslash"]
    Found -->|"No"| Preserve["Preserve Character"]
    Prefix --> Continue["Continue Through Input"]
    Preserve --> Continue
    Continue --> Complete{{"Input Fully Scanned?"}}
    Complete -->|"No"| Scan
    Complete -->|"Yes"| Result["Return Escaped String"]
```

## Behavior Examples

The function preserves ordinary text and changes only syntax-bearing characters.

```typescript
escapeRegExp("status")
// "status"

escapeRegExp("a+b")
// "a\\+b"

escapeRegExp("(c)")
// "\\(c\\)"

escapeRegExp("[draft]\\\\final")
// "\\[draft\\]\\\\\\\\final"

escapeRegExp("")
// ""
```

When used as a complete pattern, the result matches the escaped text literally:

```typescript
const query = "price: $10.00"
const literalPattern = new RegExp(escapeRegExp(query))

literalPattern.test("price: $10.00")
// true
```

Escaping makes a fragment literal; it does not automatically constrain where a match occurs. If an exact full-string match is required, callers must add anchors deliberately around the escaped fragment:

```typescript
const exactPattern = new RegExp(`^${escapeRegExp(query)}$`)
```

## Component Interaction

Escape Regexp has no internal collaborators. Its interaction is between the caller, the utility, and the native regular-expression constructor.

```mermaid
sequenceDiagram
    participant Caller as Frontend Caller
    participant Utility as escapeRegExp
    participant Engine as RegExp Engine
    Caller->>Utility: Pass dynamic text
    Utility-->>Caller: Return escaped pattern fragment
    Caller->>Engine: Construct RegExp with fragment
    Engine-->>Caller: Provide compiled pattern
    Caller->>Engine: Test or search input
    Engine-->>Caller: Return match result
```

## Usage Guidance

### Use It For Literal Search Terms

Use Escape Regexp when a value comes from a search field, URL prefix, filter, or another dynamic source and should be matched as text rather than interpreted as regular-expression syntax.

```typescript
const searchTerm = getSearchTerm()
const searchPattern = new RegExp(escapeRegExp(searchTerm), "i")
```

The caller may still choose flags. Escape Regexp protects the pattern content; it does not determine case sensitivity or match scope.

### Preserve Intentional RegExp Syntax

Do not escape a pattern when the caller intentionally accepts regular-expression syntax. Escaping a pattern such as `^error\\s+` changes it into a literal search for those characters.

A useful boundary is:

- **Literal input:** escape it.
- **Trusted, intentionally authored pattern:** do not escape it.
- **Mixed pattern and input:** escape only the dynamic input fragment before concatenation.

```typescript
const prefix = "ticket:"
const pattern = new RegExp(`^${escapeRegExp(prefix)}\\s+\\d+$`)
```

### Avoid Double Escaping

Escape a value once at the point where it crosses into pattern construction. Escaping an already escaped value produces additional backslashes and can make matching incorrect.

## Safety And Limitations

Escape Regexp reduces accidental pattern interpretation and helps prevent a dynamic value from becoming regular-expression syntax. It does not provide all forms of regular-expression safety:

- It does not impose a maximum input length.
- It does not prevent expensive regular expressions created by surrounding caller-owned syntax.
- It does not replace timeouts, limits, or safe-engine controls for untrusted complete patterns.
- It does not sanitize HTML, URLs, SQL, shell commands, or any format other than a regular-expression pattern fragment.
- It does not add anchors, flags, grouping, or word-boundary behavior.

The implementation is server-safe because it uses only string operations and does not access browser globals.

## Complexity And Performance

For an input containing `n` UTF-16 code units, the operation performs one global replacement pass and returns a string proportional to the input size plus the number of escaped metacharacters. Its expected time and space characteristics are linear in the input length.

The function is appropriate for ordinary interactive search and filtering. Callers processing very large or frequently changing values should still avoid unnecessary pattern reconstruction and should consider the cost of the subsequent regular-expression operation.

## Testing Considerations

Tests for this module should verify both transformation and matching behavior:

1. Ordinary text is unchanged.
2. Every supported metacharacter is escaped.
3. Multiple occurrences are all escaped.
4. Backslashes are escaped correctly.
5. Empty strings return empty strings.
6. A constructed pattern matches the original special-character input literally.
7. Intentional caller-owned syntax remains outside the escaped fragment.

A compact table-driven test shape is:

```typescript
test.each([
  ["plain text", "plain text"],
  ["a+b", "a\\+b"],
  ["(c)", "\\(c\\)"],
  ["[draft]", "\\[draft\\]"],
])("escapes %s", (input, expected) => {
  expect(escapeRegExp(input)).toBe(expected)
})
```

Matching tests should include punctuation that commonly changes pattern meaning, such as `.`, `*`, `?`, `^`, `$`, `{}`, `[]`, `()`, `|`, and `\\`.

## Maintenance Notes

- Keep the utility dependency-free and synchronous.
- Preserve the `string` input and `string` output contract.
- Avoid changing the escaped character set without confirming JavaScript regular-expression semantics and updating tests.
- Keep literal escaping separate from pattern composition so callers can clearly distinguish trusted syntax from dynamic input.
- When changing the implementation, update the source documentation and its tests in the OpenFrame OSS Library, where this module is defined.

## Source Reference

The canonical implementation and its inline rationale are maintained in the OpenFrame OSS Library:

- [Escape Regexp source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/escape-regexp.ts)

This documentation describes the library utility as consumed by OpenFrame OSS Frontend; the frontend repository does not redefine the function locally.
