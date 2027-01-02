# State Api Params Hooks

The State Api Params Hooks module provides typed URL state management for REST API screens. Its central hook, `useApiParams`, reads query-string values through a manually declared parameter schema, converts them to application types, exposes stable parameter objects for React consumers, and writes changes back through the application's navigation adapter.

The implementation is supplied by the OpenFrame frontend core library and consumed by this frontend application. The source file is [use-api-params.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/state/use-api-params.ts).

## Purpose and Scope

State Api Params Hooks is intended for URL-backed state that drives REST requests without requiring a GraphQL query document. It supports:

- Schema-driven parsing of strings, numbers, integers, booleans, arrays, and objects.
- TypeScript inference for values returned by the hook and values accepted by setters.
- URL synchronization through push or replace navigation.
- Preservation of query parameters owned by other parts of a page.
- Optional prefixes for multiple independent tables or views on one route.
- Resetting pagination or other dependent keys when filters change.
- Stable object, array, and callback references for React memoization.
- A `pendingParams` snapshot representing the latest local navigation intent before the router commits it.

It is a state adapter rather than a data-fetching client. Consumers use `urlSearchParams` or `params` to construct a REST request, while the hook owns URL parsing, serialization, and navigation.

## Architectural Position

The hook sits between route navigation, the shared search-parameter utilities, and REST-facing UI code. The schema is the contract that connects URL names to typed values.

```mermaid
flowchart LR
    BrowserUrl["Browser URL query string"] --> Navigation["Navigation adapter"]
    Navigation --> ApiParams["useApiParams hook"]
    Schema["Manual ParamSchema"] --> ApiParams
    ApiParams --> ParsedState["Typed params"]
    ApiParams --> PendingState["pendingParams"]
    ApiParams --> RequestParams["urlSearchParams"]
    RequestParams --> RestClient["REST request builder"]
    ApiParams --> SearchUtils["Search-parameter utilities"]
    SearchUtils --> ApiParams
    RestClient --> ApiEndpoint["REST API endpoint"]
```

The implementation imports the navigation adapter from the frontend core embed shims and delegates encoding and inclusion decisions to search-parameter utilities. It also uses the shared flattened-parameter shape when deciding whether a value belongs in a URL.

## Core API

### UseApiParamsOptions

`UseApiParamsOptions` controls how the hook interprets and writes URL state.

| Option | Type | Behavior |
| --- | --- | --- |
| `debug` | `boolean` | Logs parsed values, URL writes, and resets to the console. |
| `absent` | `'undefined' \| 'null'` | Chooses the value returned for an absent scalar without a declared default. |
| `prefix` | `string` | Adds a camel-cased prefix to URL keys while retaining schema-style keys in `params` and setters. |
| `resetKeys` | `readonly string[]` | Lists keys that are removed in the same navigation when another managed parameter changes. |
| `resetHistory` | `'push' \| 'replace'` | Selects the history behavior for an automatic reset of a present reset key. Defaults to `replace`. |

For example, a `prefix` of `cve` maps the schema key `search` to the URL key `cveSearch`. This allows multiple independent stateful views to share one route without colliding.

### UseApiParamsReturn

The hook returns the following values and operations:

| Member | Description |
| --- | --- |
| `params` | The committed, schema-parsed values represented by the current URL. |
| `pendingParams` | The parsed values from the latest write issued by this hook while navigation is still pending, or `params` when no write is in flight. |
| `urlSearchParams` | A `URLSearchParams` instance containing included values in the schema's key space, suitable for fetch or Axios request construction. |
| `setParam(key, value, options?)` | Updates one schema parameter with key- and value-level TypeScript checking. |
| `setParams(updates, options?)` | Updates several schema parameters in one URL write. |
| `clearParams(keys, options?)` | Removes selected schema parameters. |
| `resetParams()` | Clears all query parameters for an unprefixed hook, or only this hook's schema keys for a prefixed hook. |

`ApiParamsWriteOptions.history` accepts `replace` or `push`. Replace is the default because filter changes generally should not create browser-history noise. A page movement or other navigation that should be undoable can request `push`.

## Schema and Type Inference

The schema is a `ParamSchema` object whose entries declare a parameter type and may provide defaults, requiredness, and additional validation constraints supported by the shared search-parameter utilities.

```typescript
const schema = {
  search: { type: 'string', default: '' },
  page: { type: 'number', default: 1 },
  includeArchived: { type: 'boolean', default: false },
  tags: { type: 'array', default: [] },
} as const;

const { params, setParam, urlSearchParams } = useApiParams(schema);

setParam('page', 2);
setParam('tags', ['security', 'laptop']);

fetch(`/api/items?${urlSearchParams.toString()}`);
```

`InferParamsFromSchema<TSchema>` maps schema entries to output types:

- `string` becomes `string`.
- `number` and `int` become `number`.
- `boolean` becomes `boolean`.
- `array` becomes `string[]`.
- `object` becomes `Record<string, unknown>`.

