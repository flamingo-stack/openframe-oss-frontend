# Fetch Priority

The Fetch Priority module provides a React-version-aware helper for assigning the HTML `fetchpriority` hint to images and iframes. It lets OpenFrame frontend applications express whether a resource should be fetched with high, low, or default priority without producing React console warnings when the application moves between React major versions.

The module is implemented in the upstream OpenFrame frontend library and is consumed by this repository through `@flamingo-stack/openframe-frontend-core`.

## Purpose

React uses different prop spellings for the same browser fetch-priority hint across major versions:

- React 18 expects the lowercase `fetchpriority` attribute.
- React 19 and later expect the camel-case `fetchPriority` prop.
- The browser-facing DOM attribute remains `fetchpriority`.

`fetchPriorityProp` hides that compatibility boundary. A caller supplies a boolean, an explicit priority value, or `undefined`; the helper returns an object that can be spread onto an image or iframe element using the prop spelling recognized by the loaded React version.

## Module Location and Ownership

- **Upstream source:** [`fetch-priority.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/fetch-priority.ts)
- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Consumed by:** OpenFrame frontend applications in this repository
- **Core component:** `fetchPriorityProp`

The implementation is a utility rather than a rendering component. It does not issue network requests, preload resources, or inspect the rendered DOM. It only constructs the React props object that a caller applies to a supported element.

## Architecture Overview

The module has two decisions: determine the React major version once when the module loads, then normalize the caller's input into an HTML priority value on each invocation.

```mermaid
flowchart TD
    ReactRuntime["Loaded React Runtime"] --> VersionRead["Read React.version"]
    VersionRead --> MajorParse["Parse React Major Version"]
    MajorParse --> PropName["Select Prop Spelling"]
    Caller["Caller Input"] --> Normalize["Normalize Priority Value"]
    PropName --> Build["Build Props Object"]
    Normalize --> Build
    Build --> Element["Image or Iframe Element"]
    Element --> Browser["Browser fetchpriority Attribute"]
```

## Core API

### `fetchPriorityProp`

```typescript
fetchPriorityProp(
  priority: boolean | 'high' | 'low' | 'auto' | undefined,
): Record<string, string>
```

The function returns a one-property object whose key depends on the detected React major version and whose value is always one of the HTML fetch-priority values.

| Input | Normalized Value | Meaning |
| --- | --- | --- |
| `true` | `'high'` | Request that the browser prioritize the resource. |
| `false` | `'low'` | Request that the browser deprioritize the resource. |
| `'high'` | `'high'` | Use an explicit high-priority hint. |
| `'low'` | `'low'` | Use an explicit low-priority hint. |
| `'auto'` | `'auto'` | Let the browser choose the default priority. |
| `undefined` | `'auto'` | Use the browser default without a caller-side null check. |

The accepted explicit values are represented by the exported `FetchPriorityValue` type:

```typescript
type FetchPriorityValue = 'high' | 'low' | 'auto'
```

## React Version Compatibility

The React major version is read from `React.version` at module evaluation time. The implementation parses the first dot-separated segment and treats React major versions 19 and above as camel-case compatible.

```mermaid
flowchart LR
    ReactVersion["React.version"] --> IsReact19["Major version is 19 or later?"]
    IsReact19 -->|"Yes"| CamelCase["Return fetchPriority"]
    IsReact19 -->|"No"| LowerCase["Return fetchpriority"]
    CamelCase --> DOMAttribute["Rendered DOM uses fetchpriority"]
    LowerCase --> DOMAttribute
```

| Loaded React Version | Returned Object Shape |
| --- | --- |
| React 18 or earlier | `{ fetchpriority: value }` |
| React 19 or later | `{ fetchPriority: value }` |
| Missing or malformed version that parses below 19 | `{ fetchpriority: value }` |

This choice is intentionally made once at module load. Individual calls do not repeatedly inspect the React version, so the hot path only normalizes the input and creates a small object.

## Input Normalization Flow

The input normalization order is deterministic:

1. `undefined` becomes `'auto'`.
2. A boolean becomes `'high'` for `true` or `'low'` for `false`.
3. A string priority is returned unchanged after being typed as `FetchPriorityValue`.
4. The normalized value is placed under the React-version-specific key.

```mermaid
flowchart TD
    Input["Priority Input"] --> IsUndefined{{"Is undefined?"}}
    IsUndefined -->|"Yes"| Auto["Use auto"]
    IsUndefined -->|"No"| IsBoolean{{"Is boolean?"}}
    IsBoolean -->|"Yes"| BooleanMap["true becomes high, false becomes low"]
    IsBoolean -->|"No"| Explicit["Use explicit high, low, or auto"]
    Auto --> KeySelection["Select React-compatible key"]
    BooleanMap --> KeySelection
    Explicit --> KeySelection
    KeySelection --> Result["Return one-property props object"]
```

## Usage Pattern

Callers should spread the returned object onto the target element rather than manually choosing between `fetchpriority` and `fetchPriority`.

```tsx
import { fetchPriorityProp } from '@flamingo-stack/openframe-frontend-core/utils/fetch-priority'

function HeroImage({ isLargestContentfulPaintCandidate }: { isLargestContentfulPaintCandidate: boolean }) {
  return (
    <img
      src="/hero.webp"
      alt="OpenFrame dashboard"
      {...fetchPriorityProp(isLargestContentfulPaintCandidate)}
    />
  )
}
```

An explicit value is useful when a call site has a semantic policy rather than a simple candidate flag:

```tsx
<iframe
  title="Embedded documentation"
  src={embedUrl}
  {...fetchPriorityProp('low')}
/>
```

When the priority is optional, passing `undefined` is supported directly:

```tsx
<img
  src={imageUrl}
  alt={altText}
  {...fetchPriorityProp(configuredPriority)}
/>
```

## Component Interaction

`fetchPriorityProp` sits between application-level rendering decisions and React's DOM property handling. It does not own the image or iframe lifecycle, and it does not decide which resources are important. The caller owns that policy and supplies the resulting hint.

```mermaid
sequenceDiagram
    participant View as "Rendering Component"
    participant Helper as "fetchPriorityProp"
    participant React as "React Runtime"
    participant Browser as "Browser"
    View->>Helper: "Pass boolean, value, or undefined"
    Helper->>Helper: "Normalize to high, low, or auto"
    Helper-->>View: "Return React-compatible props object"
    View->>React: "Spread props onto image or iframe"
    React->>Browser: "Render fetchpriority attribute"
    Browser->>Browser: "Apply resource fetch scheduling hint"
```

## Return Shape Examples

Assuming React 18 is loaded:

```typescript
fetchPriorityProp(true)
// { fetchpriority: 'high' }

fetchPriorityProp(false)
// { fetchpriority: 'low' }

fetchPriorityProp(undefined)
// { fetchpriority: 'auto' }
```

Assuming React 19 or later is loaded:

```typescript
fetchPriorityProp('high')
// { fetchPriority: 'high' }

fetchPriorityProp('low')
// { fetchPriority: 'low' }

fetchPriorityProp('auto')
// { fetchPriority: 'auto' }
```

The object key is the compatibility mechanism. The value is the same semantic HTML hint in every supported React version.

## Design Considerations

### Avoiding React Warnings

Passing the wrong spelling to a React version can produce a console warning even though the intended browser hint is clear. Centralizing the spelling decision prevents every call site from needing its own React-version branch and keeps rendered markup consistent.

### Defaulting to `auto`

`undefined` maps to `'auto'` rather than returning an empty object. This makes unconditional prop spreading safe and ensures that a caller does not need a separate null check. It also makes the intended browser default explicit.

### Boolean Convenience

The boolean form is intended for common prioritization decisions such as whether an image is an LCP candidate. It provides a compact high-versus-low API while still allowing callers with more precise requirements to pass `'high'`, `'low'`, or `'auto'`.

### Module-Load Version Detection

React version detection is performed once when the module is loaded. This is appropriate because the React runtime associated with a JavaScript bundle is expected to remain stable during that bundle's lifetime. It also avoids version parsing on every helper call.

## Boundaries and Non-Responsibilities

The Fetch Priority module does not:

- Guarantee that a browser will honor the hint.
- Determine whether a resource is an LCP candidate.
- Create preload links or change loading, decoding, or lazy-loading behavior.
- Validate arbitrary strings at runtime.
- Fetch images, iframes, or other resources.
- Change the priority of a request after the element has been rendered.

The browser ultimately controls scheduling, and the consuming component must choose an appropriate value for the resource and user experience.

## Maintenance Notes

When changing this utility, preserve the following compatibility contract:

1. Keep the React 18 lowercase key and React 19-plus camel-case key behavior distinct.
2. Keep `undefined` safe for unconditional object spreading.
3. Keep boolean inputs mapped to the explicit `'high'` and `'low'` values.
4. Keep the explicit value set aligned with the HTML fetch-priority hint: `'high'`, `'low'`, and `'auto'`.
5. Update callers only when their resource-prioritization policy changes; callers should not need to know the React prop spelling.

For the authoritative implementation, refer to the upstream [`fetch-priority.ts` source file](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/fetch-priority.ts).
