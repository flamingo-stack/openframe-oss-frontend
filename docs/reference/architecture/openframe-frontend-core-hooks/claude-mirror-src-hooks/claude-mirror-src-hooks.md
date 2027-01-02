# Claude Mirror Src Hooks

The Claude Mirror Src Hooks module provides the client-side resolution layer for a self-hosted mirror of Claude artifact URLs. Its primary export, `useClaudeMirrorSrc`, converts a mirrorable artifact URL into a host-proxy URL, probes that URL before rendering, and performs a best-effort freshness check after discovery.

The hook is supplied by the OpenFrame OSS Library and runs in this repository's web application. It is intentionally presentational at the component boundary: consumers receive a small state object and can decide whether to display the mirror, show a loading state, or retain the original `claude.ai` fallback.

## Responsibilities

The Claude Mirror Src Hooks module has four responsibilities:

1. Read the host's runtime storage-view configuration from `EndpointsRuntime`.
2. Derive a mirror candidate from the supplied artifact URL.
3. Probe the candidate with a one-byte ranged request and expose a stable loading state.
4. Revalidate a discovered mirror in the background and add a cache-busting version only when the artifact has changed.

It does not render an iframe, choose the fallback UI, or expose a server endpoint. Those concerns remain with the caller and the host's storage-view proxy.

## Module Boundary

The module is implemented in `use-claude-mirror-src.ts` in the OpenFrame OSS Library. The file is available at the following verified source location:

[Claude Mirror Source Hook](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/hooks/use-claude-mirror-src.ts)

The module is consumed as part of the `@flamingo-stack/openframe-frontend-core` artifact. This frontend repository uses that library at the pinned package reference recorded in the repository ecosystem metadata.

## Public API

### `ClaudeMirrorStatus`

`ClaudeMirrorStatus` is a string union with three possible values:

| Status | Meaning | `src` |
| --- | --- | --- |
| `absent` | No mirror candidate exists, the host has no storage proxy, the probe failed, or the candidate was unavailable. | `null` |
| `probing` | A candidate exists and the hook is checking whether the host can provide it. | `null` |
| `found` | The mirror is available and can be used as the embedded source. | The mirror URL, optionally with a version query parameter. |

### `ClaudeMirrorState`

`ClaudeMirrorState` contains the result exposed to a consumer:

```typescript
interface ClaudeMirrorState {
  src: string | null;
  status: 'absent' | 'probing' | 'found';
}
```

The `src` field is deliberately nullable. A consumer should treat `status` as the authoritative indication of whether a mirror is usable rather than attempting to infer availability from a URL string.

### `useClaudeMirrorSrc`

```typescript
function useClaudeMirrorSrc(url: string): ClaudeMirrorState
```

The hook accepts the original artifact URL and returns the current mirror state. The derived mirror path is keyed to the input URL and the configured storage-view base URL. When either changes, a previous artifact's discovered source is not reused.

## Architecture Overview

The hook sits between a presentational artifact viewer and two infrastructure boundaries: runtime endpoint configuration and the host storage-view proxy.

```mermaid
flowchart LR
    Viewer["Claude Artifact Viewer"] --> Hook["useClaudeMirrorSrc"]
    Hook --> Runtime["Endpoints Runtime Context"]
    Runtime --> Base["Storage View Base URL"]
    Hook --> Converter["Claude Mirror Path Converter"]
    Converter --> Candidate["Mirror Candidate URL"]
    Candidate --> Proxy["Host Storage View Proxy"]
    Proxy --> Artifact["Self Hosted Artifact Mirror"]
    Hook --> State["Claude Mirror State"]
    State --> Viewer
    Viewer --> Fallback["Original claude.ai Fallback"]
```

The converter and runtime context are dependencies of the library implementation. The hook does not own their configuration and does not create a mirror independently. On a cold view, the proxy may perform server-side self-healing while servicing the probe.

## Resolution Lifecycle

The hook derives its returned state synchronously, then lets an asynchronous effect settle the result for the current mirror path. This design prevents a prior artifact's `found` source from appearing for a newly supplied URL.

```mermaid
stateDiagram-v2
    [*] --> Absent
    Absent --> Probing: mirror path exists
    Probing --> Found: probe succeeds
    Probing --> Absent: probe fails or candidate missing
    Found --> Found: revalidation unchanged
    Found --> Found: revalidation reports new version
    Found --> [*]
    Absent --> [*]
```

