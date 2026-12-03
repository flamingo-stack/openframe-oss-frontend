# Loading Standard Engine

The Loading Standard Engine is the static-analysis engine behind the Loading Standard gate in `openframe-frontend-core`. It parses TypeScript and TSX source with the TypeScript compiler API, builds a project-wide index of declarations and hooks, resolves imports and local aliases, and reports loading-state violations with file and line locations.

The engine is published by the OpenFrame OSS Library and consumed at runtime by applications that run the loading gate. Its implementation is in [`src/loading-standard/engine.mjs`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/loading-standard/engine.mjs).

## Purpose And Scope

The Loading Standard Engine enforces a consistent loading experience across React-style applications. Its central design rule is that a component owns its loading representation: a parent should render the component inside the loading scope rather than selecting the component's exported skeleton or constructing a competing placeholder.

The engine analyzes component bodies rather than source lines. As a result, it can follow:

- Renamed and namespace imports.
- Local aliases such as `const Card = CardSkeleton`.
- `createElement`, `jsx`, `jsxs`, and `jsxDEV` calls.
- Conditions that span multiple lines.
- Values stored in local variables.
- Data and loading flags returned by query hooks.
- Component declarations located in other indexed files.

It is a gate, not a renderer. It does not modify source files or generate skeleton components. It produces structured findings for a host gate to display or format.

## Architecture Overview

```mermaid
flowchart LR
    HostGate["Host Loading Gate"] --> Engine["Loading Standard Engine"]
    Engine --> TypeScript["TypeScript Compiler API"]
    Engine --> Project["Project Index"]
    Project --> Sources["TypeScript And TSX Sources"]
    Project --> Models["File Models And ASTs"]
    Models --> Rules["Enabled Rule Checks"]
    Rules --> Findings["Structured Findings"]
    Findings --> Formatter["formatFindings"]
    Formatter --> Output["Sorted Text Output"]
```

The engine has four major layers:

1. **Compiler loading** — `loadTypeScript` locates a compatible TypeScript compiler API.
2. **Project indexing** — `Project` discovers source files, parses them lazily, indexes declarations, and computes hook relationships.
3. **AST analysis** — `analyzeProject` and its file-level checks inspect components, JSX, conditions, lists, boundaries, counts, and opt-outs.
4. **Reporting** — findings retain the rule identifier, source path, relative file, line, and explanatory message; `formatFindings` converts them into stable text.

## Core Components

### `loadTypeScript`

`loadTypeScript(from)` resolves the first installed `typescript` package that exposes both `SyntaxKind` and `createSourceFile`. By default it tries:

1. The host process's package location, based on the current working directory.
2. The engine module URL.

The host's compiler is preferred because the library does not ship TypeScript and the host controls the compiler version used by its gate. Failed attempts are collected and included in the thrown error. If no compatible compiler is found, the function throws an error beginning with `loading-standard engine: no TypeScript compiler API to read with`.

### `RULES`

`RULES` is the canonical map from rule identifiers to the short reason printed for a finding. It includes rules for ownership, loading states, Suspense boundaries, skeleton counts, list markings, retired APIs, page code, and opt-outs.

The exported map is also the vocabulary used by configuration and by `formatFindings`. Rule identifiers are stable API values; callers should use the identifiers rather than matching message text.

### `CONFIGS`

`CONFIGS` contains the built-in configurations for the supported repository roles:

- **`frontend`** — analyzes `app`, `components`, `lib`, and `hooks`; identifies route files, screens, and library TSX files as page code where appropriate.
- **`hub`** — runs the boundary-related rules and recognizes `StreamedSection` as a host boundary with a `cached` direct-rendering opt-out.
- **`lib`** — analyzes the library's source trees and exempts the library's own loading primitives, loader implementations, button progress behavior, and one data-table count integration.

A configuration can select rules and trees, provide a `pageCode` classifier, define host boundaries, add file-based exemptions, and narrow analysis to explicit absolute file paths.

### `Project`

`Project` represents the source universe analyzed as one unit. Its constructor accepts trees with directories and optional in-memory `sources`. A tree can be reportable or index-only, allowing installed library code to participate in resolution without producing findings itself.

The project performs these indexing tasks:

