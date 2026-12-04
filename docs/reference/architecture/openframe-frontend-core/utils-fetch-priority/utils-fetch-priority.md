# Utils Fetch Priority

The Utils Fetch Priority module provides a React-version-aware helper for setting the browser fetch-priority hint on image and iframe elements. It hides the naming difference between React 18 and React 19 or later, allowing application code to request `high`, `low`, or `auto` priority without producing React console warnings.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The source file is [fetch-priority.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/utils/fetch-priority.ts).

## Purpose And Scope

The Utils Fetch Priority module solves a compatibility problem at the React prop boundary:

- React 18 expects the lowercase `fetchpriority` prop.
- React 19 and later expect the camelCase `fetchPriority` prop.
- The browser-facing HTML attribute is ultimately the lowercase `fetchpriority` attribute.
- Passing the wrong spelling causes a React warning even when the requested priority is valid.

The module exposes one public helper, `fetchPriorityProp`, which converts a semantic priority request into the prop object appropriate for the React major version loaded by the application.

## Architecture Overview

The module is intentionally small and has no application state, network calls, or rendering components. React supplies the runtime version, the helper normalizes the caller's input, and the returned object is spread into an image or iframe element by the consuming component.

```mermaid
flowchart LR
    ReactRuntime["React Runtime"] --> VersionDetection["React Major Version Detection"]
    Caller["Image Or Iframe Caller"] --> PriorityInput["Boolean Or Explicit Priority"]
    VersionDetection --> FetchPriorityHelper["fetchPriorityProp"]
    PriorityInput --> FetchPriorityHelper
    FetchPriorityHelper --> ReactProps["Version-Compatible React Prop"]
    ReactProps --> BrowserHint["Canonical fetchpriority Attribute"]
```

### Module Boundary

`fetchPriorityProp` is defined in the shared OpenFrame frontend core library rather than in a page-specific component. This makes the compatibility rule reusable across the applications that consume the library. The current frontend consumes the library through the pinned package URL recorded in the repository ecosystem metadata.

The helper does not:

- Fetch resources or schedule requests itself.
- Change browser connection behavior directly.
- Detect whether an element is an LCP candidate.
- Validate that a particular image or iframe benefits from high priority.
- Replace browser-native loading behavior such as lazy loading.

It only produces the correctly named React prop.

## Public API

### `fetchPriorityProp`

```typescript
fetchPriorityProp(
  priority: boolean | 'high' | 'low' | 'auto' | undefined,
): Record<string, string>
```

The function accepts the following inputs:

| Input | Normalized value | Intended use |
| --- | --- | --- |
| `true` | `'high'` | Mark a likely critical resource as high priority. |
| `false` | `'low'` | Mark a non-critical resource as low priority. |
| `'high'` | `'high'` | Explicit high-priority hint. |
| `'low'` | `'low'` | Explicit low-priority hint. |
| `'auto'` | `'auto'` | Let the browser use its default priority behavior. |
| `undefined` | `'auto'` | Omit a caller-side null check while retaining the DOM default. |

The return value always contains one property and one string value:

- Under React 19 or later: `{ fetchPriority: value }`
- Under React 18: `{ fetchpriority: value }`

The helper's return type is a string-valued record because its purpose is to create an object suitable for prop spreading.

## Runtime Decision Process

React is imported as a module and its major version is read once when the utility module is loaded. The major number is parsed from the first segment of `React.version`. Versions with a major number of 19 or greater select the camelCase prop; all earlier or unparsable versions select the lowercase prop.

```mermaid
flowchart TD
    Start["Call fetchPriorityProp"] --> ReadInput["Read Priority Input"]
    ReadInput --> Normalize["Normalize Boolean Or Undefined"]
    Normalize --> CheckVersion{"React Major Is 19 Or Later?"}
    CheckVersion -->|"Yes"| CamelCase["Return fetchPriority"]
    CheckVersion -->|"No"| LowerCase["Return fetchpriority"]
    CamelCase --> Element["Spread Props Into Element"]
    LowerCase --> Element
    Element --> Browser["Browser Receives fetchpriority Hint"]
```

The version check is not repeated for every call. The module-level decision is stored in `USE_CAMEL_CASE_FETCH_PRIORITY`, so each invocation only needs to normalize the input and select the already-determined key.

## Data Flow And Normalization

The data flow has two independent inputs: the caller's requested priority and the React runtime version. They converge in `fetchPriorityProp`.

