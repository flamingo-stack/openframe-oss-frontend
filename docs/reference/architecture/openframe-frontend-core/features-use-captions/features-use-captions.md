# Features Use Captions

The Features Use Captions module is the application-facing caption URL adapter for video and media entities. It is consumed from the `@flamingo-stack/openframe-frontend-core` package and gives React components one runtime-aware API for obtaining main-video and highlight caption tracks.

The module deliberately separates URL derivation from runtime configuration. Pure helpers determine whether caption data exists and construct the canonical relative route; `useCaptions` binds those helpers to the current chat runtime so consumers do not read endpoint configuration themselves.

## Module Scope

The Features Use Captions module contains two public core components:

| Component | Responsibility |
| --- | --- |
| `CaptionsApi` | TypeScript contract for the pre-bound caption operations returned by the hook. |
| `useCaptions` | React hook that reads the ambient runtime endpoint and memoizes the caption operations. |

The implementation is provided by the OpenFrame OSS Library at [`use-captions.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/use-captions.ts). This frontend repository consumes the library artifact `@flamingo-stack/openframe-frontend-core` at the pinned package URL recorded in the repository ecosystem metadata.

## Architectural Role

The hook is a narrow integration boundary between presentation components and the chat runtime. Components supply entity identity, and when available, SRT content fields. The hook supplies the runtime-specific captions route prefix and delegates URL construction to the endpoint-agnostic captions URL helpers.

```mermaid
flowchart LR
    Consumer["Video or media consumer"] --> Hook["useCaptions hook"]
    Hook --> Runtime["Chat runtime endpoints"]
    Hook --> Derivation["Caption URL helpers"]
    Derivation --> Tracks["Main and highlight track URLs"]
    Tracks --> Consumer
```

### Runtime Dependency

`useCaptions` reads the optional chat runtime with `useChatRuntime()`. If no runtime endpoint configuration is available, the URL helpers use the default same-origin captions path. When a host or embedder supplies `endpoints.captionsUrlPrefix`, the hook binds that prefix into every operation.

The runtime endpoint is a plain path base, such as `/content/api/captions`; it is not expected to contain query parameters. This allows the same feature package to operate in the hub and in proxied embedded surfaces.

## Public API

### CaptionsApi

`CaptionsApi` exposes three operations:

| Operation | Inputs | Result | Intended use |
| --- | --- | --- | --- |
| `forEntity` | Entity type and a nullable entity containing an ID and optional SRT fields | `EntityCaptionUrls` | Entity rows that can indicate whether caption content is present. |
| `forEntityId` | Entity type and entity ID | Required main and highlight URLs | Chat cards or other surfaces that know identity but not SRT content. |
| `rebase` | A nullable or undefined URL | The original value or a URL rebased to the configured host | Adapting an already-built relative captions URL. |

A minimal usage pattern is:

```typescript
const captions = useCaptions();

const tracks = captions.forEntity('webinar', {
  id: item.id,
  srt_content: item.srt_content,
  highlight_srt_content: item.highlight_srt_content,
});

const chatCardTracks = captions.forEntityId('webinar', item.id);
```

The hook returns stable operations for a stable endpoint configuration because the API object is memoized with `useMemo`. When the runtime endpoint configuration changes, a new API object is created so subsequent calls use the new host base.

## Caption Data Model

The pure captions URL module defines the input and output shapes used by the hook:

```typescript
interface CaptionSrtFields {
  id: string | number;
  srt_content?: string | null;
  highlight_srt_content?: string | null;
}

interface EntityCaptionUrls {
  captionsUrl?: string;
  highlightCaptionsUrl?: string;
}
```

`forEntity` is presence-gated. A missing entity returns an empty object. A missing or empty SRT value produces no URL for that track, allowing a caller to attach only tracks that are actually available.

`forEntityId` is identity-based rather than presence-based. It returns both URL fields even when the caller has no SRT columns, which is useful when the caption service can resolve availability from the entity identity.

## URL Construction

The URL derivation layer uses the default relative route `/api/captions`. For an entity with caption content, the main track follows this shape:

```text
/api/captions/{entityType}/{entityId}?v={contentFingerprint}
```

The highlight track uses the same route with a variant marker:

```text
/api/captions/{entityType}/{entityId}?v={contentFingerprint}&variant=highlight
```

The content fingerprint is formed from the SRT content length and its first eight characters after whitespace is removed. It provides a lightweight version query value so a changed caption payload can produce a different URL without exposing the complete SRT body in the URL.

When the endpoint prefix is configured, the default path is rebased onto that prefix. For example, a relative `/api/captions/...` route can become `/content/api/captions/...` for a proxied embedder. URLs that do not begin with the default captions path are returned unchanged by `rebase`.

```mermaid
flowchart TD
    Input["Entity type, ID, and SRT fields"] --> Present{{"Caption content present?"}}
    Present -->|"No"| Empty["Omit that track URL"]
    Present -->|"Yes"| Fingerprint["Build length and prefix fingerprint"]
    Fingerprint --> Relative["Build relative captions route"]
    Relative --> Prefix{{"Custom endpoint prefix?"}}
    Prefix -->|"No"| Default["Keep /api/captions route"]
    Prefix -->|"Yes"| Rebased["Rebase onto configured host path"]
```

## Operation Flows

### Entity-Based Resolution

Use `forEntity` when the entity row includes SRT columns. The main track is derived from `srt_content`; the highlight track is derived from `highlight_srt_content` and receives the `highlight` variant. Each field is independently optional.

```mermaid
sequenceDiagram
    participant View as "Media view"
    participant Hook as "useCaptions"
    participant URL as "Caption URL helper"
    participant Runtime as "Chat runtime"
    View->>Hook: forEntity(entity type, entity fields)
    Hook->>URL: getEntityCaptionUrls(endpoint, type, entity)
    URL->>URL: Check each SRT field
    URL->>Runtime: Use configured captions prefix when present
    Runtime-->>URL: Endpoint-aware track URLs
    URL-->>Hook: Optional main and highlight URLs
    Hook-->>View: EntityCaptionUrls
```

### Identity-Based Resolution

Use `forEntityId` when a card or other consumer has only an entity type and ID. This operation does not inspect SRT content, so it always returns both the main and highlight URL shapes.

### Rebasing Existing URLs

Use `rebase` when another helper has already produced a relative captions URL. The operation preserves null and undefined values, ignores unrelated URLs, and changes only URLs rooted at the default captions path when a custom endpoint base is active.

## Consumers and Integration Boundaries

The code graph identifies these library components as direct callers of `useCaptions`:

- `EntityVideoSection`, for entity video presentation.
- `useWalkthroughVideo`, for walkthrough playback.
- `OnboardingGuideDetailView`, for onboarding guide media.
- `ReleaseDetailPage`, for product release media.

These consumers should call the hook rather than reading `chat-runtime` endpoint values directly. This keeps endpoint rebasing, query versioning, and highlight-track conventions consistent across the application.

```mermaid
flowchart TD
    Runtime["Chat runtime"] --> Captions["Features Use Captions"]
    Captions --> EntityVideo["Entity video section"]
    Captions --> Walkthrough["Walkthrough video hook"]
    Captions --> Onboarding["Onboarding guide detail"]
    Captions --> Release["Release detail page"]
```

## Configuration and Deployment Considerations

- The host should provide `endpoints.captionsUrlPrefix` when captions are served behind a proxy or under an embedder-specific path.
- If the prefix is omitted, consumers receive same-origin relative URLs rooted at `/api/captions`.
- The prefix should be a path base without query parameters; query parameters are added by the URL derivation helper.
- Consumers should treat `forEntity` results as optional and avoid rendering a track whose URL is absent.
- Consumers using `forEntityId` should be prepared for the caption service to determine availability after the URL is requested.
- The hook must run beneath the application runtime provider. The hook uses the optional runtime accessor, so the absence of runtime configuration falls back to the default path rather than requiring every caller to provide a host-specific endpoint.

## Error and Edge-Case Behavior

| Situation | Behavior |
| --- | --- |
| Entity is null or undefined | `forEntity` returns `{}`. |
| Main SRT content is empty or absent | `captionsUrl` is omitted. |
| Highlight SRT content is empty or absent | `highlightCaptionsUrl` is omitted. |
| Entity ID is a string or number | Both forms are interpolated into the route. |
| Runtime endpoints are absent | The default `/api/captions` base is used. |
| Existing URL is null or undefined | `rebase` returns it unchanged. |
| Existing URL is unrelated to captions | `rebase` returns it unchanged. |
| Custom prefix equals the default path | `rebase` avoids unnecessary rewriting. |

The hook itself does not fetch caption files, parse SRT content, validate server responses, or render media tracks. Those responsibilities remain with the consuming playback or presentation layer.

## Testing and Maintenance Guidance

When changing this module, preserve the separation between runtime binding and pure URL derivation:

1. Test URL derivation independently with and without each SRT field.
2. Test main and highlight variants separately.
3. Test default and custom endpoint prefixes.
4. Test null, undefined, empty, and unrelated values passed to `rebase`.
5. Test hook memoization when the endpoint object is unchanged and when it changes.
6. Test consumers with missing optional URLs so caption support remains progressive rather than mandatory.

The source file and its helper module are owned by the OpenFrame OSS Library, while this repository consumes the published frontend-core artifact. Changes to the derivation contract should therefore be coordinated with library consumers and the runtime provider contract rather than implemented as one-off URL logic in an application component.

## Related Source Components

The following source components are part of the same library boundary and are referenced by this module:

- [`captions-url.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/features/captions-url.ts) provides `CaptionSrtFields`, `EntityCaptionUrls`, URL construction, content fingerprinting, and rebasing.
- [`chat-runtime-context.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/contexts/chat-runtime-context.ts) provides the runtime endpoint context consumed by the hook.

No additional local module documentation links are included because no sibling documentation files were generated or verified for this run.
