# Chat Nav Resolution Utils

## Purpose

The Chat Nav Resolution Utils module provides the navigation primitives used by the OpenFrame chat UI when chat-rendered links may run in either the hub application or an embedded host. It centralizes three concerns:

- Detecting browser gestures that should not be intercepted as ordinary primary-button clicks.
- Converting relative chat links into absolute hub links when the chat panel runs in embed mode.
- Resolving external navigation into an opener that preserves popup-blocker compatibility and target-platform behavior.

The implementation is published by the `@flamingo-stack/openframe-frontend-core` artifact from the OpenFrame OSS Library and is consumed at runtime by applications in this repository. The source implementation is in [`chat-nav-resolution.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-nav-resolution.ts).

## Architectural Context

Chat links can be rendered inside two navigation environments:

- **Host mode:** The hub application owns the browser origin, so relative paths can be left relative.
- **Embed mode:** The chat panel is mounted inside another origin, but its content belongs to the hub. Relative links must therefore be resolved against `runtime.navigation.defaultContentOrigin` rather than the embedder origin.

The module is deliberately small and synchronous. It does not fetch data, perform routing itself, or maintain state. Instead, it prepares link addresses and supplies a click-time action to the component or hook that owns the interaction.

```mermaid
flowchart LR
    ChatUI["Chat chip or card"] --> Runtime["ChatRuntime navigation settings"]
    ChatUI --> Gesture["Browser click gesture"]
    Runtime --> ResolveHref["resolveHrefForRuntime"]
    Gesture --> Modifier["isModifierClick"]
    Runtime --> External["resolveExternalNavigation"]
    ResolveHref --> Absolute["Absolute hub href"]
    External --> Opener["Synchronous open action"]
    Modifier --> Native["Allow browser native navigation"]
    Opener --> Override["runtime.navigation.openExternal"]
    Opener --> Window["window.open with secure features"]
```

## Runtime Navigation Contract

The module receives a `ChatRuntime` value from the chat runtime context. Only its navigation fields are used here:

- `navigation.mode` selects `host` or `embed` behavior.
- `navigation.defaultContentOrigin` identifies the hub origin used to absolutize relative links in embed mode.
- `navigation.openExternal`, when present, receives the resolved absolute address and owns external opening.

The resolver also accepts `targetPlatform`, which is passed to the new-tab feature builder. The module does not infer a platform from the URL; callers provide the platform explicitly.

## Navigation Decision Flow

```mermaid
flowchart TD
    Start["Incoming href"] --> Mode{{"Embed mode?"}}
    Mode -->|"No"| Host["Return href unchanged"]
    Mode -->|"Yes"| AbsoluteCheck{{"Absolute or protocol-relative?"}}
    AbsoluteCheck -->|"Yes"| Preserve["Preserve href"]
    AbsoluteCheck -->|"No"| OriginCheck{{"defaultContentOrigin configured?"}}
    OriginCheck -->|"Yes"| Join["Join origin and path"]
    OriginCheck -->|"No"| Fallback["Return relative href and warn in development"]
    Host --> Result["Navigation result"]
    Preserve --> Result
    Join --> Result
    Fallback --> Result
```

## Public Components

### `isModifierClick`

`isModifierClick(e)` returns `true` when a click should be treated as a browser-managed alternate navigation rather than a normal primary-button action. It checks:

- A non-primary mouse button, represented by `button !== 0`.
- `metaKey`, `ctrlKey`, `shiftKey`, or `altKey`.

An absent `button` is not treated as a modifier by itself because `undefined !== 0` is true in JavaScript. Callers should provide the browser event's normal `button` value when using this predicate. The function is useful for deciding whether a React click handler should intercept a click or allow native behavior such as middle-click, command-click, control-click, or shift-click.

### `stripSameOriginToPath`

`stripSameOriginToPath(href)` converts an absolute HTTP(S) URL into its path, query string, and hash:

```text
https://openmsp.ai/knowledge-base/item?q=one#details
→ /knowledge-base/item?q=one#details
```

Already-relative values pass through unchanged. Malformed absolute values also pass through unchanged because URL parsing is guarded by a `try`/`catch`.

Despite its name, the function does not compare the URL's origin with the current origin. It strips the origin from any URL beginning with `http`. This behavior is intentional for the hub's multi-origin deployment model, where same application routes may appear on production, preview, or localhost origins. A caller that may receive a genuinely foreign URL must check the origin before calling this function; otherwise, a foreign absolute URL can be reduced to a local path and potentially produce a broken route.

### `resolveHrefForRuntime`

`resolveHrefForRuntime(href, runtime)` is a render-time resolver intended for anchor `href` values.

| Input condition | Result |
| --- | --- |
| Runtime is not in `embed` mode | The original `href` |
| `href` starts with `http` | The original absolute URL |
| `href` starts with `//` | The original protocol-relative URL |
| Embed mode with no configured origin | The original relative URL |
| Embed mode with an origin | The origin joined to the relative path |

The configured origin has trailing slashes removed with a regular expression in this function, then the path is joined with exactly one separator. The function does not validate or normalize the origin beyond that join operation, so runtime configuration should provide a valid content origin.

Render-time resolution is important because not every navigation path passes through a React `onClick` handler. An absolute `href` keeps hover previews, status-bar previews, copied links, modifier-clicks, and browser-created new tabs pointed at the hub instead of the embedder.

### `resolveExternalNavigation`

`resolveExternalNavigation({ href, targetPlatform, runtime })` returns an [`ExternalNavResolution`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/chat-nav-resolution.ts) containing:

- `href`: the resolved address that should be opened.
- `open`: a synchronous, zero-argument opener intended to run inline in a user gesture.

Resolution proceeds as follows:

1. Start with the caller's `href`.
2. Convert a protocol-relative value such as `//example.com/path` to an explicit URL using `window.location.protocol`.
3. For a relative value, join `defaultContentOrigin` when it is configured.
4. If embed mode has no default origin, retain the relative value and emit a development-only warning.
5. Return an opener that uses `runtime.navigation.openExternal` when supplied.
6. Otherwise, call `window.open` with `_blank` and the result of `newTabFeatures(abs, targetPlatform)`.

The explicit `if`/`else` opener selection is significant. The configured override may successfully perform its work and return `undefined`; nullish-coalescing fallback would incorrectly interpret that return value as permission to call `window.open` a second time.

## Security and Browser Behavior

### Protocol-Relative URLs

Protocol-relative URLs are absolute from the browser's perspective. The resolver expands them before checking whether a value is relative, preventing origin concatenation from producing malformed or unexpectedly normalized addresses. This is particularly important for values such as `//evil.com/x`, which must not be treated as a path beneath the configured hub origin.

The module does not provide a complete URL allowlist. Callers that accept untrusted href values remain responsible for broader URL policy, including whether cross-origin navigation is allowed.

### Popup-Blocker Compatibility

The `open` function must be called synchronously from the original user gesture. Deferring it through a promise, timer, or asynchronous callback can cause Safari, Firefox, or other browsers to block the new tab. The resolver prepares the address ahead of time but intentionally leaves the actual open operation to the event handler.

### New-Tab Features

When no runtime override is installed, `window.open` receives `_blank` and feature settings from the shared `newTabFeatures` helper. This preserves the target-platform-specific behavior and applies the module's secure new-tab policy. The helper is imported by the source implementation rather than reimplemented here.

## Relative-Link Failure Mode

If an embedded runtime omits `defaultContentOrigin`, relative links cannot be safely associated with the hub origin. The module preserves the relative value and, outside production, logs a warning containing the href and target platform. In a browser, that link will resolve against the embedder's origin, which may result in a 404 or an unintended route.

This is a configuration problem rather than a resolver recovery path. Embed hosts should set `runtime.navigation.defaultContentOrigin` before rendering chat content.

## Typical Integration Pattern

A chat component can use the utilities in two stages:

1. Resolve the href during render with `resolveHrefForRuntime`.
2. In the click handler, use `isModifierClick` to leave alternate browser gestures alone. For an intercepted primary click that should open externally, call `resolveExternalNavigation(...).open()` immediately.

```typescript
const renderedHref = resolveHrefForRuntime(href, runtime);

function onClick(event: {
  button?: number;
  metaKey?: boolean;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}) {
  if (isModifierClick(event)) return;

  resolveExternalNavigation({
    href: renderedHref,
    targetPlatform,
    runtime,
  }).open();
}
```

The example demonstrates the sequencing contract; the actual component should use the browser event type and preserve the browser's default behavior when the event is not intended to be intercepted.

## Relationship to the Provided File-Manager Components

The component graph also includes file-manager types, `FileIcon`, and `FileManagerActionBar` from the same frontend-core artifact. Those components define file-management UI contracts and actions, but they are not called by the Chat Nav Resolution Utils implementation. They are adjacent artifact components included in the supplied dependency context rather than part of this module's navigation algorithm.

Their source remains available in the OpenFrame OSS Library:

- [`file-manager/types.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/types.ts)
- [`file-manager/file-icon.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/file-icon.tsx)
- [`file-manager/file-manager-action-bar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/file-manager/file-manager-action-bar.tsx)

## Operational Checklist

- Configure `defaultContentOrigin` for every embedded chat runtime.
- Resolve anchor hrefs at render time in embed mode.
- Do not intercept modifier-clicks or non-primary mouse buttons unless the product explicitly requires custom behavior.
- Invoke `ExternalNavResolution.open` inline from the user event.
- Keep the runtime's `openExternal` override synchronous from the caller's perspective.
- Check foreign origins before using `stripSameOriginToPath`.
- Treat development warnings about a missing default origin as configuration failures to fix before production.

## Source and Ownership

The module is implemented in the OpenFrame OSS Library and delivered to this repository through the pinned `@flamingo-stack/openframe-frontend-core` dependency. The source snapshot documented here is the revision identified in the supplied component header: `cd31c6ba7e8df90494b24b217e489cac942e3e3d`.