The initial state is derived as follows:

- A non-mirrorable URL or missing storage-view base produces `absent` with a null source.
- A valid mirror path produces `probing` with a null source until the probe settles.
- A matching resolved value is returned once the asynchronous work completes.

## Request Flow

The request sequence has two phases. The first phase determines whether the mirror exists. The second phase checks whether an existing mirror still represents the current artifact.

```mermaid
sequenceDiagram
    participant Viewer as Claude Artifact Viewer
    participant Hook as useClaudeMirrorSrc
    participant Runtime as Endpoints Runtime
    participant Proxy as Storage View Proxy
    participant Mirror as Artifact Mirror
    Viewer->>Hook: Provide artifact URL
    Hook->>Runtime: Read storageViewBaseUrl
    Hook->>Hook: Derive mirror path
    Hook-->>Viewer: Return probing state or absent state
    Hook->>Proxy: Range GET bytes 0-0
    Proxy->>Mirror: Resolve or self-heal artifact mirror
    Mirror-->>Proxy: Probe response
    Proxy-->>Hook: Return success or failure
    alt Probe succeeds
        Hook-->>Viewer: Return found state with mirror path
        Hook->>Proxy: GET mirror path with revalidate=1
        Proxy-->>Hook: Return updated flag and version
        alt Artifact changed
            Hook-->>Viewer: Return found state with version query
        else Artifact unchanged or refresh fails
            Hook-->>Viewer: Keep current mirror source
        end
    else Probe fails
        Hook-->>Viewer: Return absent state
        Viewer-->>Viewer: Keep claude.ai fallback
    end
```

## Detailed Behavior

### Candidate Derivation

`useClaudeMirrorSrc` calls `toClaudeMirrorPath` with the input URL and `endpoints?.storageViewBaseUrl`. If the converter cannot produce a candidate, the hook skips network work and returns `absent`.

The optional runtime provider is significant. A host that does not mount `EndpointsRuntime`, or mounts it without a storage-view base URL, opts out of the mirror leg without causing an exception. The caller can therefore retain the pre-mirror behavior.

### Probe Request

For a candidate path, the effect performs a fetch with the header `Range: bytes=0-0`. A successful response is accepted when either `response.ok` is true or the response status is `206` Partial Content. This allows the probe to validate availability without downloading the complete artifact.

The probe has these outcomes:

- Success: resolve to `found` and use the candidate path as `src`.
- Non-success HTTP response: resolve to `absent`.
- Fetch rejection: resolve to `absent`.

The implementation does not throw probe failures to the component tree. Network instability and an absent proxy are treated as ordinary fallback conditions.

### Background Revalidation

After a successful probe, the hook calls `revalidateMirror` once. That helper requests the mirror path with `revalidate=1` and expects a JSON response shaped like this:

```json
{
  "updated": true,
  "version": "artifact-version"
}
```

When `updated` is true, the hook appends a URL-encoded `v` query parameter. The resulting source has the form `mirror-path?v=version`, causing an embedding client to reload the newly minted bytes without replacing the mirror path itself.

If the response is not successful, JSON parsing fails, the request rejects, or `updated` is false, the current mirror remains in place. Revalidation is best effort and never turns an already found mirror into `absent`.

### Cancellation and Stale Results

Each effect instance owns a `cancelled` flag. Cleanup sets that flag when the mirror path changes or the component unmounts. Both the probe continuation and the state-settling helper check the flag before updating state.

Resolved values are stored with their mirror-path key:

```typescript
type ResolvedValue = {
  key: string;
  value: ClaudeMirrorState;
};
```

The returned state only uses the stored value when its key equals the current derived mirror path. Otherwise it immediately falls back to a fresh `probing` or `absent` state. This guards against showing one artifact's mirror while another artifact is being resolved.

## Component Interaction Contract

A viewer such as `ClaudeEmbed` can use the state contract without knowing how the mirror is minted or refreshed:

```typescript
const mirror = useClaudeMirrorSrc(artifactUrl);

if (mirror.status === 'probing') {
  // Keep the loading presentation visible.
}

const embedSrc = mirror.src ?? artifactUrl;
```

A production consumer should generally:

- Show a loading state while `status` is `probing`.
- Use `src` when `status` is `found`.
- Use the original artifact URL or another supported fallback when `status` is `absent`.
- Avoid treating `absent` as a fatal application error.

The hook does not prescribe the fallback component or the iframe implementation. It only prevents the transient empty-view flash that would otherwise occur while a cold mirror is being created.

