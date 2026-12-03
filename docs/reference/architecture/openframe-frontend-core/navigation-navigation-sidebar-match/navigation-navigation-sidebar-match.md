# Navigation Navigation Sidebar Match

The Navigation Navigation Sidebar Match module resolves which navigation entry represents the current page. It is a pure TypeScript matching and ranking layer used by sidebar navigation components. Given a current URL-like location and a list of navigation items, it normalizes paths, evaluates declarative or functional match rules, ranks competing matches, and returns one active entry together with its containing group.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by this application. The implementation is in [navigation-sidebar-match.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-match.ts).

## Purpose And Scope

Navigation Navigation Sidebar Match separates active-state resolution from sidebar rendering. It handles the following concerns:

- Parsing a path, query string, and hash into a normalized location.
- Supporting simple path strings and structured path-and-query rules.
- Supporting multiple alternative rules for one item.
- Supporting host-provided match functions.
- Respecting explicit `isActive` decisions before computed matches.
- Ranking overlapping matches so that the most specific item wins.
- Optionally searching one level of child entries for grouped sidebars.
- Preserving deterministic document-order behavior when candidates are otherwise equivalent.

It does not render buttons, icons, groups, or responsive layouts. Those responsibilities belong to the surrounding navigation components and the host application.

## Architecture Overview

The module is organized as a small, functional pipeline. Public functions expose location parsing, item scoring, and complete active-state resolution; internal helpers convert rules and calculate specificity.

```mermaid
flowchart TD
    Location["Current Path"] --> Parse["parseNavigationLocation"]
    Parse --> Normalized["Normalized Location"]
    Items["Navigation Items"] --> Score["scoreNavigationItem"]
    Normalized --> Score
    Score --> RuleScore["Path And Query Scoring"]
    Items --> Resolve["resolveNavigationActive"]
    Normalized --> Resolve
    RuleScore --> Resolve
    Resolve --> State["NavigationActiveState"]
```

### Main Components

| Component | Responsibility |
| --- | --- |
| `parseNavigationLocation` | Removes the hash, separates the query, normalizes the pathname, and creates `URLSearchParams`. |
| `NavigationActiveState` | Describes the resolved `activeId` and optional `groupId`. |
| `ResolveNavigationActiveOptions` | Controls the current location and whether one child level is searched. |
| `scoreNavigationItem` | Applies explicit state, then evaluates an item match or its own path. |
| `resolveNavigationActive` | Flattens the searchable candidates, selects the highest-ranked claim, and maps it to the active group. |
| Internal rule scoring | Converts string rules and calculates path, query, and exactness specificity. |

## Data Model

The module consumes navigation types from the shared navigation type definitions in the same frontend-core artifact. The relevant concepts are:

- A navigation item has an `id` and may provide a `path`, `match`, `isActive`, and `children`.
- A match can be a string, a structured `NavigationSidebarMatchRule`, an array of either, or a function that receives a parsed location.
- A structured rule has a `path`, optional `query` constraints, and an optional `exact` flag.
- A query value may be one expected string or an array of accepted strings.
- A parsed location contains a normalized `pathname` and `searchParams`.

The module treats `path` as the fallback match when an item does not provide `match`. An item without `isActive`, `match`, or `path` cannot claim a location.

## Location Parsing

`parseNavigationLocation` accepts a URL-like string such as `/monitoring/?tab=policies#details` and returns:

```typescript
{
  pathname: "/monitoring",
  searchParams: new URLSearchParams("tab=policies")
}
```

Parsing follows these rules:

1. Everything from the first `#` onward is ignored.
2. The first `?` separates the pathname from the query string.
3. Trailing slashes are removed from non-root paths.
4. A path without a leading slash receives one.
5. The root remains `/`.
6. Query pairs are preserved through `URLSearchParams`, including repeated keys.

The hash is intentionally excluded from active matching. A sidebar item normally identifies a page or page variant, not an in-page anchor.

```mermaid
flowchart LR
    Raw["/monitoring/?tab=policies#details"] --> Hash["Remove Hash"]
    Hash --> Query["Separate Query"]
    Query --> Slash["Normalize Trailing Slash"]
    Slash --> Result["pathname + searchParams"]
```

## Rule Semantics

### String Rules

A string rule is parsed as a location and converted into a structured rule. For example, `/monitoring?tab=policies` becomes a pathname rule for `/monitoring` with a required query pair of `tab=policies`.

A string path is prefix-oriented unless it refers to `/`. Therefore:

- `/scripts` matches `/scripts` and `/scripts/schedules`.
- `/scripts` does not match `/scripts-extra`.
- `/` matches only `/`, rather than every pathname.
- A trailing slash does not distinguish otherwise identical paths.