`InferInputParamsFromSchema<TSchema>` is intentionally more permissive for writes. Scalar inputs can be `null` or `undefined`, and array inputs can contain nullable entries. Those empty values are filtered by the URL inclusion rules rather than being sent as literal query values.

`ParamValue` is the general value union used by the serializer. It includes scalar values, string arrays, nullable array entries, objects, `null`, and `undefined`.

## Read Path

On each render, the hook performs a value-oriented read pipeline:

1. It obtains the current search string from the navigation adapter.
2. It stabilizes the schema by serialized content so inline object literals do not cause unnecessary downstream churn.
3. It builds a prefixed URL schema when `prefix` is present.
4. It parses the URL with `parseSchemaParams`, applying the configured absent-value behavior and schema defaults or constraints.
5. It maps prefixed URL names back to the schema's unprefixed names.
6. It reuses unchanged array references from the last committed parameter object.
7. It exposes the resulting object as `params`.

The parser is the single source of truth for both committed values and pending values. This prevents a URL value from being interpreted differently before and after navigation, especially when defaults or bounds are involved.

```mermaid
flowchart TD
    Url["Current search string"] --> PrefixSchema["Build URL schema"]
    SchemaInput["ParamSchema"] --> PrefixSchema
    PrefixSchema --> Parse["parseSchemaParams"]
    Url --> Parse
    Parse --> Rename["Map prefixed names to schema names"]
    Rename --> Reuse["Reuse unchanged array references"]
    Reuse --> Params["params"]
```

### Absent Values and Defaults

An absent scalar with no declared default is returned as `undefined` by default. Passing `absent: 'null'` changes that behavior to `null`. Declared defaults are applied by the shared schema parser.

Values that should not be represented in the URL, including empty values and values equal to a schema default where the shared inclusion rules say so, are omitted from `urlSearchParams` and from writes. This keeps URLs canonical and prevents a default value from producing a redundant query key.

### Array Values

Arrays are represented by repeated query keys. For example, an array with two values is serialized as two occurrences of the same key. When a URL is parsed, the hook retains a previous array instance if its shallow string, number, or boolean contents are unchanged. This keeps dependencies such as `params.tags` stable across unrelated URL changes.

## Write Path

All write methods eventually call the internal URL update operation. The operation:

1. Starts from the latest URL issued by this hook, if a previous navigation has not committed; otherwise it starts from the committed search string.
2. Removes keys explicitly requested for clearing.
3. Removes schema keys being replaced.
4. Adds the new included values, repeating array keys when necessary.
5. Applies `resetKeys` if a managed parameter changed.
6. Skips navigation when the resulting query string is identical to the base URL.
7. Queues the resulting URL as pending intent.
8. Calls router `push` or `replace` with scrolling disabled.

Unmanaged query parameters are preserved. Managed keys are only removed or rewritten when they belong to the hook's schema or are explicitly reset.

```mermaid
flowchart TD
    Write["setParam, setParams, or clearParams"] --> Normalize["Apply schema inclusion rules"]
    Normalize --> Base["Use latest pending URL or committed URL"]
    Base --> Merge["Replace managed keys and preserve external keys"]
    Merge --> Reset["Clear dependent reset keys when needed"]
    Reset --> NoOp{{"URL changed?"}}
    NoOp -->|"No"| Stop["Skip navigation"]
    NoOp -->|"Yes"| Queue["Queue pending URL"]
    Queue --> History{{"Push requested?"}}
    History -->|"Yes"| Push["router.push"]
    History -->|"No"| Replace["router.replace"]
```

### Single-Parameter Writes

`setParam` validates that the key exists in the stabilized schema. Unknown keys produce a warning and do not navigate. If the value should be omitted, the key is removed; otherwise the value is serialized and merged into the URL.

### Batch Writes

`setParams` applies the same inclusion rule to every supplied update and performs one navigation. This is preferable when several controls change together because it avoids intermediate URLs and combines reset behavior into one operation.

### Clearing Values

`clearParams` removes only the specified schema keys. It can optionally use `history: 'push'`, although replacement is the default.

### Resetting Values

For an unprefixed hook, `resetParams` replaces the current route with its pathname, clearing the full query string. For a prefixed hook, it removes only keys generated from that hook's schema and preserves query state belonging to other views.

## Pending Intent and Navigation Races

Router navigation is asynchronous. The committed URL can therefore temporarily lag behind a user's latest interaction. State Api Params Hooks addresses this with a queue of serialized URLs:

- Each non-no-op write is appended to the queue.
- The queue tail is mirrored into React state so rendering consumers can observe it safely.
- `pendingParams` parses the queue tail with the same parser used for `params`.
- When the router commits a queued URL, the matching entry and earlier entries are removed.
- A commit that matches no queued entry is treated as a foreign navigation, such as browser Back or Forward, and invalidates the queue.
- A later write rebases on the latest locally issued URL, preventing rapid writes from losing earlier changes.

