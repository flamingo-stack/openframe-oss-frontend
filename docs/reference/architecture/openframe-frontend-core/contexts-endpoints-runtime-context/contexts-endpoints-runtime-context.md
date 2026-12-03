# Contexts Endpoints Runtime Context

The Contexts Endpoints Runtime Context module provides a host-controlled collection of API endpoint URLs to OpenFrame frontend-core components, hooks, and utilities. It allows the same library code to run in the hub and in embedded applications while each host supplies its own canonical or proxied paths.

The module is implemented in the external `@flamingo-stack/openframe-frontend-core` artifact. The source file is [endpoints-runtime-context.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/contexts/endpoints-runtime-context.tsx).

## Purpose And Scope

The Contexts Endpoints Runtime Context module solves a deployment-boundary problem: reusable frontend components should not hard-code the hub's API paths when they are hosted behind a reverse proxy or embedded in another application.

A host application provides an `EndpointsRuntime` value at the provider boundary. Consumers then choose one of two access policies:

- `useEndpointsRuntime` is optional and returns `null` when no provider is present. It is appropriate for features that can silently skip network work.
- `useRequiredEndpointsRuntime` is strict and throws when no provider is present. It is appropriate for features that cannot operate without endpoint configuration.

The module does not perform HTTP requests, validate URL shapes, construct a provider, or define server routes. It only stores and retrieves the runtime endpoint configuration through React context.

## Architectural Role

The context sits between a host application's provider tree and library consumers. The hub can provide canonical paths, while an embedded application can provide equivalent paths routed through its own proxy. The consuming components remain unaware of which host supplied the URLs.

```mermaid
flowchart LR
    HostApp["Host Application"] --> Provider["Endpoints Runtime Provider"]
    Provider --> Context["Endpoints Runtime Context"]
    Context --> Optional["Optional Consumers"]
    Context --> Required["Required Consumers"]
    Optional --> RequestA["Feature Fetches"]
    Required --> RequestB["Required Submissions"]
    Proxy["Reverse Proxy"] --> Provider
```

### Host And Embedded Deployment Model

The intended deployment model has two provider configurations:

1. The hub mounts a root runtime provider containing its canonical endpoint paths.
2. An embedded application mounts its own provider containing remapped or proxied paths, such as a host-specific `/api/mingo-guide/*` path family.

The context therefore separates endpoint ownership from component implementation. A library consumer asks for a capability URL rather than assuming that the hub's route is available in the current origin.

```mermaid
flowchart TD
    Hub["Hub Application"] --> HubProvider["Canonical Runtime Value"]
    Embed["Embedded Application"] --> EmbedProvider["Proxied Runtime Value"]
    HubProvider --> Shared["Shared Library Consumers"]
    EmbedProvider --> Shared
    Shared --> HostRoute["Host-Owned Endpoint"]
```

## Core API

### `EndpointsRuntime`

`EndpointsRuntime` is the configuration object stored in the context. Required properties represent capabilities that the library expects a host to support. Optional properties represent features that can degrade gracefully when a host does not expose the corresponding service.

| Property | Shape | Required | Runtime Use |
| --- | --- | --- | --- |
| `announcementsUrl` | `string` | Yes | Retrieves the active announcement for announcement-bar mounting and refocus revalidation. |
| `accessCode.validateUrl` | `string` | Yes | Submits an access-code validation request. |
| `accessCode.consumeUrl` | `string` | Yes | Submits an access-code consumption or redemption request after registration. |
| `contactUrl` | `string` | Yes | Submits contact-form data. |
| `formDraftsUrl` | `string` or `undefined` | No | Base URL for saving public form drafts and reading a draft by resume token. |
| `storageViewBaseUrl` | `string` or `undefined` | No | Base URL for private-storage viewing and artifact mirror URLs used by Claude embeds. |
| `faqsUrl` | `string` or `undefined` | No | Host FAQ-list URL used by FAQ sections and shared page FAQ blocks. |
| `iconsUrl` | `string` or `undefined` | No | Host icon-image base URL. The library does not fetch this URL automatically. |
| `youtubePosterBaseUrl` | `string` or `undefined` | No | Host resolver base URL for selecting the sharpest available YouTube poster. |

The module treats these values as opaque strings. URL normalization, authentication, request methods, response parsing, and server-side authorization belong to the consuming feature or host application.

### `EndpointsRuntimeContext`

`EndpointsRuntimeContext` is created with a default value of `null`. This default is significant:

- It makes provider absence observable to consumers.
- It enables optional consumers to no-op without inventing fallback routes.
- It enables the required hook to produce a targeted configuration error.

### `useEndpointsRuntime`

`useEndpointsRuntime()` reads the current context and returns either the configured `EndpointsRuntime` object or `null`.

