# Level Rules

The Level Rules module provides the client-side rules engine for role-based access-control level changes. It models per-area access levels, checks whether a role violates backend-defined dependencies, and adjusts related areas when one level changes. The implementation is deliberately aligned with the backend catalogue: the backend remains authoritative, while this module keeps an edit coherent before it is submitted.

The module is implemented in [`level-rules.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/app/%28app%29/settings/roles/utils/level-rules.ts).

## Purpose and Scope

A role assigns an `AccessLevel` to named areas. The supported levels are `NONE`, `VIEW`, and `MANAGE`, ordered from least to most privilege. An omitted area is treated as `NONE`.

Some levels require other areas to meet a minimum level. For example, a dependency can express that `Remote sessions` at `VIEW` or above requires `Devices` at `VIEW` or above. The module supports four related operations:

- Read an area's effective level with `levelOf`.
- Compare levels with `reaches`.
- Find dependencies a role currently breaks with `brokenDependencies`.
- Apply a requested change with `setLevel`, including the dependent changes needed to preserve the selected dependency rules.

The module does not fetch the dependency catalogue, persist roles, or communicate with the backend. Callers supply the catalogue and the list of levels offered for each area.

## Module Architecture

The module is a small, functional rules layer. `Levels` is the role snapshot, `LevelDependency` is the catalogue edge, `LevelRules` supplies the catalogue and area-specific options, and `setLevel` produces a new snapshot plus an audit-friendly list of automatic moves.

```mermaid
flowchart TD
    RoleSnapshot["Levels: area to access level"] --> LevelLookup["levelOf"]
    AccessChange["Requested area and level"] --> SetLevel["setLevel"]
    RuleCatalogue["LevelRules.dependencies"] --> SetLevel
    OfferedLevels["LevelRules.levelsOf"] --> SetLevel
    SetLevel --> UpdatedSnapshot["Updated levels"]
    SetLevel --> MovedChanges["MovedLevel records"]
    RoleSnapshot --> BrokenCheck["brokenDependencies"]
    RuleCatalogue --> BrokenCheck
    BrokenCheck --> Violations["Unmet dependencies"]
```

### Core Types

| Type | Role | Important properties |
| --- | --- | --- |
| `Levels` | Immutable input shape for a role's levels | A read-only record keyed by backend area name; missing keys mean `NONE` |
| `LevelDependency` | One dependency rule | `area` and `level` define when the rule applies; `requiredArea` and `requiredLevel` define what must be met |
| `MovedLevel` | Explanation of an automatic adjustment | Contains the changed `area`, resulting `level`, and the dependency that caused the move |
| `LevelRules` | Inputs required by `setLevel` | The dependency list and `levelsOf`, which returns allowed levels in lowest-first order |

## Level Semantics

### Ordered Access Levels

The private `RANK` map establishes the only ordering used by this module:

| Access level | Rank | Meaning in comparisons |
| --- | ---: | --- |
| `NONE` | 0 | No access |
| `VIEW` | 1 | Read-level access |
| `MANAGE` | 2 | Highest supported level |

`reaches(level, needed)` returns `true` when the rank of `level` is greater than or equal to the rank of `needed`. Consequently, `MANAGE` reaches both `VIEW` and `MANAGE`, while `VIEW` reaches `VIEW` but not `MANAGE`.

### Missing Areas

`levelOf` normalizes an omitted property to `NONE`. This means callers can represent a sparse role without materializing every area, and all dependency checks still have a defined value.

```typescript
const levels = { Devices: 'VIEW' as AccessLevel };

levelOf(levels, 'Devices');
// VIEW

levelOf(levels, 'Remote sessions');
// NONE
```

## Dependency Model

A dependency is evaluated in two parts:

1. `applies` checks whether the triggering area is at or above the dependency's `level`.
2. `isMet` checks whether the required area is at or above `requiredLevel`.

A dependency is broken only when it applies and its requirement is not met. A rule whose triggering area is below its threshold is inert, even if the required area is also below its threshold.

```mermaid
flowchart LR
    TriggerLevel["Current level on area"] --> TriggerCheck{{"At trigger threshold?"}}
    TriggerCheck -->|"No"| Inactive["Dependency does not apply"]
    TriggerCheck -->|"Yes"| RequiredLevel["Current level on required area"]
    RequiredLevel --> RequirementCheck{{"At required threshold?"}}
    RequirementCheck -->|"Yes"| Satisfied["Dependency is met"]
    RequirementCheck -->|"No"| Broken["Dependency is broken"]
```

## Public Operations

### `levelOf`

```typescript
function levelOf(levels: Levels, area: string): AccessLevel
```

Returns the stored level for `area`, or `NONE` when the area is absent. It is the normalization point used by all other operations.

### `reaches`

```typescript
function reaches(level: AccessLevel, needed: AccessLevel): boolean
```

Compares two levels using the rank table. It does not inspect areas or dependencies.

### `brokenDependencies`

```typescript
function brokenDependencies(
  levels: Levels,
  dependencies: readonly LevelDependency[],
): LevelDependency[]
```

Filters the supplied catalogue to dependencies that currently apply but are not met. The returned dependency objects are the original catalogue entries, in catalogue order. The function is observational: it does not mutate `levels` or repair the violations.

This is useful when a role draft needs validation feedback before save. The backend may still reject a role if its catalogue differs from the client input, so the result should be treated as a preflight check rather than an authorization decision.

### `setLevel`

```typescript
function setLevel(
  levels: Levels,
  area: string,
  level: AccessLevel,
  rules: LevelRules,
): { levels: Levels; moved: MovedLevel[] }
```

Creates a new level snapshot with the requested assignment and propagates only the dependency changes associated with that assignment. The original `levels` object is not mutated.

The result contains:

- `levels`: the updated record, including the requested assignment and any propagated moves.
- `moved`: one `MovedLevel` per area that was automatically adjusted. Each record identifies the dependency that caused the adjustment.

The requested area is not added to `moved`; it is the explicit user change rather than an automatic move.

## `setLevel` Processing

`setLevel` first copies the input record and writes the requested level. It then chooses one of two directional propagation strategies by comparing the requested level with the area's previous level.

```mermaid
flowchart TD
    Start["Start with role levels"] --> Copy["Copy levels and set requested area"]
    Copy --> Direction{{"Requested level reaches previous level?"}}
    Direction -->|"Yes"| Raise["Raise required areas"]
    Direction -->|"No"| Lower["Lower dependent areas"]
    Raise --> Result["Return levels and moved records"]
    Lower --> Result
```

### Raising a Level

When the requested level is equal to or higher than the previous level, `raiseNeeds` walks dependencies whose triggering area is the changed area.

For each dependency, it:

1. Checks whether the dependency now applies.
2. Checks whether the required area already meets its threshold.
3. If not, moves the required area to the dependency's `requiredLevel`.
4. Recursively raises the requirements of that required area.

This makes raising transitive. If `Unattended access` needs `Remote sessions`, and `Remote sessions` needs `Devices`, raising `Unattended access` can raise both supporting areas as needed.

The algorithm evaluates the working copy, so a move made earlier in the same operation can cause another dependency to apply or become satisfied.

### Lowering a Level

When the requested level is lower than the previous level, `lowerDependents` walks dependencies whose required area is the changed area.

For each dependent dependency that is now applicable but unmet, it obtains the levels offered for the dependent area from `levelsOf`. It removes offered levels that still reach the dependency's trigger threshold, then selects the last remaining level. Because `levelsOf` must be ordered from lowest to highest, the selected value is the highest offered level that does not activate the unmet dependency. If no such level is offered, it uses `NONE`.

The dependent area is then lowered and the algorithm recursively evaluates dependents of that area. This prevents a lower-level prerequisite from leaving a newly lowered dependent chain inconsistent with the rule catalogue.

```mermaid
flowchart LR
    ChangedPrerequisite["Lowered required area"] --> FindDependents["Find dependencies requiring it"]
    FindDependents --> Applies["Dependent trigger still applies"]
    Applies -->|"No"| Keep["Keep dependent level"]
    Applies -->|"Yes"| CandidateLevels["Read levelsOf dependent area"]
    CandidateLevels --> Choose["Choose highest offered level below trigger"]
    Choose --> MoveDependent["Record MovedLevel"]
    MoveDependent --> Continue["Lower that area's dependents"]
```

## Propagation and Boundaries

The propagation behavior is intentionally local to the changed area and its dependency graph:

- Raising follows requirements outward from the changed trigger area.
- Lowering follows dependents inward from the changed required area.
- A pre-existing violation unrelated to the edit is not repaired by `setLevel`.
- `moved` records automatic changes, allowing a UI to explain why additional areas changed.
- The `Map` used internally de-duplicates moved areas by name. If an area is encountered more than once, its latest computed level and causing dependency replace the previous record.

The dependency catalogue should describe a coherent graph. The implementation recursively follows dependency chains and assumes the supplied rules do not create cycles that continually require contradictory propagation.

## Example: Raising Access

The following dependency chain illustrates a transitive raise:

- `Unattended access` at `VIEW` requires `Remote sessions` at `VIEW`.
- `Remote sessions` at `VIEW` requires `Devices` at `VIEW`.
- The role currently has all three areas at `NONE`.

Setting `Unattended access` to `VIEW` produces `VIEW` for all required areas. The explicit change is not included in `moved`; the two supporting changes are.

```typescript
const dependencies: LevelDependency[] = [
  {
    area: 'Unattended access',
    level: 'VIEW',
    requiredArea: 'Remote sessions',
    requiredLevel: 'VIEW',
  },
  {
    area: 'Remote sessions',
    level: 'VIEW',
    requiredArea: 'Devices',
    requiredLevel: 'VIEW',
  },
];

const result = setLevel(
  {},
  'Unattended access',
  'VIEW',
  {
    dependencies,
    levelsOf: () => ['NONE', 'VIEW', 'MANAGE'],
  },
);

result.levels;
// {
//   'Unattended access': 'VIEW',
//   'Remote sessions': 'VIEW',
//   Devices: 'VIEW',
// }
```

## Example: Lowering Access

Suppose `Remote sessions` at `VIEW` requires `Devices` at `VIEW`, and the current role has both at `VIEW`. Lowering `Devices` to `NONE` leaves the dependency unmet. `lowerDependents` therefore selects the highest offered `Remote sessions` level that is below `VIEW`, which is normally `NONE`.

If an area offers only levels that reach the trigger threshold, the fallback is `NONE`. This is safe for the dependency rule, although callers should ensure `levelsOf` accurately reflects the backend catalogue and UI choices.

## Data Flow in a Role Edit

```mermaid
sequenceDiagram
    participant Editor as Role editor
    participant Rules as Level Rules
    participant Draft as Role draft
    participant Backend as Backend catalogue
    Editor->>Rules: Request area and level
    Rules->>Rules: Copy snapshot and apply request
    Rules->>Rules: Propagate requirements or dependents
    Rules-->>Editor: Updated levels and moved explanations
    Editor->>Draft: Store edited role
    Draft->>Rules: Check brokenDependencies before save
    Rules-->>Draft: Applicable unmet dependencies
    Draft->>Backend: Submit role according to application flow
```

## Integration Guidance

Callers integrating the module should:

1. Use backend area names as the keys in `Levels` and in `LevelDependency`.
2. Pass the backend dependency catalogue rather than duplicating rules in UI components.
3. Return every selectable level from `levelsOf` in ascending order: lowest first.
4. Use `brokenDependencies` for draft feedback and explain `moved` entries when an edit changes related areas.
5. Treat the returned `levels` object as the new draft snapshot and retain the original snapshot if cancel or undo behavior is required.
6. Revalidate before persistence because the backend is the final authority for `LEVEL_DEPENDENCY` constraints.

## Invariants and Edge Cases

- Missing areas behave as `NONE` everywhere.
- Equality counts as reaching: a level at the exact required threshold satisfies the dependency.
- Raising to the same level uses the raising path because `reaches(level, previous)` is true. This can repair newly introduced or previously unmet requirements reachable from that area.
- Lowering can cascade through multiple dependent areas.
- An empty `dependencies` list results in only the requested assignment and no automatic moves.
- An empty list from `levelsOf` causes a dependent fallback to `NONE`.
- The input record is copied shallowly; only the returned record is changed.
- Dependency order can affect which cause is retained when multiple paths move the same area, because moved entries are de-duplicated by area.

## Complexity

For a single call, `setLevel` scans the dependency list during recursive propagation. In a broad or highly connected catalogue, the same list can be visited from multiple recursion points, so its practical cost is proportional to the number of dependency scans encountered along the affected graph. `brokenDependencies` performs one pass over the supplied dependencies.

The module stores only the role snapshot, the catalogue references, and the moves generated during the operation. It does not maintain global state or cache results.

## Testing Considerations

Tests for this module should cover the following observable behavior:

- `levelOf` returns stored levels and defaults missing areas to `NONE`.
- `reaches` respects the `NONE` to `VIEW` to `MANAGE` ordering.
- `brokenDependencies` ignores inactive rules and returns active unmet rules.
- Raising a level raises direct requirements and transitive requirements.
- Lowering a requirement lowers active dependents to the highest allowed non-triggering level.
- A dependent with no safe offered level falls back to `NONE`.
- Unrelated pre-existing violations remain unchanged.
- The original input record is not mutated.
- `moved` contains automatic changes with their dependency causes and does not include the explicitly requested area.

## Summary

Level Rules is the deterministic dependency layer for role-level editing. It converts a sparse area-to-level record into a dependency-aware draft, provides preflight violation detection, and explains automatic changes. The backend catalogue and save validation remain authoritative; this module makes the editor behave predictably and keeps related access levels aligned during a role edit.