```mermaid
sequenceDiagram
    participant User as User interaction
    participant Hook as useApiParams
    participant Router as Navigation adapter
    participant Url as Committed URL
    User->>Hook: setParams(new filters)
    Hook->>Hook: Queue serialized intent
    Hook-->>User: pendingParams shows latest intent
    Hook->>Router: replace URL
    Router->>Url: Commit navigation
    Url-->>Hook: New search string
    Hook->>Hook: Drain matching queue entry
    Hook-->>User: params reflects committed URL
```

This distinction is useful for adapters that need to compare the latest user intent with server or request state while a route transition is in flight.

## Prefixes and Reset Keys

### Prefixes

Prefixes are applied only to URL names. The public object remains expressed in schema names, so the consumer does not need to know how the route namespaces the state.

```typescript
const { params, setParam } = useApiParams(
  {
    search: { type: 'string', default: '' },
    cursor: { type: 'string' },
  },
  { prefix: 'cve' },
);

setParam('search', 'kernel');
```

The resulting URL uses `cveSearch`, while `params.search` and `setParam('search', ...)` remain unchanged from the consumer's perspective.

### Reset Keys

A common pattern is a filter-controlled list with a cursor or page key. Configure the cursor as a reset key so changing filters removes the stale cursor in the same navigation:

```typescript
const state = useApiParams(
  {
    search: { type: 'string', default: '' },
    status: { type: 'string', default: 'open' },
  },
  {
    resetKeys: ['cursor'],
    resetHistory: 'replace',
  },
);
```

Reset keys do not need to be present in the hook's schema. The current implementation removes them by their URL names when a managed key changes. With the default reset history, the filter change and cursor removal are one replacement navigation. Setting `history: 'push'` on a write overrides the default write history for that operation.

## React Reference Stability

Reference stability is a deliberate part of the hook's contract:

- The schema is stabilized by its JSON-serialized content.
- Parsed parameter objects are reused when the URL and schema content have not changed.
- Unchanged array fields reuse their previous committed array reference.
- Setter callbacks depend on value-stable inputs and do not churn on ordinary parent re-renders.
- `urlSearchParams` is memoized from the stable parameter state.

This allows consumers to safely use `params`, array fields, and setter callbacks in `useMemo` and `useEffect` dependency lists without adding defensive serialization at every call site.

The stability logic uses React state adjustments during render rather than mutating refs that could be observed from a render attempt later discarded by concurrent React. The pending queue remains mutable internally, while its tail is mirrored into state for render output.

## REST Request Integration

The hook does not issue the REST request itself. A consumer can pass the generated query string to a request client:

```typescript
const { params, urlSearchParams } = useApiParams({
  search: { type: 'string', default: '' },
  page: { type: 'number', default: 1 },
  tags: { type: 'array', default: [] },
});

const requestUrl = `/api/items?${urlSearchParams.toString()}`;

void fetch(requestUrl);
```

Use `params` when application logic needs typed values, and use `urlSearchParams` when constructing a request. The latter reflects the schema's canonical inclusion and serialization rules rather than blindly serializing every property.

## Error and Edge-Case Behavior

- Unknown keys passed to `setParam` or `setParams` are ignored after a warning.
- A write that produces the current URL is a no-op and is not queued.
- Null, undefined, empty, and default-equivalent values follow shared URL inclusion rules and are generally removed rather than serialized.
- Array values are serialized as repeated keys.
- Object values are serialized by the shared search-parameter utility's object encoding behavior.
- External query keys survive writes unless they are explicitly named as reset keys or are managed by the hook's schema.
- A foreign navigation invalidates pending local writes so future updates do not rebase on stale intent.
- Debug output is disabled unless `debug` is enabled.

## Usage Guidance

1. Define the schema near the view that owns the URL state.
2. Give stable, user-facing defaults to filters and pagination controls where appropriate.
3. Use `setParams` for coordinated filter changes.
4. Use `push` for navigations users should be able to undo with Back, such as deliberate page changes.
5. Use `replace` for transient filter edits and automatic cursor resets.
6. Add a prefix when multiple instances of the same kind of state share a route.
7. Add cursor or page keys to `resetKeys` when changing filters invalidates them.
8. Use `pendingParams` when a request adapter must react to the latest click before navigation commits.
9. Avoid independently re-implementing query-string coercion or omission rules; those decisions belong to the hook and its shared search-parameter utilities.

## Relationship to Neighboring State Modules

The module tree places State Api Params Hooks beside related state utilities supplied by the same frontend core library:

- The state flatten-schema hooks provide flattened parameter metadata reused by this hook.
- The state URL converter hooks provide lower-level URL and variable conversion helpers for broader state workflows.
- The state GraphQL parser and introspection hooks support GraphQL-driven state, whereas State Api Params Hooks uses an explicit REST schema.
- The state query params hooks provide query-parameter state for other query-oriented use cases.
- The state cursor pager hooks build cursor-navigation behavior on top of URL state patterns.

Those modules are complementary. State Api Params Hooks should be selected when the request contract is REST-oriented and can be described by a local `ParamSchema`.

## Source and Ownership

The implementation documented here comes from the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. For exact signatures, implementation details, and source-level changes, consult [use-api-params.ts in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/state/use-api-params.ts).