Use this hook when the feature can remain rendered without making its request. The documented example is announcement polling on a page outside the provider tree. A caller should branch on the returned value before attempting to use endpoint properties.

Conceptually:

```typescript
const runtime = useEndpointsRuntime()

if (!runtime) {
  return
}

// A feature-specific request can use runtime.announcementsUrl.
```

### `useRequiredEndpointsRuntime`

`useRequiredEndpointsRuntime()` reads the current context and returns an `EndpointsRuntime` object. If the provider is missing, it throws an error explaining how to configure the hub, an embedded application, or a test environment.

Use this hook when continuing without endpoint configuration would make the feature invalid, such as contact-form submission or access-code validation.

The failure is deliberately immediate. It identifies a provider-tree configuration error near the consumer instead of allowing a later request to fail with an ambiguous missing URL.

## Endpoint Capability Details

### Announcement Retrieval

`announcementsUrl` identifies the host endpoint used to retrieve the active announcement. The runtime contract calls out two consumption moments:

- initial announcement-bar mounting
- revalidation when the application regains focus

The context does not define polling intervals or cache behavior. Those decisions remain in the announcement consumer.

### Access-Code Operations

The `accessCode` group contains two independent URLs:

- `validateUrl` is used to check an access code.
- `consumeUrl` is used to redeem the code after registration.

Grouping these values makes the two-step lifecycle explicit while allowing a host to route validation and consumption independently.

### Contact Submission

`contactUrl` identifies the endpoint used by the contact form. It is required because a host that renders the form must provide a submission destination. The context does not define the form schema or the response contract.

### Form-Rescue Drafts

`formDraftsUrl` is optional. When supplied, the host exposes a base for:

- `POST <base>` to save a partially completed public form, upserted by `attempt_id`
- `GET <base>/resume/<token>` to retrieve a saved draft for a resume link

The exact suffixes shown above are part of the documented consumer convention for this base URL. A host without form-rescue endpoints omits the property. In that case, forms retain only a draft on the current device rather than probing for a remote service.

### Storage Viewing

`storageViewBaseUrl` is optional and represents the base of a host's private-storage view proxy. The documented view shape is `<base>/<bucket>/<object>`. Claude embeds derive artifact mirror URLs beneath this base, including a `design-briefs` path and an artifact identifier.

When the property is absent, Claude embeds fall back to `claude.ai`. The contract explicitly avoids probing for a missing proxy.

### FAQ Retrieval

`faqsUrl` is optional. When present, FAQ sections and shared pages use the host's FAQ list for questions associated with the current page topic.

When absent, the FAQ section can request the same-origin FAQ route used by the hub. This fallback belongs to the FAQ consumer rather than to the context itself. The context only communicates whether the host supplied an override.

### Icon Images

`iconsUrl` is an optional base for host-served icon images. The documented image shape is `<base>/<name>?theme=light|dark`.

The library does not fetch this endpoint automatically. Instead, consumers that need an icon outside React can derive an image URL from the configured base, while the React entity-icon component can draw the same icon value. This keeps endpoint configuration separate from rendering policy.

### YouTube Posters

`youtubePosterBaseUrl` is an optional base for a server-side YouTube poster resolver. A resolver receives a video identifier beneath the base and redirects to the sharpest poster that actually exists.

This server-side resolution exists because a browser cannot reliably distinguish a missing YouTube poster size from YouTube's placeholder response. If the property is absent, the player uses the universally available `hqdefault` poster instead.

## Data Flow

The context's data flow is intentionally small: a host creates a value, React makes it available to descendants, and a consumer selects optional or required access. Network behavior begins only after a consumer has read the value.

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Provider as Runtime Provider
    participant Hook as Library Hook
    participant Feature as Feature Consumer
    participant Api as Host Endpoint
    Host->>Provider: Supply endpoint configuration
    Feature->>Hook: Read runtime configuration
    Hook-->>Feature: Return value or null
    Feature->>Api: Request using selected URL
    Api-->>Feature: Return feature response
```

### Optional Consumer Flow

```mermaid
flowchart TD
    Start["Optional Feature Renders"] --> Read["Call useEndpointsRuntime"]
    Read --> Present{{"Provider Present?"}}
    Present -->|"No"| Skip["Skip Network Work"]
    Present -->|"Yes"| Select["Select Capability URL"]
    Select --> Fetch["Perform Feature Request"]
    Fetch --> Finish["Render Result"]
```

### Required Consumer Flow

```mermaid
flowchart TD
    Start["Required Feature Renders"] --> Read["Call useRequiredEndpointsRuntime"]
    Read --> Present{{"Provider Present?"}}
    Present -->|"No"| Error["Throw Configuration Error"]
    Present -->|"Yes"| Select["Select Required URL"]
    Select --> Submit["Perform Required Request"]
    Submit --> Finish["Render Result"]
