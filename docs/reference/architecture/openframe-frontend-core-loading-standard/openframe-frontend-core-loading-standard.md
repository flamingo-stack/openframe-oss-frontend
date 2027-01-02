# Openframe Frontend Core Loading Standard

## Purpose

The Openframe Frontend Core Loading Standard module provides the shared static-analysis engine used to enforce loading-state behavior across OpenFrame frontend applications. It is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and consumed at runtime by this repository's web application gates.

The standard is intentionally component-oriented rather than line-oriented. It parses TypeScript and TSX with the TypeScript compiler API, follows imports and local aliases, resolves loading and data values through locals, and reports findings with a rule identifier, file path, and source line.

The module consists of two source files in the upstream OpenFrame OSS Library:

- [Loading Standard Engine](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/loading-standard/engine.mjs) — project loading, AST analysis, configuration, rule execution, and finding formatting.
- [Loading Standard Rule Examples](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/loading-standard/rule-examples.mjs) — executable failing and passing fixtures for the rule contract.

## Module Position In The System

The Openframe Frontend Core Loading Standard is not a UI component library. It is a reusable quality gate assembled by host applications and test suites. The frontend repository supplies source trees and host configuration, while the upstream library supplies the analysis semantics and loading primitives that the rules recognize.

The repository ecosystem identifies the upstream dependency as the pinned npm artifact `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library. The frontend also consumes the pinned Rust artifacts `openframe_common` and `async_nats`; those transport and common-library dependencies are adjacent runtime dependencies, not implementation dependencies of the loading-standard analyzer itself.

```mermaid
flowchart LR
    HostGate["Frontend Gate or Test"] --> Engine["Loading Standard Engine"]
    Engine --> TypeScript["TypeScript Compiler API"]
    Engine --> SourceTrees["Configured Source Trees"]
    Engine --> Findings["Sorted Rule Findings"]
    Fixtures["Rule Examples"] --> Engine
    Engine --> LoadingPrimitives["Loading Scope and Skeleton Conventions"]
```

## Architecture Overview

The engine has four main responsibilities:

1. **Load and index a project** — discover source files, retain source text, associate files with configured trees, index declarations, and resolve relative or alias imports.
2. **Build semantic models** — parse TS and TSX files, resolve bindings and aliases, identify hooks that read data or loading scope, and detect deprecated skeleton exports.
3. **Analyze source structure** — inspect component declarations, JSX elements, conditions, loading lists, Suspense boundaries, data containers, and page-code files.
4. **Produce stable output** — deduplicate findings and format them in path-and-line order for CI output.

```mermaid
flowchart TD
    ProjectInput["Project Trees"] --> ProjectModel["Project Model"]
    ProjectModel --> FileModel["Per File AST Model"]
    ProjectModel --> HookIndex["Data and Scope Hook Index"]
    ProjectModel --> DeclarationIndex["Declaration and Import Index"]
    FileModel --> Analyzer["Rule Analyzer"]
    HookIndex --> Analyzer
    DeclarationIndex --> Analyzer
    Config["Host Configuration"] --> Analyzer
    Analyzer --> Findings["Finding Objects"]
    Findings --> Formatter["formatFindings"]
    Formatter --> GateOutput["CI or Test Output"]
