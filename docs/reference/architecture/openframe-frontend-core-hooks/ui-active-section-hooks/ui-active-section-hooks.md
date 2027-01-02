# Ui Active Section Hooks

The Ui Active Section Hooks module determines which top-level navigation menu owns the current browser path. It provides a pure resolver for synchronous decisions and a React hook that memoizes the resolver result for component use.

The implementation is supplied by the OpenFrame Frontend Core library and consumed at runtime by applications in OpenFrame OSS Frontend. Its source is [use-active-section.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/ui/use-active-section.ts).

## Purpose And Responsibilities

Ui Active Section Hooks answers one navigation question:

> Given a set of top-level menus and the current pathname, which menu section is active?

It is responsible for:

- Accepting menu definitions and a pathname-like value.
- Ignoring external URLs and protocol-relative URLs.
- Removing query strings, hash fragments, and trailing slashes before matching.
- Supporting explicit match prefixes through a menu's `match` field.
- Falling back to a menu's `href` when no explicit matches are configured.
- Enforcing path boundaries so a section such as `/pricing` does not match `/pricing-old`.
- Selecting the longest matching prefix, with declaration order resolving equal-length ties.
- Returning `null` when the pathname cannot belong to any menu.

It does not perform navigation, read the router directly, manipulate browser history, or render UI. The caller supplies the pathname and decides how the returned menu identifier affects presentation.

## Position In The Frontend Architecture

The module belongs to the UI hook layer of the OpenFrame Frontend Core library. The frontend application supplies navigation data and the current pathname, while this module supplies a stable section identifier for navigation components.

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend Application"] -->|"menus and pathname"| Hook["useActiveSection"]
    Hook --> Resolver["resolveActiveSection"]
    Resolver --> Normalize["Path Normalization"]
    Normalize --> Match["Boundary-Aware Prefix Matching"]
    Match --> Result["Active Menu ID or null"]
    Result --> Nav["Navigation Presentation"]
    MenuType["NavMenu Type"] --> Resolver
```

The module is a focused consumer of the navigation type from the library's navigation types. It has no data-fetching or transport dependency. The React dependency is limited to `useMemo` in the hook wrapper.

## Public Components

### `resolveActiveSection`

`resolveActiveSection` is the pure, directly testable implementation:

```typescript
resolveActiveSection(
  menus: readonly NavMenu[],
  pathname: string | null | undefined,
): string | null
```

It iterates over every menu and its candidate prefixes, returning the `id` of the best matching menu. The function is safe to call with a missing pathname and does not mutate the menu collection.

### `useActiveSection`

`useActiveSection` is the React-facing API:

```typescript
useActiveSection(
  menus: readonly NavMenu[],
  pathname: string | null | undefined,
): string | null
```

The hook invokes `resolveActiveSection` inside `useMemo`. React recomputes the result when either the `menus` reference or the `pathname` value changes. It returns the same active menu identifier contract as the pure resolver.

## Navigation Data Contract

The implementation relies on the following properties of `NavMenu`:

| Property | Role in this module |
| --- | --- |
| `id` | Identifier returned when the menu wins matching. |
| `href` | Default candidate prefix when `match` is absent or empty. |
| `match` | Optional collection of candidate prefixes that overrides the default `href` candidate. |

The implementation does not inspect menu labels, icons, permissions, children, or other navigation metadata. A menu with multiple `match` entries can represent several routes while still producing one active section identifier.

## Matching Algorithm

The matching process has four stages.

### Normalize The Current Path

The supplied pathname is normalized through the internal path conversion logic:

1. The value must be an internal absolute path beginning with `/`.
2. A protocol-relative path beginning with `//` is rejected.
3. The query string and hash fragment are removed.
4. Trailing slashes are removed unless the result is the root path `/`.
5. Missing, external, protocol-relative, or otherwise invalid values become `null`.

For example, `/devices/123?tab=logs#history` becomes `/devices/123`, while `https://example.com/devices` is ignored.

### Determine Menu Candidates

For each menu, the resolver uses `menu.match` when it exists and contains at least one entry. Otherwise, it uses `[menu.href]` as the only candidate. Each candidate is normalized using the same path rules as the current pathname.

This means an explicit `match` list replaces rather than extends the fallback `href` candidate.

### Apply Boundary-Aware Prefix Matching

A candidate holds the current path when:

- The candidate is `/` and the current path is also `/`.
- The current path equals the candidate.
- The current path begins with the candidate followed by `/`.

The final condition prevents false positives. For example, `/pricing` holds `/pricing/plans`, but does not hold `/pricing-old`.

### Select The Best Candidate

The resolver stores the matching candidate with the greatest normalized prefix length. A longer match wins, allowing specific sections to take precedence over broader sections. If two candidates have the same length, the first encountered menu remains the winner because replacement occurs only when a strictly longer prefix is found.