```

## Provider Configuration Guidance

The provider value should be memoized by the host application. The source contract specifically warns that changing the object reference can invalidate descendant effect dependency arrays and cause unnecessary refetches.

A host should therefore treat the runtime value as stable configuration:

```typescript
const endpoints = useMemo(
  () => ({
    announcementsUrl: announcementEndpoint,
    accessCode: {
      validateUrl: accessCodeValidationEndpoint,
      consumeUrl: accessCodeConsumptionEndpoint,
    },
    contactUrl: contactEndpoint,
  }),
  [announcementEndpoint, accessCodeValidationEndpoint, accessCodeConsumptionEndpoint, contactEndpoint],
)
```

Optional capability properties should be omitted when the host does not support them. They should not be replaced with guessed routes, empty strings, or URLs that are expected to fail. This lets consumers select their documented fallback behavior without network probing.

## Usage Selection Guide

| Consumer Requirement | Recommended Hook | Behavior Without Provider |
| --- | --- | --- |
| The feature can render without fetching | `useEndpointsRuntime` | Returns `null`; the feature skips the optional operation. |
| The feature requires an endpoint to function | `useRequiredEndpointsRuntime` | Throws a descriptive configuration error. |
| The feature has a host-specific enhancement | `useEndpointsRuntime` | Omit the enhancement and use the consumer's documented fallback. |
| The feature submits required user data | `useRequiredEndpointsRuntime` | Fail early because the provider contract is incomplete. |

## Error Handling And Failure Modes

### Missing Provider For Optional Consumers

No exception is raised. The hook returns `null`. The consumer is responsible for avoiding endpoint access and deciding whether to skip, hide, or otherwise degrade the feature.

### Missing Provider For Required Consumers

The strict hook throws an error with guidance for three environments:

- the hub should mount its root runtime provider
- an embedded application should mount a provider with proxied URLs
- tests and Storybook should mount a provider with mocked endpoints

This error is a programming and composition failure, not an HTTP failure.

### Missing Optional Capability

An optional property being absent is a supported configuration state. Consumers are expected to use their own documented fallback. Examples include local-only form drafts, Claude-host fallback behavior, same-origin FAQ retrieval, and the default YouTube poster.

### Unstable Provider Value

Replacing the provider value object on every render can trigger downstream effects and redundant refetches. Memoization is therefore a performance and correctness consideration for consumers that include runtime properties in effect dependencies.

## Testing And Storybook

Tests and Storybook stories that render required consumers must provide a runtime value. The source contract recommends wrapping the rendered tree in `EndpointsRuntimeContext.Provider` with mocked endpoints. A hub-level runtime provider can also be used when the test environment already supplies one.

Test scenarios should cover both access policies:

1. An optional consumer outside a provider returns `null` and does not initiate its optional request.
2. A required consumer outside a provider throws the documented configuration error.
3. A configured consumer reads the expected URL without rewriting it.
4. A host that omits an optional property follows the consumer's fallback path and does not probe for a missing service.
5. A stable provider value does not cause avoidable effect reruns when unrelated host state changes.

## Security And Boundary Considerations

The context is a transport of configuration, not an authorization boundary. A URL being present does not grant access to the endpoint. The host service must still enforce authentication, authorization, tenant isolation, request validation, and response safety.

Embedded applications should ensure that proxied URLs preserve the intended authentication and origin policy. Consumers should not assume that a URL is same-origin merely because it came from the runtime context.

Because the context stores endpoint strings, hosts should avoid placing secrets, bearer tokens, or other credentials in the values. Credentials belong in the host's authenticated request mechanism.

## Maintenance Notes

When adding an endpoint capability:

1. Decide whether the capability is required for the consuming feature or optional with a documented fallback.
2. Add the property to `EndpointsRuntime` with a precise consumer-facing comment.
3. Keep route construction in the host or consuming feature rather than in the context accessor.
4. Update provider configuration in every host that renders the affected consumer.
5. Add missing-provider and missing-optional-capability tests.
6. Preserve provider-value memoization guidance.

When changing or removing a public property, inspect all hosts and library consumers before making the change. The current module is part of the published `@flamingo-stack/openframe-frontend-core` artifact consumed by this frontend application.

## Summary

The Contexts Endpoints Runtime Context module is a small but important integration boundary. It gives shared frontend-core code a stable, host-supplied endpoint contract without coupling that code to a single deployment topology.

Its key design rules are:

- use the optional hook for features that can gracefully do nothing
- use the required hook for features that cannot function without configuration
- omit unsupported optional capabilities instead of probing guessed routes
- memoize provider values to prevent unnecessary downstream refetches
- treat endpoint configuration as routing information, not authorization