```mermaid
sequenceDiagram
    participant Caller as "Consuming Component"
    participant Helper as "fetchPriorityProp"
    participant React as "React Runtime"
    participant Browser as "Browser"
    Caller->>Helper: Provide boolean, explicit value, or undefined
    Helper->>Helper: Normalize input to high, low, or auto
    Helper->>React: Use version-compatible prop name
    React-->>Browser: Render canonical fetchpriority attribute
    Browser-->>Caller: Apply resource fetch hint
```

Normalization rules are deliberately deterministic:

1. `undefined` becomes `'auto'`.
2. A boolean becomes `'high'` when true and `'low'` when false.
3. An explicit string is returned unchanged.
4. The normalized value is paired with the React-version-specific key.

## React Compatibility Behavior

### React 18

React 18 recognizes the lowercase `fetchpriority` prop for this use case. The helper therefore returns an object such as:

```typescript
const props = fetchPriorityProp(true);
// { fetchpriority: 'high' }
```

### React 19 And Later

React 19 and later recognize the camelCase `fetchPriority` prop. The helper returns:

```typescript
const props = fetchPriorityProp(true);
// { fetchPriority: 'high' }
```

Both forms are intended to result in the browser-facing `fetchpriority="high"` attribute while avoiding the warning associated with the spelling rejected by the active React major version.

## Integration Pattern

The expected integration pattern is to spread the returned object onto the target element:

```tsx
<img
  src={heroImageUrl}
  alt="Application hero"
  {...fetchPriorityProp(isLcpCandidate)}
/>
```

The same pattern applies to an iframe:

```tsx
<iframe
  src={embedUrl}
  title="Embedded content"
  {...fetchPriorityProp('low')}
/>
```

The helper should be called at the element boundary where the fetch-priority hint is applied. Keeping the spread close to the element makes the intent visible and prevents each caller from duplicating React-version branching.

## Process Flow For Consumers

A consuming component typically follows this process:

1. Determine whether the resource needs an explicit priority policy.
2. Represent that policy as a boolean or `FetchPriorityValue`.
3. Pass the value to `fetchPriorityProp`.
4. Spread the returned object into the image or iframe props.
5. Allow React to render the compatible attribute spelling.
6. Let the browser interpret the resulting fetch-priority hint.

The utility does not decide step 1. That decision remains part of the consuming component's performance and UX design.

## Design Considerations

### Module-Load Version Detection

React version detection occurs at module load time. This is appropriate for a normal application bundle because the React runtime is stable for the lifetime of the loaded module. It also avoids version checks in every helper invocation.

A consumer that dynamically replaces the React runtime after module initialization would not be supported by this design; the helper would retain the decision made during its initial load.

### Defaulting To `auto`

Treating `undefined` as `'auto'` gives callers a safe spreadable result:

```tsx
<img src={imageUrl} alt="Preview" {...fetchPriorityProp(optionalPriority)} />
```

This avoids conditional object construction and preserves the browser's default behavior when no explicit priority is requested.

### Boolean Convenience And Explicit Values

Boolean input is useful when a component has a simple critical-versus-non-critical decision. The explicit string form is better when the component's API already models the HTML priority vocabulary or must deliberately select `'auto'`.

Neither form guarantees a particular network scheduling outcome. Fetch priority is a browser hint, and the browser may weigh it alongside other loading constraints.

## Failure And Edge-Case Behavior

- If `React.version` is absent or does not begin with a valid numeric major, the parsed value falls back to `0`, selecting the lowercase prop form.
- A boolean is always converted to a valid priority string.
- `undefined` is converted to `'auto'`, never to an omitted property.
- The implementation relies on the declared `FetchPriorityValue` type for explicit values. TypeScript callers therefore receive compile-time protection against unsupported priority strings.
- The helper does not throw for the supported input forms.

## Testing And Verification Guidance

When verifying a consumer of this module, test both the prop shape and the rendered behavior:

1. Mock or run against React 18 and confirm that `fetchPriorityProp(true)` returns a `fetchpriority` key.
2. Mock or run against React 19 or later and confirm that the same call returns a `fetchPriority` key.
3. Verify boolean normalization for `true` and `false`.
4. Verify explicit normalization for `'high'`, `'low'`, and `'auto'`.
5. Verify that `undefined` returns the `'auto'` value.
6. Render the consuming image or iframe and confirm that React emits no fetch-priority naming warning.
7. Confirm that the consuming component still controls related attributes such as `loading`, `alt`, `title`, and `src` independently.

## Operational Summary

Utils Fetch Priority is a compatibility adapter at the boundary between shared frontend code and React's DOM prop conventions. Its single helper converts a caller-friendly priority request into the prop spelling expected by the loaded React major version. The result can be spread into image and iframe elements so applications receive a consistent, warning-free fetch-priority integration without duplicating version-specific logic.