```

## Core Components

### Engine Constants And Types

- `CONFIGS` defines the standard configurations for the frontend, hub, and library contexts. Each configuration controls enabled rules, scanned trees, page-code classification, host boundaries, host data containers, and file exemptions.
- `DATA_CONTAINERS` lists library-owned components whose loaded height must be preserved by passing a loading state. Examples include `DataTable.Body`, `AdminContentCardGrid`, `QueryReportTable`, `LogsList`, and `UnifiedPagination`.
- `RULES` maps every rule identifier to the explanation printed with a finding.
- `Project` owns the source tree, source text, parsed source files, declaration index, hook indexes, module resolution, and semantic queries used by the analyzer.

### Project Loading

`Project` accepts trees with directories and optional in-memory source maps. This supports both real repository analysis and compact fixture projects. During construction it:

- Resolves tree roots to absolute paths.
- Walks TypeScript and TSX files while excluding dependencies, tests, stories, fixtures, declaration files, and hidden directories.
- Caches source text and tree ownership.
- Indexes capitalized declarations and declared hooks.
- Computes fixed-point sets for loading-scope hooks, data hooks, and suspending hooks.
- Reads JSDoc deprecation markers for exported component skeletons.

`loadTypeScript` resolves the first TypeScript installation with a usable compiler API. It first checks the host process location and then the installed library location. This lets the host's compiler version control parsing while keeping the engine free of a bundled compiler dependency.

### File And Binding Resolution

The internal file model parses each source file using the TypeScript compiler API and records imports, aliases, namespace imports, source lines, and rule opt-outs. It resolves names such as:

- An aliased import, such as `ChildSkeleton as Bars`.
- A local alias, such as `const Placeholder = Bars`.
- A namespace member, such as `Components.Child`.
- A JSX element or `createElement` call.

This resolution is important because the standard evaluates the component or primitive a name represents, not merely the spelling used at the call site.

### Hook And Data Semantics

The project model classifies hooks through call relationships rather than only by names. A hook is treated as a data hook when it calls a recognized query primitive, calls another data hook, or is not declared in the indexed source. Routing, context, mutation, form, gate, flag, and loading-scope hooks are excluded from data classification.

The model separately tracks hooks that call `useLoadingScope` and hooks that use suspending reads. This distinction allows the analyzer to tell the difference between:

- A component that owns its loading form.
- A component that only switches on a prop or query flag.
- A component whose read suspends and therefore does not need an empty interim state.

## Loading-Standard Rules

The engine exposes the following rule families. Each finding includes the rule identifier in square brackets after the human-readable message.

### Component Ownership Rules

- `ONE_SWITCH` prevents a parent from rendering a child component's skeleton when the child already switches on the loading scope.
- `NO_SCOPE_SWITCH` prevents a parent from selecting a skeleton for a component that does not own a loading-scope switch. The component should render its loaded form inside the loading scope instead.
- `PROP_ONLY_SWITCH` requires a component that accepts a loading prop or reads its own query flag to combine that state with `useLoadingScope()`.
- `WHOLE_VIEW_SKELETON` rejects view-level skeleton declarations such as `SettingsFormSkeleton` or `DeviceLayoutSkeleton`. The view itself should render in a loading scope.
- `DEPRECATED_SKELETON` rejects use of skeleton exports marked deprecated in the library source.
- `PAGE_CODE` keeps route files and designated page code from directly drawing skeleton primitives or exported component skeletons.

### Empty-State And Visual Loading Rules

- `NOTHING_WHILE_LOADING` rejects `null`, `false`, blank boxes, and equivalent empty branches while a read is pending.
- `SPINNER` reserves spinning icons for action progress and rejects them as read-loading states.
- `LOADER_COMPONENT` rejects generic loader components used as loading states.
- `LOADING_TEXT` rejects visible waiting copy such as `Loading devices…` and loading placeholders.
- `OWN_PULSE` rejects locally defined pulse animations and skeleton colors so the shared skeleton system remains the single visual implementation.
- `RETIRED_API` rejects first-paint memory, stand-in data, retired `Hold` names, and retired `StreamedPage` placeholder props.

The analyzer exempts accessibility announcements, action progress indicators, off-screen modal or toast content, explicit error states, and other cases documented by the engine's rule semantics.

### Suspense And Boundary Rules

- `SUSPENSE_FALLBACK` requires a meaningful fallback and rejects empty Suspense fallbacks.
- `RAW_SUSPENSE` requires `LoadingSuspense` instead of a hand-built Suspense fallback.
- `HAND_PAIR` rejects manually paired `Suspense` plus `LoadingFallback` or `LoadingRegion` plus `LoadingScope` constructs.
- `PAGE_BOUNDARY` prevents an entire route page or layout from being enclosed by one boundary. Static frame content should render immediately, while only the component that waits on a read belongs inside the boundary.
- `BOUNDARY_OWNER` requires a component's own boundary to be the component's root and to wrap exactly one reader declared in the same file. A parent should render that component without adding another boundary around it.

### Skeleton Geometry And List Rules

- `FOLD_PROP` rejects `fold`; skeletons should use their complete count through `skeletonCount` or an equivalent named source.
- `TYPED_COUNT` rejects literals and literal defaults used as skeleton counts.
- `COUNT_SOURCE` requires a count to identify a page size, limit, `first`, or named `*_SKELETON_*` constant.
- `COUNT_CAP` rejects capping a loading list to a fold, screen, or visible count when the loaded list has a full page.
- `HIDDEN_ITEMS` rejects breakpoint-hidden loading items and lists that return nothing after a threshold.
- `ITEM_MARK` requires loading and loaded list items to carry `data-loading-item`, `loadingItemProps`, `listItem`, or `listItems` metadata.
- `OPTIONAL_MARK` requires a shared region omitted during loading to carry `data-loading-optional` when it is genuinely optional.

The count analysis follows aliases, object fields, arithmetic, conditional expressions, `Math.min`, `Array.from`, `Array`, index lists, and `LoadingItems`. It distinguishes a page-size source from a typed literal, an arbitrary computed source, and a safety cap.

### Data Container And Pagination Rules

- `LOADING_PROP` requires a recognized data container to receive the read's loading state when it is rendered by a component that reads data.
- `PAGER_RESERVE` requires `UnifiedPagination` to use `reserveSpace`, preventing content above a one-page result from shifting when the pager disappears.

## Analysis Flow

The analysis entry point is `analyzeProject(project, config)`. It selects reportable paths, applies tree filters and file exemptions, derives the active rule set, classifies page code, and delegates each file to the file analyzer.

For each file, the analyzer:

1. Creates a semantic file model.
2. Walks declarations and records components, count defaults, retired APIs, and whole-view skeletons.
3. Resolves JSX tags, `createElement` calls, imports, aliases, and registry slots.
4. Checks loading branches, data containers, list counts, item marks, Suspense usage, boundaries, and page-code restrictions.
5. Evaluates rule-scoped opt-outs.
6. Deduplicates findings by rule, line, and detail.

```mermaid
flowchart TD
    Start["Start Analysis"] --> SelectFiles["Select Reportable Files"]
    SelectFiles --> ApplyConfig["Apply Trees and Exemptions"]
    ApplyConfig --> Parse["Parse TypeScript or TSX"]
    Parse --> Resolve["Resolve Imports, Aliases, Hooks, and Components"]
    Resolve --> Inspect["Inspect Loading Forms and Data Reads"]
    Inspect --> CheckRules["Run Active Rules"]
    CheckRules --> OptOuts["Apply Rule-Scoped Opt-Outs"]
    OptOuts --> Deduplicate["Deduplicate Findings"]
    Deduplicate --> Format["Format Findings"]
