# Hooks Use Claude Mirror Src

The Hooks Use Claude Mirror Src module provides the asynchronous mirror-resolution hook used by Claude artifact viewers. It derives a self-hosted mirror URL from a Claude artifact URL and the configured storage-view proxy, probes that mirror without downloading the complete artifact, and exposes a small state model for loading, fallback, and successful rendering.

The module is implemented in the shared `@flamingo-stack/openframe-frontend-core` library and is consumed at runtime by this repository's web application. Its source is [`use-claude-mirror-src.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/hooks/use-claude-mirror-src.ts).

## Purpose and Scope

Hooks Use Claude Mirror Src separates mirror-resolution behavior from presentation components. A caller can render a loading state while the mirror is being discovered, use the mirror when available, and retain the existing `claude.ai` fallback when a mirror cannot be derived or reached.

The hook is deliberately best-effort:

- Missing runtime configuration produces an `absent` result.
- Non-mirrorable URLs produce an `absent` result.
- A first request probes and may trigger server-side self-healing or minting of a mirror.
- A failed probe does not prevent the caller from using its external Claude fallback.
- A later freshness check can update the displayed source without exposing revalidation details to the viewer.

## Public API

### `ClaudeMirrorStatus`

`ClaudeMirrorStatus` is a string union describing the mirror lifecycle:

| Status | Meaning |
| --- | --- |
| `absent` | No mirror candidate exists, the URL cannot be mirrored, the proxy is not configured, or probing failed. |
| `probing` | A candidate mirror is being checked. On a cold view, the request may cause the server to create or repair the mirror. |
| `found` | The mirror exists and `src` points to the mirror resource. |

### `ClaudeMirrorState`

The hook returns an object with two fields:

| Field | Type | Description |
| --- | --- | --- |
| `src` | `string \| null` | The resolved mirror URL, or `null` while probing or when no mirror is available. A freshness update may add a version query parameter. |
| `status` | `ClaudeMirrorStatus` | The current resolution state. |

### `useClaudeMirrorSrc`

```typescript
useClaudeMirrorSrc(url: string): ClaudeMirrorState
```

The hook accepts the original Claude artifact URL. It reads the optional endpoint runtime configuration, derives a mirror path, and asynchronously resolves that path. The returned state is keyed to the derived mirror path so a previous artifact's successful source cannot be displayed for a newly selected artifact.

## Architecture Overview

The module has three responsibilities: runtime configuration lookup, mirror-path derivation, and asynchronous resolution. The hook itself remains responsible for lifecycle cancellation, state settlement, probing, and freshness updates.

```mermaid
flowchart LR
    Caller["Claude artifact viewer"] --> Hook["useClaudeMirrorSrc"]
    Hook --> Runtime["Endpoints runtime"]
    Runtime --> Base["storageViewBaseUrl"]
    Hook --> Converter["toClaudeMirrorPath"]
    Converter --> Candidate["Derived mirror path"]
    Candidate --> Probe["Ranged mirror probe"]
    Probe --> Proxy["Storage-view proxy"]
    Proxy --> State["ClaudeMirrorState"]
    State --> Caller
    Probe --> Revalidate["Background freshness check"]
    Revalidate --> Proxy
```

### Runtime Configuration

`useEndpointsRuntime` supplies the optional `storageViewBaseUrl`. The hook passes that value to `toClaudeMirrorPath` together with the input URL. If the provider is absent, the base URL is omitted, or the URL is not eligible for mirroring, the converter returns no candidate and the hook returns `status: 'absent'`.

The hook therefore does not require every host to mount an endpoint provider. Hosts without mirror infrastructure degrade to the pre-mirror viewer behavior.

### Mirror-Path Conversion

`toClaudeMirrorPath` is the shared URL conversion boundary. The hook does not construct artifact identifiers or proxy paths itself. This keeps URL policy in the embed URL utility and makes the hook focused on state and network behavior.

The resulting `mirrorPath` is also the identity key for the local resolution state. When the input URL or endpoint configuration changes, the derived key changes and the hook immediately returns the safe fallback state for the new key instead of reusing the old artifact's result.

