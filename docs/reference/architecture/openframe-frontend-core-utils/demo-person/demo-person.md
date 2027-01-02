# Demo Person

The Demo Person module provides the shared copy rules for naming a person in product demonstrations. It converts a demo person's role and business into concise display text and sentence-friendly phrases while preserving the original person name.

The module is a small, pure utility from the `@flamingo-stack/openframe-frontend-core` artifact. It is used by applications in this repository through the OpenFrame frontend core library and has no browser, network, storage, or rendering dependency.

## Purpose And Scope

Demo content may show the same person in several contexts:

- A subtitle beneath a person's name, such as `Office manager, winery`.
- An inline sentence, such as `Nora Quill, office manager`.

The Demo Person module centralizes the capitalization and omission rules for those contexts. It does not create people, validate person records, resolve avatars, or decide whether a person is staff. Those concerns belong to the surrounding demo and chat components.

## Architecture Overview

The module sits at the boundary between demo-conversation data and presentation copy. Its only input contract is `DemoConversationPerson`, supplied by the frontend core types. Its outputs are strings intended for UI labels or prose.

```mermaid
flowchart LR
    PersonData["DemoConversationPerson"] --> About["demoPersonAbout"]
    PersonData --> Sentence["demoPersonInSentence"]
    About --> AboutText["Subtitle copy"]
    Sentence --> SentenceText["Inline sentence copy"]
    AboutText --> DemoUi["Demo or chat UI"]
    SentenceText --> DemoUi
```

The utility is deliberately independent of React and server APIs. That makes the same formatting behavior available to server-rendered content, client components, tests, and scripted demo flows.

## Input Contract

The functions consume the following fields from `DemoConversationPerson`:

| Field | Type | Used By | Meaning |
| --- | --- | --- | --- |
| `name` | `string` | `demoPersonInSentence` | The person's display name. |
| `role` | `string \| null \| undefined` | Both functions | The person's role, such as `Office manager` or `IT lead`. |
| `business` | `string \| null \| undefined` | `demoPersonAbout` | The kind of business, such as `Winery`; it is not the business name. |
| `avatarUrl` | `string \| null \| undefined` | Neither function | Optional visual identity data, ignored by this module. |
| `staff` | `boolean \| undefined` | Neither function | Whether the person supports the computers rather than uses one, ignored by this module. |

`demoPersonAbout` intentionally accepts only the non-name fields with `Omit<DemoConversationPerson, 'name'>`. The name is not needed for a subtitle. `demoPersonInSentence` accepts the complete person object because it must retain `name`.

## Public API

### `demoPersonAbout`

```typescript
function demoPersonAbout(
  person: Omit<DemoConversationPerson, 'name'>,
): string | undefined
```

Returns the subtitle-style description of a person:

1. If `role` is absent or falsy, return `business` when it is non-nullish.
2. If `role` is present and `business` is absent or falsy, return `role` unchanged.
3. If both are present, return `role`, followed by a comma and a sentence-normalized `business`.
4. If neither value is available, return `undefined`.

Examples:

| Role | Business | Result |
| --- | --- | --- |
| `Office manager` | `Winery` | `Office manager, winery` |
| `Office manager` | `undefined` | `Office manager` |
| `undefined` | `Winery` | `Winery` |
| `null` | `Winery` | `Winery` |
| `undefined` | `undefined` | `undefined` |

The fallback uses the nullish-coalescing behavior of the implementation. Consequently, a deliberately supplied empty business string is returned as an empty string when no role is present rather than being converted to `undefined`.

### `demoPersonInSentence`

```typescript
function demoPersonInSentence(person: DemoConversationPerson): string
```

Returns the person's name and, when available, a sentence-normalized role:

- With a role: `name, role`.
- Without a role: `name`.

Examples:

| Name | Role | Result |
| --- | --- | --- |
| `Nora Quill` | `Office manager` | `Nora Quill, office manager` |
| `Nora Quill` | `IT lead` | `Nora Quill, IT lead` |
| `Nora Quill` | `undefined` | `Nora Quill` |
| `Nora Quill` | `null` | `Nora Quill` |

The business is intentionally not included in this sentence-oriented function. Its purpose is to identify the person and role, not to generate a full biography.

## Capitalization Behavior

Both public functions use the internal `inSentence` helper for text that follows a person's name or a role. The helper checks whether the value starts with an uppercase ASCII letter followed by a lowercase ASCII letter. When it does, only the first character is lowercased.

```typescript
const inSentence = (words: string): string =>
  /^[A-Z][a-z]/.test(words)
    ? words.charAt(0).toLowerCase() + words.slice(1)
    : words
```

This produces sentence-friendly copy without changing acronyms or already-lowercase phrases:

| Input | Output | Reason |
| --- | --- | --- |
| `Winery` | `winery` | Starts with an uppercase letter followed by lowercase text. |
| `Office manager` | `office manager` | The initial capital is lowered. |
| `IT lead` | `IT lead` | The second character is not lowercase, so the value is preserved. |
| `office manager` | `office manager` | Already sentence-friendly. |
| `123 Support` | `123 Support` | Does not match the capitalization pattern. |