```

## Host Configurations

### Frontend Configuration

`CONFIGS.frontend` runs all rules across the `app`, `components`, `lib`, and `hooks` trees. Its page-code classifier recognizes:

- Route files such as `page.tsx`, `layout.tsx`, `loading.tsx`, `template.tsx`, `not-found.tsx`, and `error.tsx`.
- Other TSX files in route folders.
- Screen files ending in `-page.tsx`, `-page-client.tsx`, or `-page-ssr.tsx`.
- Every TSX file under `lib`.

Page code may render application components but must not directly render loading primitives or component skeleton exports.

### Hub Configuration

`CONFIGS.hub` uses the same rule set and page-code model, with additional host knowledge:

- `StreamedSection` is a host boundary, unless its `cached` attribute enables direct rendering.
- `AdminSectionTable`, `StatsCard`, `MetricTrendCard`, and `Timeline` are host data containers.
- Server-side files under `lib` and `app/api` are exempt because they render no loading UI.

### Library Configuration

`CONFIGS.lib` runs the complete rule set while exempting the library's own loading primitives, loader declarations, button action progress, and specific internal table mechanics. These exemptions keep the standard from reporting the implementation of the primitives that the standard itself requires.

## Rule Examples As Executable Contract

`RULE_EXAMPLES` contains at least one failing and one passing source tree for each rule, with additional named examples for nuanced behavior such as:

- A container that has already received a loading prop.
- A component under its own loading scope.
- A literal default that reaches `LoadingItems`.
- A local object field used as a skeleton count.
- A module-level literal list mapped while loading.
- A count derived from a call, response data, or list arithmetic.
- A retired `Hold` component versus the allowed `TextHold` primitive.

The examples are intended to run through the same public analysis entry point as host gates. They therefore serve as regression tests for both detection and the accepted implementation form.

## Findings And Output

Each finding has the shape:

```typescript
{
  rule: string,
  path: string,
  file: string,
  line: number,
  message: string
}
```

`formatFindings` sorts findings by relative file path and then line number. Its default output is compatible with line-oriented CI logs:

```text
components/devices/devices.tsx:42 a spinner as a loading state [SPINNER]
```

A custom separator can be supplied when a host needs a different presentation. The formatter does not alter rule semantics; it only provides deterministic text output.

## Opt-Out Semantics

The only supported opt-out form is rule-scoped and must include a reason:

```typescript
// loading-standard-ok(SPINNER): progress indicator for an upload action
```

The marker applies to its own line, or to the next line when placed alone on a line. It lifts exactly one named rule at that location. The `OPT_OUT` rule reports markers that:

- Omit the rule identifier.
- Name an unknown rule.
- Omit the reason.
- Refer to a rule that is not active for the file.
- Lift no finding.

This makes opt-outs auditable rather than a general suppression mechanism.

## Recommended Loading Pattern

A component should combine the ambient loading scope with any host-provided loading prop, render its own skeleton in the loading branch, and use named page-size constants for repeated loading items.

```tsx
const DEVICES_PAGE_SIZE = 10;