## Resolution State Machine

The state returned during render is derived from the current `mirrorPath` and the last asynchronously resolved value.

```mermaid
stateDiagram-v2
    [*] --> Absent
    [*] --> Probing
    Probing --> Found: Probe succeeds
    Probing --> Absent: Candidate missing or request fails
    Found --> Found: Revalidation unchanged
    Found --> Found: Revalidation returns new version
    Found --> Absent: New URL has no mirror candidate
    Absent --> Probing: New URL yields mirror candidate
```

When a candidate exists but has not yet been resolved for the current key, the hook returns:

```typescript
{
  src: null,
  status: 'probing'
}
```

When there is no candidate, it returns:

```typescript
{
  src: null,
  status: 'absent'
}
```

The `useEffect` callback is the only place that settles resolved state. This avoids synchronously calling a state setter from the effect body and prevents a stale successful result from leaking across artifact changes.

## Probe and Freshness Flow

The first network request is a one-byte ranged GET. The request is intentionally lightweight while still exercising the storage-view proxy's mirror existence and self-healing behavior.

```mermaid
sequenceDiagram
    participant Viewer as "Claude artifact viewer"
    participant Hook as "useClaudeMirrorSrc"
    participant Proxy as "Storage-view proxy"
    Viewer->>Hook: Provide artifact URL
    Hook->>Hook: Derive mirror path
    Hook-->>Viewer: status probing, src null
    Hook->>Proxy: GET mirror path with Range bytes=0-0
    alt Mirror is available
        Proxy-->>Hook: Successful response or 206
        Hook-->>Viewer: status found, mirror src
        Hook->>Proxy: GET mirror path with revalidate=1
        alt Artifact was re-published
            Proxy-->>Hook: updated true and version
            Hook-->>Viewer: Found src with encoded version query
        else Artifact is unchanged or check fails
            Proxy-->>Hook: unchanged or non-success
        end
    else Mirror is unavailable
        Proxy-->>Hook: Non-success or network error
        Hook-->>Viewer: status absent, src null
    end
```

### Probe Success Criteria

A response is treated as successful when either `res.ok` is true or the status is `206` Partial Content. A successful probe immediately settles the state to `found` with the unmodified mirror path.

A response that is neither generally successful nor `206` settles the state to `absent`. The caller remains responsible for selecting the external Claude fallback.

### Cancellation and Race Protection

Each effect execution creates a `cancelled` flag. Cleanup sets that flag when the mirror path changes or the component unmounts. Both the probe continuation and the freshness continuation check the flag before settling state.

This prevents an old request from overwriting state for a newer artifact and prevents asynchronous work from updating an unmounted viewer.

## Freshness Revalidation

After a successful probe, the hook invokes `revalidateMirror` once in the background. It requests the mirror path with `revalidate=1` and expects a JSON body shaped like:

```typescript
{
  updated?: boolean;
  version?: string | null;
}
```

The helper returns a version token only when the response is successful and `updated` is truthy. If no version is supplied, it falls back to the current timestamp. Any HTTP failure, malformed response, or network exception is treated as a no-op.

When the mirror was re-published, the hook creates a new source:

```text
mirrorPath?v=<URL-encoded-version>
```

The version is URL encoded before it is appended. This cache-bust causes an already-rendered iframe or media viewer to reload fresh bytes without requiring the caller to understand mirror storage or publication versions.

## Component Interaction

The module is a behavioral dependency of the Claude embed presentation layer rather than a visual component. A typical caller uses the state as follows:

```mermaid
flowchart TD
    Start["Render Claude artifact viewer"] --> Resolve["Call useClaudeMirrorSrc"]
    Resolve --> Decision{{"Mirror status?"}}
    Decision -->|"probing"| Loading["Show mirror loading state"]
    Decision -->|"found"| Mirror["Render mirror source"]
    Decision -->|"absent"| Fallback["Render claude.ai fallback"]
    Mirror --> Refresh["Optional silent reload after version bust"]
    Refresh --> Mirror
```

