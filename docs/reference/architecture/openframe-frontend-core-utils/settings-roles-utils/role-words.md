# Role Words

The Role Words module converts role-holder counts into concise, human-readable copy for the role settings experience. It distinguishes active users, open invitations, and API keys, then uses pluralization and list formatting to produce status and deletion-blocking messages.

The module is a small, pure presentation layer. It does not fetch data, mutate role state, or decide whether a role operation is authorized. It receives already-counted holder data and returns strings or a list of labeled count fragments.

## Location and Scope

- **Source file:** [`apps/web/src/app/(app)/settings/roles/utils/role-words.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/(app)/settings/roles/utils/role-words.ts)
- **Primary contract:** `HolderCounts`
- **Public helpers:** `holdersInWords`, `whoHasTheRole`, and `heldReason`
- **Domain:** role-management presentation copy
- **Side effects:** none

## Responsibilities

Role Words has three focused responsibilities:

1. Define the count shape used by role-holder copy.
2. Convert non-zero holder categories into readable fragments such as `2 people` or `1 open invitation`.
3. Build complete sentences for role status and role-deletion guidance.

It intentionally leaves data retrieval, role editing, permission checks, and UI rendering to surrounding settings modules.

## Architecture Overview

```mermaid
flowchart TD
    RoleCounts["Role Holder Counts"] --> HolderWords["holdersInWords"]
    HolderWords --> CountFormat["formatCount"]
    HolderWords --> NounFormat["pluralNoun and pluralize"]
    HolderWords --> ListFormat["listText"]
    RoleCounts --> RoleStatus["whoHasTheRole"]
    RoleCounts --> DeleteReason["heldReason"]
    RoleStatus --> HolderWords
    DeleteReason --> HolderWords
    RoleStatus --> RoleCopy["Role Status Copy"]
    DeleteReason --> DeleteCopy["Deletion Guidance Copy"]
```

The two sentence-producing functions share the same normalized fragments. This keeps category labels, number formatting, and list punctuation consistent between role status and deletion guidance.

## Data Model

### `HolderCounts`

`HolderCounts` is a readonly TypeScript interface with three numeric fields:

| Field | Meaning | Included in output when |
|---|---|---|
| `users` | Active people who hold the role | The value is greater than zero |
| `invitations` | Open invitations associated with the role | The value is greater than zero |
| `apiKeys` | API keys holding the role, regardless of whether each key is enabled | The value is greater than zero |

The interface is deliberately count-based. It does not carry user identities, invitation records, API-key metadata, or role details.

## Public API

### `holdersInWords`

```typescript
function holdersInWords(holders: HolderCounts): string[]
```

Returns one formatted fragment per non-zero holder category. The category order is stable:

1. Users
2. Invitations
3. API keys

Examples:

| Input | Result |
|---|---|
| `{ users: 2, invitations: 0, apiKeys: 1 }` | `["2 people", "1 API key"]` |
| `{ users: 0, invitations: 1, apiKeys: 0 }` | `["1 open invitation"]` |
| `{ users: 0, invitations: 0, apiKeys: 0 }` | `[]` |

For the user category, the helper uses the irregular singular form `person` and plural form `people`. Invitation and API-key labels use the general `pluralize` helper.

### `whoHasTheRole`

```typescript
function whoHasTheRole(holders: HolderCounts): string
```

Returns a complete role-holder status sentence.

- When the total count is zero, returns `Nobody has this role yet`.
- When the total count is one, uses the singular verb `has`.
- When the total count is greater than one, uses the plural verb `have`.
- Non-zero category fragments are joined through `listText`.

Examples:

| Input | Result |
|---|---|
| `{ users: 0, invitations: 0, apiKeys: 0 }` | `Nobody has this role yet` |
| `{ users: 1, invitations: 0, apiKeys: 0 }` | `1 person has this role` |
| `{ users: 2, invitations: 0, apiKeys: 1 }` | `2 people and 1 API key have this role` |
| `{ users: 0, invitations: 1, apiKeys: 1 }` | `1 open invitation and 1 API key have this role` |

### `heldReason`

```typescript
function heldReason(holders: HolderCounts): string | undefined
```

Returns the explanation used when a role cannot be deleted because one or more holders still reference it.

- When the total count is zero, returns `undefined`, allowing the caller to omit the explanation entirely.
- When exactly one holder exists, uses `Change its role first`.
- When multiple holders exist, uses `Change their role first`.
- The first sentence identifies the holder categories with `listText`.

Examples:

| Input | Result |
|---|---|
| `{ users: 0, invitations: 0, apiKeys: 0 }` | `undefined` |
| `{ users: 1, invitations: 0, apiKeys: 0 }` | `Held by 1 person. Change its role first.` |
| `{ users: 1, invitations: 1, apiKeys: 0 }` | `Held by 1 person and 1 open invitation. Change their role first.` |

## Processing Flow

```mermaid
flowchart TD
    Input["HolderCounts Input"] --> Total["Sum users, invitations, and apiKeys"]
    Total --> EmptyCheck{{"Total is zero?"}}
    EmptyCheck -->|"Yes"| EmptyStatus["Return empty status or undefined reason"]
    EmptyCheck -->|"No"| Categories["Select non-zero categories"]
    Categories --> UserLabel["Format users with person or people"]
    Categories --> InvitationLabel["Format open invitations"]
    Categories --> ApiKeyLabel["Format API keys"]
    UserLabel --> Join["Join fragments with listText"]
    InvitationLabel --> Join
    ApiKeyLabel --> Join
    Join --> SingularCheck{{"Total equals one?"}}
    SingularCheck -->|"Yes"| SingularCopy["Use has or its"]
    SingularCheck -->|"No"| PluralCopy["Use have or their"]
    SingularCopy --> Output["Return role copy"]
    PluralCopy --> Output
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Caller as Role Settings Caller
    participant Words as Role Words
    participant Number as Number Formatter
    participant Plural as Pluralization Helpers
    participant List as List Formatter

    Caller->>Words: Pass HolderCounts
    Words->>Words: Sum all holder categories
    Words->>Number: Format user count
    Number-->>Words: Display-ready number
    Words->>Plural: Select singular or plural labels
    Plural-->>Words: Formatted category fragments
    Words->>List: Join non-zero fragments
    List-->>Words: Human-readable list
    Words-->>Caller: Return status or deletion copy
```

## Formatting Rules

### Zero Values Are Omitted

`holdersInWords` creates a candidate fragment for each category and filters out categories whose count is zero. The resulting sentence never exposes empty categories, so a role held only by API keys does not mention users or invitations.

### Counts Are Formatted Before Display

User counts pass through `formatCount` rather than being interpolated directly. This centralizes numeric display behavior and keeps Role Words aligned with the rest of the application’s count formatting.

### Plural Forms Are Explicit Where Needed

The user label supplies both forms because `person` has the irregular plural `people`. Invitation and API-key labels use `pluralize`, which selects the appropriate form for the noun phrase.

### Lists Are Joined Centrally

The module delegates conjunction and punctuation to `listText`. As a result, callers do not need to handle one-, two-, or three-category cases separately.

### Grammar Depends on the Aggregate Count

The aggregate is the sum of all three holder categories, not the number of non-zero categories. For example, `{ users: 2, invitations: 0, apiKeys: 0 }` has a total of two and therefore uses `have`, while `{ users: 0, invitations: 1, apiKeys: 0 }` uses `has`.

## Dependency Boundaries

Role Words uses three local formatting utilities:

- **`formatCount`** formats numeric counts for display.
- **`pluralNoun`** selects between an explicit singular and plural noun, including the irregular `person` and `people` forms.
- **`pluralize`** formats a count with a noun phrase such as `open invitation` or `API key`.
- **`listText`** joins the non-empty fragments into natural-language list text.

These dependencies are presentation helpers only. Role Words does not depend on API clients, stores, React components, network transports, or persistence.

## Invariants and Edge Cases

- All three count properties are required by the TypeScript interface and are readonly at the type level.
- A count of zero is omitted from `holdersInWords`.
- The normal flow assumes non-negative holder counts from the backend. Negative values are not treated as holders because the category checks require values greater than zero, but they would still reduce the aggregate total.
- `whoHasTheRole` and `heldReason` calculate the aggregate independently through the private `totalOf` helper.
- `heldReason` uses `undefined`, rather than an empty string, to represent the absence of a deletion-blocking reason.
- The module does not validate backend counts or reconcile overlapping holder identities. It reports the supplied category totals.

## Usage Guidance

Use Role Words when a role-management surface needs consistent copy about who holds a role or why a role cannot be deleted. Keep these concerns outside the module:

- Fetching holder counts
- Determining whether deletion is authorized
- Changing a user, invitation, or API key role
- Rendering alerts, dialogs, or buttons
- Localizing the returned English strings

A caller should pass the backend-derived counts directly and use the return value according to its UI contract. In particular, treat an `undefined` result from `heldReason` as no blocking explanation rather than rendering the text `undefined`.

## Representative Examples

```typescript
const holders = {
  users: 2,
  invitations: 1,
  apiKeys: 0,
} satisfies HolderCounts;

holdersInWords(holders);
// ["2 people", "1 open invitation"]

whoHasTheRole(holders);
// "2 people and 1 open invitation have this role"

heldReason(holders);
// "Held by 2 people and 1 open invitation. Change their role first."
```

## Testing Considerations

Tests for this module should cover the following behavior matrix:

| Scenario | Expected behavior |
|---|---|
| All counts are zero | Empty fragments, zero-holder status, and `undefined` held reason |
| One user | `1 person`, singular status verb, and `its` guidance |
| Multiple users | `people` and plural status verb |
| One invitation | `1 open invitation` |
| Multiple invitations | Plural invitation label |
| One API key | `1 API key` |
| Multiple API keys | Plural API-key label |
| Multiple non-zero categories | Natural-language conjunction through `listText` |
| Large counts | Numeric output supplied by `formatCount` |

Because the functions are pure, the most valuable tests are direct input/output cases. No network, clock, browser, or storage setup is required.

## Maintenance Notes

When extending the holder model with a new category, update all of the following together:

1. The `HolderCounts` interface.
2. The aggregate calculation in `totalOf`.
3. The candidate list in `holdersInWords`.
4. The behavior matrix and representative examples.
5. Any role-management caller that constructs the counts.

Preserve the existing category order unless the product copy intentionally changes. The order is observable in both status and deletion messages.

## Summary

Role Words is the canonical formatter for role-holder explanations in the settings role-management flow. It transforms three backend counts into consistent fragments and sentences, handles irregular and ordinary pluralization, omits empty categories, and exposes an explicit `undefined` result when no holder prevents deletion.