export function Devices({ loading }: { loading?: boolean }) {
  const isLoading = useLoadingScope() || loading;

  if (isLoading) {
    return (
      <LoadingItems count={DEVICES_PAGE_SIZE}>
        {(index: number) => <DeviceRow key={index} data-loading-item />}
      </LoadingItems>
    );
  }

  return <DeviceList />;
}
```

For a Suspense-based reader, the boundary belongs with the component that owns the read and should not be placed around an entire page frame:

```tsx
export function DevicesTable() {
  return (
    <LoadingSuspense label="Loading devices">
      <DevicesTableReader />
    </LoadingSuspense>
  );
}
```

## Maintenance Guidance

When changing this module, preserve the following invariants:

- Keep rule descriptions in `RULES` synchronized with the behavior implemented by the analyzer.
- Add or update a failing and passing fixture in `RULE_EXAMPLES` for every semantic change.
- Prefer AST and binding semantics over line-based matching for new rules.
- Keep host-specific behavior in `CONFIGS` rather than duplicating rule logic.
- Use named page-size, limit, or `*_SKELETON_*` constants for loading counts.
- Treat loading UI as a property of the component that owns the loaded UI, not of its parent.
- Ensure findings remain deterministic through `formatFindings` sorting.

## Related Module Context

The loading standard integrates with the broader Openframe Frontend Core artifact, especially its loading scope, skeleton, Suspense, component, hook, and utility families. Those families are represented in the surrounding module tree, but this module's documented implementation source is limited to the two loading-standard files linked above.
