# Chat Nav Resolution

## Overview

The Chat Nav Resolution module provides the shared navigation policy used by chat-rendered chips, cards, and other links in embed and host runtimes. It normalizes browser click behavior, converts relative links into absolute hub URLs when chat is embedded, preserves same-tab in-app routing where appropriate, and supplies a synchronous opener for new-tab navigation.

The module is implemented in the OpenFrame Frontend Core library and consumed at runtime by applications built from that library. Its source is [`chat-nav-resolution.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/chat-nav-resolution.ts).

## Responsibilities

Chat Nav Resolution centralizes five related concerns:

- Detecting modifier clicks and non-primary mouse buttons.
- Removing an origin from absolute URLs when a caller wants an in-app path.
- Resolving relative chat links against the embedder-supplied content origin.
- Converting protocol-relative links into explicit absolute URLs before external navigation.
- Opening resolved links in a new tab without losing the browser user gesture or triggering a popup-blocker failure.

It does not decide whether a destination is safe, determine platform domains, or infer a target platform from a URL. The caller supplies `targetPlatform`, and the runtime supplies navigation mode, origin, and any custom external opener.

## Module Architecture

```mermaid
flowchart LR
    ChatUI["Chat UI click handler"] --> Runtime["ChatRuntime navigation"]
    ChatUI --> Resolver["Chat Nav Resolution"]
    Resolver --> Href["Resolved absolute or relative href"]
    Resolver --> Opener["Synchronous external opener"]
    Opener --> Custom["runtime.navigation.openExternal"]
    Opener --> Browser["window.open with new-tab features"]
    Runtime --> Resolver
```

The module is a small, synchronous utility layer. It receives already-selected navigation intent from chat UI code and returns either a normalized string or an object containing both a normalized URL and an opener function.

## Runtime Navigation Model

The functions use the navigation portion of `ChatRuntime`:

| Runtime value | Role |
| --- | --- |
| `navigation.mode` | Distinguishes `embed` from `host` behavior. |
| `navigation.defaultContentOrigin` | Identifies the hub or content origin used to absolutize relative links in embed mode. |
| `navigation.openExternal` | Optional application-owned opener that replaces the default `window.open` behavior. |

The caller also passes `targetPlatform` to external navigation. The value is forwarded to `newTabFeatures`, which can select platform-specific new-tab behavior or features.

## Core Components

### `ExternalNavResolution`

`ExternalNavResolution` describes the result of `resolveExternalNavigation`:

- `href`: The resolved URL that should be displayed, copied, or used for navigation.
- `open`: A synchronous function that performs the external open operation.

The opener is deliberately returned rather than executed during resolution. The caller can resolve a URL during event handling and invoke `open` inline within the same user gesture.

### `isModifierClick`

`isModifierClick` returns `true` when the event represents browser-native alternate navigation behavior. It treats any of the following as a modifier click:

- A non-primary mouse button, represented by `button !== 0`.
- `metaKey`, including Command on macOS.
- `ctrlKey`.
- `shiftKey`.
- `altKey`.

An omitted `button` is not considered a non-primary button because the comparison is made against zero. The function accepts a structural event shape rather than a specific browser event type, which keeps it usable by mouse and synthetic event handlers.

### `stripSameOriginToPath`

`stripSameOriginToPath` converts an absolute HTTP URL into its path, query, and hash:

```typescript
stripSameOriginToPath('https://openmsp.ai/tickets/42?tab=notes#activity')
// '/tickets/42?tab=notes#activity'
```

Already-relative values pass through unchanged. Invalid absolute-looking values also pass through unchanged when the `URL` constructor throws.

Despite its name, the function does not compare the URL origin with the current origin. It strips the origin from any URL beginning with `http`. This is intentional for the hub, where multiple origins may serve the same Next application, including production, preview, and local development environments. A caller handling a genuinely foreign destination must check the origin before using this function for same-tab routing.

### `resolveHrefForRuntime`

`resolveHrefForRuntime` performs render-time URL normalization:

1. In host mode, return the input unchanged.
2. In embed mode, return absolute HTTP URLs unchanged.
3. In embed mode, return protocol-relative URLs unchanged.
4. If no `defaultContentOrigin` exists, return the input unchanged.
5. Otherwise, join the origin and relative path, removing trailing slashes from the origin by using the origin replacement expression.

This pre-resolution is important because not every browser navigation path reaches a React click handler. Hover previews, status-bar URLs, copied links, middle-clicks, and Command or Control clicks use the rendered `href` directly. An embedded chat link such as `/knowledge-base/foo.md` must therefore render as an absolute URL on the hub origin rather than as a path relative to the embedding application.

### `resolveExternalNavigation`

`resolveExternalNavigation` resolves a destination and returns an `ExternalNavResolution` object. Its processing sequence is:

```mermaid
flowchart TD
    Start["Receive href, target platform, and runtime"] --> Protocol["Is href protocol-relative?"]
    Protocol -->|"Yes"| ProtocolAbs["Prefix window.location.protocol"]
    Protocol -->|"No"| Relative["Is href relative?"]
    ProtocolAbs --> Relative
    Relative -->|"No"| Ready["Keep absolute href"]
    Relative -->|"Yes"| Origin["Is default content origin configured?"]
    Origin -->|"Yes"| Join["Trim trailing slashes and join path"]
    Origin -->|"No"| Warn["Warn in non-production embed mode"]
    Warn --> Ready
    Join --> Ready
    Ready --> Return["Return href and synchronous open function"]
```

The function handles the following cases:

- **Protocol-relative URL:** A value beginning with `//` is prefixed with `window.location.protocol`. This prevents it from being mistaken for an ordinary relative path and concatenated with `defaultContentOrigin`.
- **Absolute HTTP URL:** The value is retained as supplied.
- **Relative URL with an origin:** The origin is trimmed using an explicit loop and joined with the path. The loop avoids the greedy trailing-slash regular expression that static analysis flags for potential polynomial regular-expression behavior.
- **Relative URL without an origin:** The value remains relative. In non-production embed mode, the function emits a development warning that the browser will resolve the link against the embedder origin.

The target platform is included in the warning context and is passed to `newTabFeatures` for default opening behavior.

## Navigation Flows

### Embedded Link Rendering

```mermaid
sequenceDiagram
    participant Card as Chat card or chip
    participant Resolver as Chat Nav Resolution
    participant Runtime as Chat runtime
    participant Browser as Browser
    Card->>Resolver: resolveHrefForRuntime(relative href, runtime)
    Resolver->>Runtime: Read mode and default content origin
    Runtime-->>Resolver: Embed mode and hub origin
    Resolver-->>Card: Absolute hub href
    Card->>Browser: Render anchor with resolved href
    Browser-->>Card: Native preview, copy, or modifier navigation uses hub URL
```

The render-time path ensures that browser behavior remains correct even when the primary click handler is bypassed.

### External New-Tab Navigation

```mermaid
sequenceDiagram
    participant User as User gesture
    participant Handler as Chat click handler
    participant Resolver as Chat Nav Resolution
    participant Runtime as Chat runtime
    participant Browser as Browser
    User->>Handler: Click external destination
    Handler->>Resolver: resolveExternalNavigation(args)
    Resolver->>Runtime: Read origin and custom opener
    Runtime-->>Resolver: Navigation configuration
    Resolver-->>Handler: href and open function
    Handler->>Resolver: Invoke open inline
    alt Custom opener configured
        Resolver->>Runtime: openExternal(resolved href)
    else Default opener
        Resolver->>Browser: window.open with target and features
    end
```

The `open` function must be invoked synchronously from the user gesture. Deferring it through a promise, timer, or asynchronous callback can cause Safari or Firefox to block the new tab.

## Host Versus Embed Behavior

| Scenario | `resolveHrefForRuntime` | `resolveExternalNavigation` |
| --- | --- | --- |
| Host mode with relative href | Returns the relative href. | Uses the configured origin only if one exists; otherwise leaves it relative. |
| Embed mode with configured origin | Absolutizes relative hrefs at render time. | Absolutizes relative hrefs before opening. |
| Embed mode without configured origin | Returns the relative href. | Returns the relative href and warns outside production. |
| Absolute HTTP href | Returns unchanged. | Returns unchanged. |
| Protocol-relative href | Returns unchanged. | Converts it to an explicit protocol-relative absolute URL using the current page protocol. |

The two resolver functions intentionally serve different phases. `resolveHrefForRuntime` is safe for rendering and should be used when producing an anchor `href`. `resolveExternalNavigation` is browser-only and is intended for event handlers or other imperative post-mount paths.

## Security And Correctness Considerations

### Protocol-Relative Destinations

A protocol-relative value such as `//example.test/path` is cross-origin. It must not be treated as an ordinary relative path. `resolveExternalNavigation` explicitly prefixes the current page protocol before any origin joining occurs, preventing malformed concatenation and reducing open-redirect-style normalization risks.

### Popup-Blocker Compatibility

The resolver does not open a window while constructing the result. The caller controls when `open` runs, but must invoke it inline in the event handler. The default path uses `window.open` with `_blank` and the features returned by `newTabFeatures`, including the expected `noopener` and `noreferrer` protections.

### Same-Tab Origin Stripping

`stripSameOriginToPath` is a routing helper, not an origin validator. It will turn a foreign absolute URL into a local-looking path. Callers must establish that a URL belongs to the application before using it for same-tab routing.

### Missing Embed Origin

A missing `defaultContentOrigin` is a configuration defect for embedded chat. Development builds expose the problem through a warning, while production deliberately avoids logging and preserves the browser's relative-link behavior. Embedders should provide the origin to prevent links from resolving against the wrong application.

## Error And Fallback Behavior

- Invalid absolute-looking input in `stripSameOriginToPath` is returned unchanged.
- Missing embed origin does not throw; it produces a warning only in non-production embed mode for external resolution.
- Missing custom opener does not throw; the module falls back to `window.open`.
- Missing or false modifier flags are treated as inactive.
- A nonzero mouse button always counts as alternate navigation, even when no keyboard modifier is present.

## Usage Guidance

Use `resolveHrefForRuntime` when rendering chat links or any anchor whose browser-native behavior must target the hub in embed mode. Use `resolveExternalNavigation` when a click handler needs a resolved destination and an imperative new-tab operation. Use `isModifierClick` to preserve native browser behavior for alternate clicks before applying custom primary-click handling. Use `stripSameOriginToPath` only after the caller has established that an absolute destination belongs to the application route space.

A typical integration follows this shape:

```typescript
const href = resolveHrefForRuntime(rawHref, runtime);

function onClick(event: { button?: number; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean }) {
  if (isModifierClick(event)) return;

  const resolution = resolveExternalNavigation({
    href,
    targetPlatform,
    runtime,
  });
  resolution.open();
}
```

The exact event type and same-tab routing policy remain the responsibility of the consuming chat component. The module supplies deterministic URL resolution and external-opening primitives rather than a complete router.

## Dependency And Ownership Boundary

Chat Nav Resolution belongs to the `@flamingo-stack/openframe-frontend-core` artifact consumed by the OpenFrame OSS Frontend application. Its direct implementation dependencies are:

- `ChatRuntime`, for navigation mode, default content origin, and the optional external opener.
- `newTabFeatures`, for browser window features derived from the resolved URL and target platform.

Platform-domain inference was intentionally removed. Callers now thread `targetPlatform` directly, keeping this utility independent of hub-origin lookup and making embed navigation behavior explicit at the call site.

## Testing Considerations

Tests for this module should cover:

- Primary, middle, right, and other nonzero mouse buttons.
- Each keyboard modifier independently and in combination.
- Relative, root-relative, absolute HTTP, and protocol-relative URLs.
- Host mode and embed mode.
- Embed mode with a missing, trailing-slash, or multi-slash origin.
- A custom `openExternal` implementation that returns `void` without causing a second `window.open` call.
- The default `window.open` path and its `_blank` target and features.
- Development-only warning behavior for a missing embed origin.
- Invalid absolute-looking input passed to `stripSameOriginToPath`.
- Same-tab origin stripping for production, preview, localhost, and foreign absolute URLs, verifying that origin validation remains with the caller.

## Summary

Chat Nav Resolution is the navigation boundary between reusable chat UI and the application hosting that UI. It keeps embedded links anchored to the hub, preserves browser-native alternate-click behavior, handles protocol-relative destinations explicitly, and ensures external opens occur synchronously with the user's gesture. The design is intentionally small: runtime configuration and platform intent enter through explicit arguments, while URL normalization and opener selection remain centralized and predictable.