### Structured Rules

Structured rules use the same path behavior and can add query constraints. Every query constraint must match the current search parameters. If a query value is an array, at least one value must match.

For example, conceptually:

```typescript
const rule = {
  path: "/monitoring",
  query: { tab: ["policies", "alerts"] },
}
```

This rule matches `/monitoring?tab=policies` and `/monitoring?tab=alerts`, but not `/monitoring` without `tab` and not `/monitoring?tab=devices`.

The `exact` flag changes path matching from prefix-or-self matching to self-only matching. It also contributes a small tie-breaking increment to the score.

### Functional Rules

A functional match receives the parsed `NavigationSidebarLocation` and returns a boolean. A successful function receives a score of `Number.MAX_SAFE_INTEGER`, which ranks it above all ordinary declarative rules but below an explicit `isActive: true` state, whose score is positive infinity.

Functional rules are useful when the host needs logic that cannot be expressed through pathname and query constraints. The function is responsible for interpreting the normalized pathname and `URLSearchParams`.

## Specificity And Ranking

The resolver must choose one entry even when several paths overlap. Declarative rules are scored with this conceptual formula:

```text
path segment count × 1000 + query constraint count × 10 + exact flag
```

The ranking priorities are therefore:

1. Explicit `isActive: true`.
2. A successful functional match.
3. More pathname segments.
4. More required query constraints.
5. An exact rule over an otherwise equal rule.
6. Deeper child depth when scores tie.
7. Earlier document order when all previous comparisons tie.

`isActive: false` is a hard non-match. It does not merely receive a low score, so an item marked inactive cannot become active through its path or match rule.

For one item with multiple rules, the best matching rule score is used. If no rule matches, the item receives no score.

```mermaid
flowchart TD
    Candidate["Candidate Item"] --> Explicit{{"Explicit isActive?"}}
    Explicit -->|"true"| Winner["Highest Priority"]
    Explicit -->|"false"| Reject["Reject Item"]
    Explicit -->|"unset"| Match["Evaluate match or path"]
    Match --> Function{{"Functional Match?"}}
    Function -->|"yes"| FunctionScore["Function Score"]
    Function -->|"no or declarative"| Rules["Evaluate Rules"]
    Rules --> Specificity["Path, Query, Exactness"]
    FunctionScore --> Rank["Compare Candidates"]
    Specificity --> Rank
    Rank --> Winner
```

### Example Ranking

Suppose the current location is `/scripts/schedules?view=calendar` and the candidates are:

| Candidate | Claim | Result |
| --- | --- | --- |
| Scripts | `/scripts` | Matches as a broad prefix. |
| Schedules | `/scripts/schedules` | Matches with more path segments and outranks Scripts. |
| Calendar | `/scripts/schedules?view=calendar` | Matches the same path with an additional query constraint and outranks the bare Schedules rule. |

The exact numeric values are implementation details, but their relative ordering is intentional: path depth dominates query specificity, and query specificity dominates exactness.

## Active-State Resolution

`resolveNavigationActive` returns a `NavigationActiveState`:

```typescript
interface NavigationActiveState {
  activeId: string | null
  groupId: string | null
}
```

`activeId` is the single selected entry. `groupId` is the top-level item containing the selected child when child traversal is enabled and that top-level item has children. If no item matches, both values are `null`.

The resolution process is:

1. Parse `currentPath` when it is supplied. Without `currentPath`, only explicit `isActive` values can match.
2. Add every top-level item as a depth-zero candidate.
3. When `includeChildren` is true, add each top-level child as a depth-one candidate.
4. Score each candidate.
5. Discard candidates with no score.
6. Keep the higher score; on equal scores, keep the deeper candidate.
7. Because replacement occurs only for a strictly better candidate after the depth comparison, the first remaining candidate wins a complete tie.
8. Return the winning item ID and, when appropriate, its top-level group ID.

Only one child level is traversed. Nested grandchildren are not inspected by this module.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Resolver as Active Resolver
    participant Parser as Location Parser
    participant Items as Navigation Items
    Host->>Resolver: resolveNavigationActive(items, options)
    Resolver->>Parser: parseNavigationLocation(currentPath)
    Parser-->>Resolver: normalized location
    Resolver->>Items: enumerate top-level items
    Resolver->>Items: enumerate one child level when enabled
    Resolver->>Resolver: score and rank candidates
    Resolver-->>Host: activeId and groupId