## Dependency Relationships

```mermaid
flowchart TD
    Input["Artifact URL"] --> Converter["toClaudeMirrorPath"]
    Config["EndpointsRuntime.storageViewBaseUrl"] --> Converter
    Converter --> Path["Derived Mirror Path"]
    Path --> Probe["Range Probe"]
    Probe --> Resolution["Initial Resolution"]
    Resolution --> Revalidate["Background Revalidation"]
    Revalidate --> CacheBust["Optional Version Cache Bust"]
    CacheBust --> State["ClaudeMirrorState"]
```

The direct implementation dependencies are small:

- React `useEffect` schedules probe and revalidation work.
- React `useState` stores the path-keyed asynchronous result.
- `useEndpointsRuntime` supplies host-specific endpoint configuration.
- `toClaudeMirrorPath` maps an artifact URL to a mirror candidate.
- The browser `fetch` API performs the probe and revalidation requests.

The host storage-view proxy is an operational dependency rather than a TypeScript import. It must understand the derived path, support ranged reads, and implement the `revalidate=1` behavior for freshness checks.

## Failure and Fallback Semantics

| Condition | Returned state | Consumer behavior |
| --- | --- | --- |
| URL is not mirrorable | `absent`, null source | Use the normal artifact URL or fallback. |
| Storage-view configuration is unavailable | `absent`, null source | Skip the mirror leg. |
| Candidate is being checked | `probing`, null source | Keep a loading presentation visible. |
| Probe returns a successful full or partial response | `found`, candidate source | Embed the self-hosted mirror. |
| Probe returns another HTTP status | `absent`, null source | Preserve the fallback path. |
| Probe rejects because of a network or proxy issue | `absent`, null source | Preserve the fallback path. |
| Revalidation reports no update | `found`, unchanged source | Continue using the current mirror. |
| Revalidation reports an update | `found`, versioned source | Reload the fresh mirror bytes. |
| Revalidation fails | `found`, unchanged source | Keep the already usable mirror. |

This asymmetry is intentional: discovery failure prevents mirror use, while freshness failure does not discard a mirror that already works.

## Operational Considerations

### Proxy Behavior

The first ranged request can trigger server-side self-healing for a cold artifact. The `probing` state therefore represents real work and should not be replaced with an immediate empty state. The proxy should return a response that is compatible with either a normal successful fetch or a `206` ranged response.

### Cache Freshness

A mirror path without a version query is the normal stable source. A version query is added only after the revalidation endpoint reports that a re-publish occurred. This avoids unnecessary iframe reloads while ensuring that a changed artifact is not hidden by browser or intermediary caching.

### Runtime Configuration

The hook is safe in hosts without the runtime endpoint provider. Such hosts simply receive `absent`. Applications that expect self-hosted mirrors must configure a storage-view base URL through the runtime context and ensure that the resulting proxy route is reachable from the browser.

### Rendering and Effects

The current state is derived from the current mirror path rather than synchronously written from inside the effect. This keeps URL changes from displaying stale sources and avoids cascading render behavior associated with setting state directly in an effect body.

## Testing Guidance

Tests for this module should cover the observable contract rather than implementation timing:

1. A non-mirrorable URL returns `absent` without a fetch.
2. Missing runtime configuration returns `absent` without a fetch.
3. A valid candidate initially returns `probing`.
4. A successful `200` probe resolves to `found`.
5. A successful `206` probe resolves to `found`.
6. A non-success probe resolves to `absent`.
7. A rejected probe resolves to `absent`.
8. An unchanged revalidation leaves the source unchanged.
9. An updated revalidation appends an encoded version query parameter.
10. A failed revalidation keeps the discovered source.
11. Changing the URL does not expose the prior artifact's source.
12. Unmounting or changing the URL prevents stale asynchronous callbacks from updating state.

Tests should also verify that the viewer can retain its original `claude.ai` fallback whenever `src` is null.

## Summary

Claude Mirror Src Hooks is a narrowly scoped integration hook for transparent, self-hosted Claude artifact delivery. It derives a host mirror path, probes it efficiently, reports `probing` during cold resolution, falls back safely when the mirror is unavailable, and refreshes an existing mirror only when revalidation detects a new artifact version. The result is a stable `ClaudeMirrorState` contract that keeps embedding components simple while isolating endpoint configuration, proxy behavior, and cache freshness logic behind the hook.