- Walks source trees while skipping dependencies, tests, fixtures, stories, dot folders, and declaration files.
- Stores source text and associates every file with its tree.
- Indexes capitalized declarations in `declaredIn`.
- Indexes locally declared hooks in `hooksDeclared`.
- Computes hooks that call `useLoadingScope` directly or indirectly.
- Computes hooks that call recognized query hooks directly or indirectly.
- Computes hooks that use suspending reads.
- Discovers deprecated skeleton exports from JSDoc.

`Project` also resolves relative and `@/` imports, parses TS and TSX with the compiler API, and exposes declaration, alias, component-switch, and loading-mark queries to the analyzer.

### `analyzeProject`

`analyzeProject(project, config)` runs enabled rules over reportable files. It filters files by configured trees, removes rules lifted by matching exemptions, determines page-code behavior, and delegates each selected file to the file analyzer.

Each finding has the following shape:

```typescript
interface LoadingFinding {
  rule: string
  path: string
  file: string
  line: number
  message: string
}
```

The `path` is absolute when analysis is run from disk. The `file` is relative to the tree that owns the finding, which makes output portable between host repositories.

### `formatFindings`

`formatFindings(findings, options)` sorts findings by relative file and line, then formats each one as:

```text
relative/file.tsx:42: explanation [RULE_ID]
```

The optional `separator` changes the separator between the location and message. The default is `: `.

## Project Analysis Flow

```mermaid
sequenceDiagram
    participant Gate as Host Gate
    participant Engine as Loading Standard Engine
    participant Project as Project
    participant TS as TypeScript API
    participant Rules as Rule Analyzer
    participant Formatter as Finding Formatter

    Gate->>Engine: Create Project
    Engine->>Project: Index configured trees
    Project->>TS: Parse source files on demand
    Project->>Project: Resolve imports and hook relationships
    Gate->>Engine: analyzeProject(project, config)
    Engine->>Rules: Analyze reportable files
    Rules-->>Engine: Structured findings
    Gate->>Engine: formatFindings(findings)
    Engine->>Formatter: Sort and format findings
    Formatter-->>Gate: Stable diagnostic text
```

For each file, the analyzer builds a `FileModel`. The model stores the source file, source lines, imports, declaration lookups, and opt-out markers. The analyzer then performs a single AST walk that checks declarations, identifiers, strings, JSX elements, calls, lists, and loading-related conditions.

## Loading Ownership Model

The engine distinguishes between a component that switches on the loading scope and a component that merely receives a loading prop or read flag. This distinction drives `ONE_SWITCH`, `NO_SCOPE_SWITCH`, and `PROP_ONLY_SWITCH`.

```mermaid
flowchart TD
    Parent["Parent Renders Component"] --> Scope["Loading Scope"]
    Scope --> Component["Component Reads useLoadingScope"]
    Component --> LoadingForm["Component-Owned Loading Form"]
    Component --> LoadedForm["Component-Owned Loaded Form"]
    Parent -->|"Incorrect: selects exported skeleton"| Skeleton["Parent-Owned Skeleton"]
    Parent -->|"Incorrect: selects loader or placeholder"| Placeholder["Parent-Owned Placeholder"]
```

The intended pattern is to render the real component within the loading scope. The component then chooses its loading form while preserving one structural owner for the transition.

### `ONE_SWITCH`

Reports a parent rendering a component's skeleton outside the component's module when the component switches itself. It also catches a skeleton primitive used in a parent branch such as `loading ? <Bars /> : <Y />` when `Y` owns the loading switch.

### `NO_SCOPE_SWITCH`

Reports a parent selecting a skeleton or loading component when the represented component does not switch itself. The correction is still to render the component, but the component must implement its own `useLoadingScope()` behavior.

### `PROP_ONLY_SWITCH`

Reports a component that chooses a skeleton only from its own loading prop or query flag and never reads the loading scope. The expected condition combines the scope with the local state, such as `useLoadingScope() || loading`, so the component behaves correctly when embedded in a parent scope.

## Data And Loading Recognition

The engine recognizes query data and loading state by analyzing hook declarations and their call graph.

### Read Data