The hook intentionally returns `src: null` for both `probing` and `absent`. Consumers must use `status` to distinguish a temporary resolution state from a definitive lack of mirror support.

## Detailed Processing Steps

1. Read the optional endpoint runtime context.
2. Derive a candidate mirror path from the input URL and `storageViewBaseUrl`.
3. Compare the candidate path with the last resolved key.
4. Return the resolved value only when its key matches the current candidate.
5. Otherwise return `probing` for a candidate or `absent` when no candidate exists.
6. For a candidate, start a cancellable ranged probe in an effect.
7. Settle `found` when the probe returns a successful response or `206`.
8. Settle `absent` for an unsuccessful response or a rejected request.
9. After a successful probe, perform one best-effort freshness check.
10. If the mirror changed, settle `found` again with a cache-busted source.

## Dependency Boundaries

| Dependency | Role in Hooks Use Claude Mirror Src |
| --- | --- |
| `useEndpointsRuntime` | Supplies the optional host-specific storage-view base URL. |
| `toClaudeMirrorPath` | Converts the Claude artifact URL into a mirror candidate or returns no candidate. |
| Browser `fetch` | Performs the ranged probe and the background revalidation request. |
| React `useState` | Stores the last asynchronously resolved value and its mirror-path key. |
| React `useEffect` | Coordinates asynchronous requests and cleanup. |

The shared implementation comes from the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. The artifact is pinned in this application through the package URL recorded for the OpenFrame OSS Library dependency.

## Error Handling and Fallback Semantics

Errors are intentionally non-fatal:

- A missing endpoint provider does not throw.
- A missing or non-mirrorable URL does not throw.
- A failed probe becomes `absent`.
- A failed freshness check leaves the currently displayed mirror unchanged.
- A failed freshness check never removes a mirror that was already found.

This behavior preserves the external `claude.ai` fallback and ensures mirror infrastructure remains an optimization rather than a hard dependency for viewing Claude artifacts.

## Performance and Caching Considerations

The probe uses `Range: bytes=0-0` to avoid fetching the complete artifact merely to determine availability. The first cold request may still take longer because the storage-view proxy can self-heal or mint a mirror. The `probing` status exists so the UI can represent that delay explicitly.

Freshness validation is deferred until after the mirror is displayed. It runs once per successful resolution and only causes a second render source when the server reports a changed version. In the unchanged case, the existing source remains stable.

The cache-bust query parameter is applied only after a re-publication is detected. This avoids unnecessary iframe reloads and prevents a continuously changing URL from defeating normal browser caching.

## Maintenance Guidance

When changing this module:

- Preserve the distinction between `probing`, `found`, and `absent`; callers use it to avoid an empty-state flash.
- Keep the mirror-path key synchronized with the derived candidate so old artifact results cannot be reused.
- Retain effect cancellation checks around every asynchronous settlement.
- Treat revalidation as best-effort and never make a stale-check failure hide a working mirror.
- Keep URL construction in `toClaudeMirrorPath` rather than duplicating conversion rules here.
- Preserve URL encoding for the freshness token.
- Update the source link and this behavioral description if the implementation moves to a different library file.

## Testing Considerations

Tests for this module should cover the observable contract rather than implementation timing:

- No endpoint runtime or no mirrorable URL returns `absent` with a null source.
- A candidate initially returns `probing` with a null source.
- A successful probe, including status `206`, returns `found` with the mirror path.
- A non-success response and a rejected fetch return `absent`.
- A revalidation response with `updated: false` leaves the source unchanged.
- A revalidation response with `updated: true` adds an encoded version query parameter.
- Changing the URL before an earlier request completes does not display the previous artifact's source.
- Unmounting or changing the mirror path prevents late callbacks from settling state.

## Summary

Hooks Use Claude Mirror Src is a small resilience-oriented integration module. It converts a Claude artifact into a host-managed mirror candidate, exposes an explicit asynchronous status, probes efficiently, preserves the Claude fallback path, and silently refreshes mirror content when a re-publication is detected. Its design keeps infrastructure concerns out of the Claude viewer while allowing hosts with storage-view support to provide faster and self-hosted artifact delivery.