```

## Grouped And Flat Sidebar Behavior

The `includeChildren` option distinguishes grouped and flat configurations:

- With `includeChildren: false`, only top-level items are considered. This is appropriate for a flat sidebar and preserves explicit top-level active-state behavior.
- With `includeChildren: true`, top-level items and their immediate children compete in one ranking. A child can outrank its parent because it is more specific or because child depth wins a score tie.
- When a child wins, `activeId` is the child ID and `groupId` is the parent ID.
- When a parent wins and has children, the parent itself becomes both the active entry and the open group.
- If the winning item is top-level without children, `groupId` is `null`.

This allows a grouped sidebar to open the relevant section while still identifying the exact current child.

## Data Flow And Integration Boundaries

Navigation Navigation Sidebar Match is a pure decision layer. It does not fetch route definitions, read browser globals, mutate history, or update application state. The host supplies the current path and navigation configuration; a rendering component consumes the result.

```mermaid
flowchart LR
    Config["Sidebar Configuration"] --> Resolver["Navigation Navigation Sidebar Match"]
    Browser["Router Location"] --> Resolver
    Resolver --> State["activeId / groupId"]
    State --> Sidebar["Sidebar Renderer"]
    Sidebar --> User["Visible Active And Open States"]
```

The module therefore fits between routing and presentation:

- Routing determines the current URL-like location.
- Configuration defines paths, query rules, explicit state, and optional child groups.
- This module resolves the winning claim.
- Sidebar components apply visual, accessibility, and interaction behavior.

## API Reference

### `parseNavigationLocation`

```typescript
parseNavigationLocation(currentPath: string): NavigationSidebarLocation
```

Parses and normalizes a path, removing hash fragments and exposing query parameters through `URLSearchParams`.

### `scoreNavigationItem`

```typescript
scoreNavigationItem(
  item: NavigationSidebarItem,
  location: NavigationSidebarLocation | null,
): number | null
```

Returns a specificity score or `null`. Explicit active state is evaluated first. A `null` location means computed path and match rules cannot be evaluated.

### `resolveNavigationActive`

```typescript
resolveNavigationActive(
  items: readonly NavigationSidebarItem[],
  options?: ResolveNavigationActiveOptions,
): NavigationActiveState
```

Resolves exactly one active entry from the supplied candidates. `currentPath` is optional, and `includeChildren` defaults to `false`.

### `NavigationActiveState`

```typescript
interface NavigationActiveState {
  activeId: string | null
  groupId: string | null
}
```

Represents the selected entry and, for grouped resolution, its containing top-level group.

### `ResolveNavigationActiveOptions`

```typescript
interface ResolveNavigationActiveOptions {
  currentPath?: string
  includeChildren?: boolean
}
```

Use `currentPath` for URL-based matching. Use `includeChildren` when the sidebar configuration contains grouped entries that must participate in active-state resolution.

## Edge Cases And Invariants

- The root path `/` is special and never acts as a universal prefix.
- Trailing slashes are ignored for matching.
- Hash fragments never affect the result.
- Query constraints are all required; they are not alternatives unless a value array is used.
- Repeated query parameters are read through `URLSearchParams.get`, which evaluates the first value for a key.
- An explicit `isActive` value overrides all computed matching for that item.
- A successful functional match outranks every declarative rule.
- A child wins an equal-score comparison against its parent because child depth is preferred.
- Document order remains deterministic when score and depth are equal.
- No matching candidate produces `{ activeId: null, groupId: null }`.
- Only immediate children are considered; deeper descendants require separate traversal or configuration logic.

## Testing And Maintenance Guidance

Changes to this module should preserve the ranking contract, not just individual path cases. Tests should cover:

- Root versus non-root paths.
- Missing and trailing slashes.
- Query matching, missing query values, and accepted-value arrays.
- Exact and prefix rules.
- Multiple rules on one item.
- Functional matches and failed functional matches.
- Explicit `isActive: true` and `isActive: false`.
- Parent and child conflicts.
- Equal-score document-order stability.
- Resolution with and without `currentPath`.
- Flat resolution versus one-level grouped resolution.

When adding a new rule type, keep the separation between parsing, scoring, and candidate selection. That separation makes matching behavior predictable and prevents rendering concerns from changing the active-state contract.

## Dependency And Ownership Notes

The application consumes this implementation from the `@flamingo-stack/openframe-frontend-core` package rather than defining a local duplicate. Its navigation item and rule types come from the shared navigation type surface in that library. The module has no runtime dependency on a router or browser API beyond the standard `URLSearchParams` class used to represent parsed query data.

For the authoritative implementation and surrounding type definitions, consult the source file in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/navigation-sidebar-match.ts).