```mermaid
flowchart TD
    Start["Receive menus and pathname"] --> Current["Normalize pathname"]
    Current --> Valid{{"Valid internal path?"}}
    Valid -->|"No"| None["Return null"]
    Valid -->|"Yes"| Menu["Inspect each menu"]
    Menu --> Candidates["Use match entries or href"]
    Candidates --> Prefix["Normalize candidate prefix"]
    Prefix --> Holds{{"Boundary match?"}}
    Holds -->|"No"| Next["Inspect next candidate"]
    Holds -->|"Yes"| Compare{{"Longer than current best?"}}
    Compare -->|"No"| Next
    Compare -->|"Yes"| Best["Store menu id and prefix length"]
    Best --> Next
    Next --> More{{"More candidates?"}}
    More -->|"Yes"| Prefix
    More -->|"No"| Finish["Return best menu id or null"]
```

## Detailed Data Flow

The following sequence describes a typical hook evaluation:

```mermaid
sequenceDiagram
    participant View as Navigation View
    participant Hook as useActiveSection
    participant Memo as React useMemo
    participant Resolver as resolveActiveSection
    View->>Hook: Provide menus and pathname
    Hook->>Memo: Memoize by menus and pathname
    Memo->>Resolver: Resolve active section
    Resolver->>Resolver: Normalize pathname and candidates
    Resolver->>Resolver: Compare boundary-aware prefixes
    Resolver-->>Memo: Menu id or null
    Memo-->>Hook: Memoized result
    Hook-->>View: Active section id
```

## Examples

### Exact And Nested Routes

Given these menus:

```typescript
const menus = [
  { id: 'home', href: '/' },
  { id: 'devices', href: '/devices' },
  { id: 'device-detail', href: '/devices/detail' },
] as const;
```

The resolver behaves as follows:

| Pathname | Result | Reason |
| --- | --- | --- |
| `/` | `home` | The root candidate holds only the root path. |
| `/devices` | `devices` | Exact match. |
| `/devices/123` | `devices` | `/devices` is a boundary-aware prefix. |
| `/devices/detail/123` | `device-detail` | The longer prefix wins. |
| `/devices-old` | `null` | The segment boundary does not hold. |

### Multiple Match Prefixes

A menu can represent several routes:

```typescript
const menus = [
  {
    id: 'reports',
    href: '/reports',
    match: ['/reports', '/analytics'],
  },
] as const;
```

Both `/reports/monthly` and `/analytics/overview` resolve to `reports`. Because `match` is non-empty, `/reports` comes from the explicit list rather than being added separately from `href`.

### Query And Hash Removal

Navigation state normally should not change merely because a page has a query or anchor:

```typescript
resolveActiveSection(menus, '/devices/123?tab=software#updates');
// Returns the section that matches /devices/123.
```

The same normalization applies to menu candidates, so a candidate such as `/devices?view=grid` is treated as `/devices`.

## Edge Cases And Invariants

- `null` and `undefined` pathnames return `null`.
- Absolute URLs such as `https://example.com/path` return `null`.
- Protocol-relative URLs such as `//example.com/path` return `null`.
- Root is intentionally narrow: `/` does not claim `/devices`.
- Trailing slashes do not create separate sections: `/devices/` normalizes to `/devices`.
- A menu with an empty `match` array falls back to `href`.
- Invalid candidates are skipped without preventing other menus from matching.
- If no candidate holds the current path, the result is `null`.
- Equal-length matches preserve the first menu's result.
- The resolver is pure: it does not mutate menus or access global browser state.

## Performance Characteristics

Let `M` be the number of menus and `P` the total number of candidate prefixes across those menus. Resolution runs in `O(P)` time and uses `O(1)` additional tracking space, excluding temporary normalized strings. The hook adds React memoization overhead and avoids recomputation when both input references remain unchanged.

For memoization to be effective, callers should avoid creating a new menus array on every render unless the menu definitions actually changed. The hook dependency is the array reference, not a deep comparison of menu contents.

## Integration Guidance

Use `useActiveSection` when a React component already has the current pathname and needs to mark a top-level navigation item. Use `resolveActiveSection` when the decision is needed outside React, in a test, or as part of another pure transformation.

A typical integration shape is:

```typescript
function TopNavigation({ menus, pathname }: {
  menus: readonly NavMenu[];
  pathname: string | null;
}) {
  const activeId = useActiveSection(menus, pathname);

  return renderMenus(menus, activeId);
}
```

The hook does not define how an active menu is styled. Consumers should treat `null` as an intentional no-active-section state rather than assuming that the first menu is active.

## Testing Strategy

The pure resolver is the primary testing seam. Tests should cover:

1. Exact matches.
2. Nested paths.
3. Root behavior.
4. False-positive prevention at segment boundaries.
5. Query and hash stripping.
6. Trailing slash normalization.
7. External and protocol-relative URL rejection.
8. `match` precedence over `href`.
9. Longest-prefix selection.
10. First-menu tie breaking.
11. Empty or invalid candidate handling.
12. Missing pathname behavior.

The React hook should additionally be checked for correct recalculation when the pathname changes and for stable behavior when its dependencies remain unchanged.

## Ownership And Source Boundaries

Ui Active Section Hooks is not implemented in the application repository itself. The supplied implementation comes from the `@flamingo-stack/openframe-frontend-core` artifact published by OpenFrame OSS Library and is assembled into the frontend application's hook surface. Changes to path normalization, matching semantics, or memoization therefore belong in the library source referenced above, followed by dependency consumption in this application.