The helper is intentionally conservative. It does not title-case, trim, rewrite punctuation, normalize Unicode capitalization, or alter characters after the first one.

## Processing Flow

```mermaid
flowchart TD
    Start["Receive person data"] --> HasRole{{"Role is present?"}}
    HasRole -->|"Yes"| NormalizeRole["Normalize role for a sentence"]
    HasRole -->|"No"| HasBusiness{{"Business is available?"}}
    NormalizeRole --> AboutOrSentence{{"Which formatter is called?"}}
    AboutOrSentence -->|"About"| HasBusinessWithRole{{"Business is present?"}}
    AboutOrSentence -->|"In sentence"| JoinName["Join name and normalized role"]
    HasBusinessWithRole -->|"Yes"| NormalizeBusiness["Normalize business"]
    HasBusinessWithRole -->|"No"| ReturnRole["Return role"]
    NormalizeBusiness --> JoinAbout["Join role and business with a comma"]
    HasBusiness -->|"Yes"| ReturnBusiness["Return business"]
    HasBusiness -->|"No"| ReturnUndefined["Return undefined"]
    JoinName --> End["Return display text"]
    JoinAbout --> End
    ReturnRole --> End
    ReturnBusiness --> End
    ReturnUndefined --> End
```

The decision about whether a value is present follows JavaScript truthiness for `role` and `business` in the main branches. `null` and `undefined` are therefore omitted, while other falsy values are also treated as absent. The `business` fallback in the no-role branch uses nullish coalescing, as described above.

## Component Interaction

The module is a formatting leaf: it consumes a typed value and emits copy. It does not call other runtime services or mutate its input.

```mermaid
sequenceDiagram
    participant Caller as "Demo caller"
    participant Formatter as "Demo Person formatter"
    participant Helper as "Sentence normalizer"
    participant View as "Demo view"
    Caller->>Formatter: Provide person fields
    Formatter->>Helper: Normalize role or business when needed
    Helper-->>Formatter: Return adjusted copy
    Formatter-->>Caller: Return string or undefined
    Caller->>View: Render returned copy
```

A caller can use the two functions independently. For example, a card can use `demoPersonAbout` for the line under a name, while a conversational script can use `demoPersonInSentence` in prose. Neither function requires the other to run first.

## Data And Side Effects

The module has the following operational characteristics:

- **Pure:** The result depends only on the supplied fields.
- **Deterministic:** The same input produces the same output.
- **Non-mutating:** The person object and its string fields are not changed.
- **Server-safe:** The implementation uses no DOM, browser globals, network calls, timers, or storage.
- **Small output surface:** It returns only a string or, for `demoPersonAbout`, `undefined`.
- **No identity resolution:** `avatarUrl`, `staff`, and any external person identifier are not inspected.

These properties make the functions suitable for rendering during server-side generation as well as in browser components.

## Usage Guidance

Use `demoPersonAbout` when the surrounding UI needs a compact descriptive line. Use `demoPersonInSentence` when the person's name starts a sentence or appears inline with their role.

```typescript
const person: DemoConversationPerson = {
  name: 'Nora Quill',
  role: 'Office manager',
  business: 'Winery',
}

const about = demoPersonAbout(person)
// "Office manager, winery"

const sentence = demoPersonInSentence(person)
// "Nora Quill, office manager"
```

Keep the source values semantically meaningful:

- Store a role as a role, not as a preformatted phrase with a comma.
- Store the business category rather than a business name when using `business`.
- Do not pre-lowercase values merely to satisfy this module; the helper handles the intended initial capitalization pattern.
- Treat `undefined` from `demoPersonAbout` as an instruction to omit the subtitle rather than render a placeholder.

## Edge Cases And Maintenance Notes

- A missing role does not prevent `demoPersonAbout` from returning the business.
- A missing business does not prevent `demoPersonAbout` from returning the role.
- `demoPersonInSentence` always returns `name`, even when `role` is absent.
- Acronym-style values such as `IT lead` remain unchanged because lowercasing their first character would damage the intended capitalization.
- The normalization rule is ASCII-oriented. Names, roles, or business labels beginning with non-ASCII uppercase characters do not match the helper's regular expression and are returned unchanged.
- Formatting is not trimming. Leading whitespace, trailing whitespace, and internal punctuation supplied by callers remain part of the output.

When changing the helper or either public function, preserve the distinction between subtitle copy and sentence copy. Changes to capitalization can affect demo scripts, cards, and snapshots that rely on these exact phrases.

## Source And Ownership

The implementation is provided by the OpenFrame frontend core library consumed by this repository:

- [Demo Person source implementation](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/demo-person.ts)

The source file defines `demoPersonAbout` and `demoPersonInSentence`; the `DemoConversationPerson` input type is defined in the same library's demo-conversation types.