A read can be direct data such as `data`, a conventional name such as `ticketsData`, a `.data` property, a field of those values, or a value returned from a data hook. A hook is considered a data hook when it calls a recognized query primitive, calls another data hook, or is not declared in the indexed source and has a `use*` name, unless it matches a known non-data hook category.

### Read Flags

Read flags include `isLoading`, `isFetching`, `isRefetching`, `isInitialLoading`, `isPending`, and `loading`. A loading flag is distinguished from action progress: a flag passed to a button's `loading`, `isLoading`, or `disabled` prop is treated as action progress rather than a page loading state.

### Loading Scope

`useLoadingScope` and hooks that call it are treated as scope readers. Scope values can also be carried through locals and boolean expressions such as `scopeLoading || query.isLoading`.

## Rule Families

### Loading-State Rules

These rules prevent blank, ambiguous, or competing loading states:

- **`NOTHING_WHILE_LOADING`** — detects `null`, `false`, blank elements, and equivalent expressions while data is pending.
- **`SPINNER`** — rejects `animate-spin` and read-driven progress icons as screen loading states. `Loader2` and `RefreshCw` remain valid for action progress in the appropriate button context.
- **`LOADER_COMPONENT`** — rejects generic loader components such as `PageLoader`, `ContentLoader`, `DetailLoader`, and `Spinner` as loading states.
- **`LOADING_TEXT`** — rejects waiting copy such as `Loading…`, `Checking...`, and `Please wait...` when used as visible loading UI. Labels, titles, status announcements, and accessibility-only text are exempt.
- **`OWN_PULSE`** — rejects local pulse animations, skeleton colors, and inline pulse or spin animations. The shared skeleton primitives should supply the visual treatment.

### Skeleton And Component Rules

- **`WHOLE_VIEW_SKELETON`** — identifies whole-page, whole-screen, layout, dashboard, editor, catalog, and related skeleton names. The view itself should render within a loading scope instead.
- **`DEPRECATED_SKELETON`** — reports use of a skeleton that the indexed library source marks as deprecated.
- **`FOLD_PROP`** — rejects `fold` because a skeleton should draw its full count through `skeletonCount` or an equivalent standard count.
- **`PAGE_CODE`** — prevents route files and page-code files from declaring or rendering skeletons and primitives. Page code should compose real components and let them own loading behavior.
- **`RETIRED_API`** — reports retired first-paint memory, stand-in data, hold APIs, and retired `StreamedPage` or `StreamedSection` placeholder props.

### Suspense And Boundary Rules

- **`SUSPENSE_FALLBACK`** — reports missing, empty, or blank Suspense fallbacks and `LoadingFallback` components that draw nothing.
- **`HAND_PAIR`** — reports manually paired `Suspense` and `LoadingFallback`, or `LoadingRegion` and `LoadingScope` / `LoadingWhen`. The standardized wrapper should be used.
- **`RAW_SUSPENSE`** — reports raw Suspense with a custom fallback. `LoadingSuspense` owns the standard fallback relationship.
- **`PAGE_BOUNDARY`** — reports a boundary around an entire page or layout. Static frame content should render immediately; only the component waiting on a read belongs inside the boundary.
- **`BOUNDARY_OWNER`** — validates that `LoadingSuspense` is the root output of the component that waits on a read, wraps exactly one locally declared reader, and does not receive an external fallback.

Host-specific boundaries can be configured through `boundaries`. A boundary attribute is considered disabled only when it is explicitly set to the literal `false`; a bare attribute or a dynamic value means the boundary remains active.

### Count And List Rules

The engine treats loading counts as layout contracts. Counts should name their source rather than silently embedding a visual guess.

Accepted count sources include page-size names, limit names, `first`, and declared constants containing `_SKELETON_`. Counts passed through component props are checked where the caller supplies them.

- **`TYPED_COUNT`** — reports literal counts, literal defaults, literal-length arrays, and similar hard-coded values.
- **`COUNT_SOURCE`** — reports counts computed by an opaque call, a response total, or another expression that names neither a page size, limit, nor skeleton-count constant.
- **`COUNT_CAP`** — reports a page size or limit capped by a fold, screen count, arbitrary constant, or similar safety cap. A paged loading list should draw its full page.
- **`HIDDEN_ITEMS`** — reports loading items hidden at a breakpoint, hidden after an `nth-child` threshold, or omitted by an index condition.
- **`ITEM_MARK`** — requires loading-list items and their loaded counterparts to carry `data-loading-item`, `loadingItemProps`, `listItem`, or `listItems` semantics.
- **`OPTIONAL_MARK`** — requires record-dependent regions omitted during loading to carry `data-loading-optional` when the component otherwise switches on the loading scope.

