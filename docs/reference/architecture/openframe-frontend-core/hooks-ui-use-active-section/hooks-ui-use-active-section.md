# Hooks Ui Use Active Section

The Hooks Ui Use Active Section module identifies which top-level navigation menu owns the current internal page. It provides a pure resolver for direct use and a React hook that memoizes the same calculation for UI consumers.

The module is implemented in the shared OpenFrame Frontend Core package and is consumed by applications such as the OpenFrame OSS Frontend. Its source file is [`use-active-section.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-active-section.ts).

## Purpose and Scope

Hooks Ui Use Active Section solves a common navigation problem: a page may not exactly equal a menu item's URL, but it can still belong to that menu's section. For example, a menu rooted at `/devices` should remain active for `/devices/123`, while `/devices-old` must not be treated as a descendant.

The module:

- Accepts an ordered collection of top-level `NavMenu` values.
- Accepts the current pathname, including a nullable or undefined state.
- Uses each menu's explicit `match` prefixes when present.
- Falls back to the menu's `href` when no match prefixes are configured.
- Ignores external, protocol-relative, query-only, and fragment-only targets.
- Selects the longest matching path prefix.
- Preserves menu order when multiple matches have the same prefix length.
- Returns `null` when no menu owns the current path.

It does not perform navigation, modify browser history, inspect the DOM, or fetch data.

## Architecture Overview

The implementation has two public layers. `resolveActiveSection` contains the deterministic domain logic, while `useActiveSection` supplies React memoization around that resolver.

```mermaid
flowchart TD
    Input["Menus and pathname"] --> Hook["useActiveSection"]
    Hook --> Memo["React useMemo"]
    Memo --> Resolver["resolveActiveSection"]
    Resolver --> Normalize["Normalize internal paths"]
    Normalize --> Match["Evaluate boundary-aware prefixes"]
    Match --> Select["Select longest prefix"]
    Select --> Output["Menu id or null"]
```

### Layer Responsibilities

| Layer | Responsibility |
| --- | --- |
| `useActiveSection` | React-facing entry point; memoizes the resolver result using the menus and pathname as dependencies. |
| `resolveActiveSection` | Pure public function that evaluates all menu candidates and returns an identifier or `null`. |
| `pathOf` | Internal normalization helper that accepts only site-relative paths and removes query and fragment suffixes. |
| `prefixHolds` | Internal boundary helper that prevents partial-segment matches such as `/pricing-old` matching `/pricing`. |
| `NavMenu` | Shared navigation input type supplied by the frontend-core navigation types. |

## Public Components

### `resolveActiveSection`

```typescript
resolveActiveSection(
  menus: readonly NavMenu[],
  pathname: string | null | undefined,
): string | null
```

`resolveActiveSection` is the core algorithm. It first normalizes the supplied pathname. If the pathname is not an internal path, it immediately returns `null`. It then evaluates every menu and every configured candidate prefix, retaining the candidate with the greatest path length.

The returned string is the selected menu's `id`, not the matching path. This lets the caller use the result as a stable selection key even when several URLs belong to the same menu.

### `useActiveSection`

```typescript
useActiveSection(
  menus: readonly NavMenu[],
  pathname: string | null | undefined,
): string | null
```

`useActiveSection` calls `resolveActiveSection` inside `useMemo`. The calculation is recomputed when either the `menus` reference or the `pathname` value changes. The hook returns the same value and follows the same matching rules as the pure resolver.

The hook is intended for client-side React components that render active navigation state. It does not subscribe to the router or derive the pathname itself; the caller supplies the current pathname.

## Path Normalization

The internal `pathOf` helper defines what can participate in matching:

1. Missing values return `null`.
2. Only strings beginning with a single `/` are considered internal paths.
3. Strings beginning with `//` are rejected as protocol-relative URLs.
4. Query strings and hash fragments are removed.
5. Trailing slashes are removed from paths longer than `/`.
6. The root path remains `/`.
7. Absolute URLs and other external targets return `null`.

This means values such as `/devices?view=list` and `/devices#details` normalize to `/devices`, while an external URL cannot make a local menu active.

```mermaid
flowchart LR
    Raw["Raw href or pathname"] --> Internal{"Internal path?"}
    Internal -->|"No"| None["Ignore candidate"]
    Internal -->|"Yes"| Strip["Remove query and hash"]
    Strip --> Slash["Normalize trailing slash"]
    Slash --> Candidate["Comparable path"]
```

## Matching Algorithm

For each menu, the resolver builds its candidate prefix list as follows:

- If `menu.match` exists and contains at least one entry, those entries are used.
- Otherwise, the single `menu.href` value is used.

Each candidate is normalized with `pathOf`. Candidates that normalize to `null` are skipped. The remaining candidates are tested with `prefixHolds`:

- The root prefix `/` holds only the root pathname `/`.
- Any other prefix holds an exact pathname match.
- A non-root prefix also holds a pathname beginning with that prefix followed by `/`.
- A prefix does not hold a pathname that merely shares characters beyond a segment boundary.

The resolver stores the menu id and prefix length for the best match. A candidate replaces the current best match only when its normalized prefix is longer. Consequently, a more specific section wins over a broader section.

```mermaid
flowchart TD
    Start["Start with no best match"] --> Menu["Read next menu"]
    Menu --> Prefixes["Use match entries or href"]
    Prefixes --> Normalize["Normalize each candidate"]
    Normalize --> Boundary["Check path boundary"]
    Boundary --> Longer{"Longer than current match?"}
    Longer -->|"Yes"| Replace["Store menu id and prefix length"]
    Longer -->|"No"| Continue["Keep current match"]
    Replace --> More["More candidates?"]
    Continue --> More
    More -->|"Yes"| Menu
    More -->|"No"| Result["Return best id or null"]
```

## Selection Semantics

### Exact and Descendant Matches

A menu whose effective prefix is `/tickets` matches both `/tickets` and `/tickets/123`. It does not match `/tickets-old` because the latter does not begin with the required path-segment boundary.

The root prefix is intentionally narrower than a general string prefix: `/` matches `/` only. This prevents the root menu from claiming every page in the application.

### Explicit Match Prefixes

A menu can define `match` entries when its visible link is not sufficient to describe all pages in its section. When `match` is non-empty, the resolver uses those entries instead of adding `href` as an additional fallback candidate.

This behavior makes `match` an explicit override. Callers should include every intended section prefix in that array.

### Longest Prefix Wins

Consider two menus with effective prefixes `/settings` and `/settings/billing`. For `/settings/billing/invoices`, both prefixes hold, but `/settings/billing` is longer and therefore wins. This supports nested navigation without requiring a separate tree traversal.

### Tie Behavior

When two matching candidates have equal normalized prefix lengths, the first matching menu encountered remains selected. Because the resolver iterates menus in input order and only replaces a result for a strictly longer prefix, array order is the tie-breaker.

## End-to-End Data Flow

```mermaid
sequenceDiagram
    participant View as Navigation View
    participant Hook as useActiveSection
    participant Resolver as resolveActiveSection
    participant Menu as NavMenu Collection
    View->>Hook: Provide menus and pathname
    Hook->>Resolver: Resolve active section
    Resolver->>Menu: Read match entries or href
    Resolver->>Resolver: Normalize and boundary-check candidates
    Resolver-->>Hook: Return menu id or null
    Hook-->>View: Render active state
```

## Representative Cases

| Menus or pathname condition | Result |
| --- | --- |
| Pathname is `null` or undefined | `null` |
| Pathname is an absolute URL | `null` |
| Menu href is `/devices`, pathname is `/devices` | That menu id |
| Menu href is `/devices`, pathname is `/devices/123` | That menu id |
| Menu href is `/devices`, pathname is `/devices-old` | No match from that menu |
| Menu prefix is `/settings`, another is `/settings/billing`, pathname is `/settings/billing/invoices` | The `/settings/billing` menu id |
| Two menus have equal matching prefix lengths | The first menu in the input array |
| Pathname contains a query or hash | Matching uses the path without those suffixes |
| Candidate is protocol-relative, such as `//example.test/path` | Candidate is ignored |

## Integration Guidance

### Supplying the Pathname

The caller is responsible for obtaining the current pathname from the application's routing layer. Pass the pathname directly to the hook or resolver; do not include a full origin when the goal is to match application navigation.

### Defining Menu Matches

Use `href` for ordinary section roots. Use `match` when a menu should own additional internal paths or when its visible destination is not the section's canonical root. Keep match entries as path-like values so that the module's normalization rules can be applied consistently.

### Preserving Memoization

Because the hook's dependency list contains the `menus` array by reference, callers that construct menus during render should preserve the array reference where practical. Stable references avoid recalculating the same pure resolution unnecessarily. A recalculation is still safe because the resolver has no side effects.

### Handling No Active Section

A `null` result is expected when the current page is outside the supplied top-level menu set, when the pathname is not internal, or when all menu candidates are invalid or external. Consumers should render an unselected state rather than treating `null` as an error.

## Complexity and Performance

Let `M` be the number of menus and `P` be the total number of effective candidate prefixes across those menus. Resolution performs one normalization and boundary comparison per candidate, so the time complexity is `O(P)`. The algorithm stores only the current winning menu id and prefix length, giving `O(1)` additional space beyond the input collection.

The hook adds React's memoization behavior but does not change the algorithmic complexity of resolution.

## Reliability Considerations

- Matching is segment-aware, preventing false positives caused by shared string prefixes.
- External URLs are excluded, so a local section cannot become active because of a link to another site.
- Query and fragment components do not change section ownership.
- The pure resolver is straightforward to exercise with table-driven tests because it has no browser or React runtime dependency.
- The hook delegates all policy to the pure resolver, keeping UI behavior aligned with non-React consumers.

## Related Shared Types

The module depends on the `NavMenu` type from the shared OpenFrame Frontend Core navigation types. The module tree identifies that type family under the navigation types area of the same artifact. This page documents only the active-section behavior; menu construction and application-specific routing remain responsibilities of the consuming application.

## Source Reference

- [OpenFrame Frontend Core `use-active-section.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/ui/use-active-section.ts)