The analyzer recognizes `LoadingItems`, `Array.from`, `Array(n)`, spread arrays, and sequential numeric arrays used with `map`. It excludes cell counts such as `columns` and `cells`, and treats ordinary text line counts separately when each item is a skeleton line.

## Boundary And Loading Data Flow

```mermaid
flowchart TD
    Read["Query Or Suspense Read"] --> Pending{"Read Pending?"}
    Pending -->|"Yes"| Boundary["LoadingSuspense Or Loading Scope"]
    Pending -->|"No"| Loaded["Loaded Component Form"]
    Boundary --> Owner["Component Owns Loading Form"]
    Owner --> Counts["Named Page Or Skeleton Count"]
    Counts --> Items["Marked Loading Items"]
    Items --> FullWidth["Full Count At Every Width"]
    Loaded --> Optional["Optional Regions Marked When Needed"]
```

This model preserves layout stability: the same component owns both states, loading lists retain their declared height, and optional record fields are explicit rather than silently disappearing.

## Configuration And Exemptions

`analyzeProject` accepts a configuration object with these important fields:

| Field | Purpose |
| --- | --- |
| `rules` | Enables a subset of rule identifiers. |
| `trees` | Restricts analysis to configured tree names or relative subtrees. |
| `pageCode` | Classifies files and determines whether exported component skeletons may be rendered there. |
| `boundaries` | Declares host boundary components and their direct-rendering attribute. |
| `exempt` | Lifts named rules for files matching a regular expression. |
| `files` | Narrows one run to explicit file paths. |

Exemptions are intentionally file-scoped and rule-scoped. The library configuration uses them for implementation details that define the loading primitives themselves and for integrations whose count or ownership semantics cannot be inferred from the host boundary.

## Opt-Out Markers

The only supported opt-out form is a single rule-scoped marker with a reason:

```typescript
// loading-standard-ok(RULE_ID): explain why this deliberate exception is safe
```

A marker applies to its own line, or to the following line when placed alone directly above it. The engine records whether a marker actually lifted a finding. Invalid syntax, missing reasons, unknown rules, rules that are disabled for the file, and unused markers produce an `OPT_OUT` finding.

## Integration Guidance

A host gate should:

1. Resolve the engine from the installed OpenFrame frontend-core artifact.
2. Load the host's TypeScript compiler through `loadTypeScript`'s normal resolution order.
3. Construct a `Project` containing reportable host trees and any index-only dependency trees.
4. Select a configuration or pass equivalent rule, tree, page-code, boundary, and exemption settings.
5. Call `analyzeProject` once for the project.
6. Present structured findings or call `formatFindings` for command-line output.

The engine does not require a separate runtime service. Its inputs are source files and configuration, and its output is deterministic diagnostic data for the host's check command.

## Maintenance Considerations

When changing the engine:

- Add or update the rule identifier in `RULES` before implementing reporting behavior.
- Keep the rule description aligned with the rule's actual AST behavior.
- Preserve alias and import resolution when adding syntax support.
- Consider both TS and TSX parsing paths.
- Ensure an allowed form is explicitly excluded rather than relying on message-level filtering.
- Update the relevant host configuration when adding a boundary, tree, or exemption.
- Keep findings tied to AST nodes so file and line information remains actionable.
- Prefer source-level tests and in-memory `Project` trees for focused analyzer cases.

## Summary

The Loading Standard Engine provides one project-wide, compiler-backed interpretation of loading conventions. `loadTypeScript` supplies the compiler API, `Project` builds the cross-file semantic index, `analyzeProject` applies the configured rules, and `formatFindings` produces stable diagnostics. Together they enforce component-owned loading states, standard Suspense boundaries, named skeleton counts, stable loading-list geometry, and explicit exceptions across OpenFrame applications.
