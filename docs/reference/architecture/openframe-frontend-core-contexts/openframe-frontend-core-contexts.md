# Openframe Frontend Core Contexts

## Purpose

The Openframe Frontend Core Contexts module provides the runtime seams that let the shared `@flamingo-stack/openframe-frontend-core` library run in different hosts without coupling shared UI to a single router, API origin, chat deployment, or page layout. It is consumed by this repository's web application through the pinned OpenFrame OSS Library snapshot.

The module contains two kinds of integration mechanisms:

- **Runtime contexts** for host-supplied capabilities such as chat endpoints, assistant behavior, page topics, navigation, and Help Center typography.
- **A page-record external store** for publishing the record currently displayed by a page to chat and other distant consumers without threading props through the component tree.

The source implementation is in the [OpenFrame OSS Library context sources](https://github.com/flamingo-stack/openframe-oss-lib/tree/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts).

## Module Position

Openframe Frontend Core Contexts belongs to the OpenFrame Frontend Core artifact, which this application consumes at version `0.0.1124` through the package snapshot URL recorded in the repository ecosystem metadata. The contexts sit between host application providers and shared components, hooks, and utilities.

```mermaid
flowchart LR
    Host["Host Application"] --> Providers["Runtime Providers"]
    Providers --> Contexts["Openframe Frontend Core Contexts"]
    Contexts --> SharedUI["Shared Components and Hooks"]
    Contexts --> Chat["Chat and Assistant Surfaces"]
    Contexts --> Navigation["Navigation and Page Surfaces"]
    Contexts --> APIs["Configured API Endpoints"]
    Library["OpenFrame OSS Library"] --> Contexts
```

The context layer deliberately keeps host-specific decisions at provider boundaries. Shared consumers can remain reusable across the hub, an embedded application, tests, and Storybook.

## Architecture Overview

The module has seven source areas:

| Area | Responsibility | Primary Consumers |
| --- | --- | --- |
| Assistant runtime | Describes whether an assistant is available and how an ask surface opens it | FAQ cards, ask prompts, assistant launchers |
| Chat runtime | Supplies chat endpoints, attachment routes, identity routes, navigation, and content URL behavior | Embeddable chat, chat hooks, record cards, ticket surfaces |
| Endpoints runtime | Supplies non-chat API paths for announcements, access codes, forms, FAQs, related content, storage, icons, and video posters | Shared page components and form hooks |
| Help Center title size | Establishes a host-wide title size for Help Center pages | Page layouts and Help Center surfaces |
| Page record store | Publishes the record associated with the visible page | Chat empty states, command composition, record-aware interactions |
| Page topics | Derives the current page topic and address from provider configuration and routing | FAQ blocks, ask cards, and chat quick actions |
| Site navigation and fallback helpers | Provides a host link renderer and stable outer-provider defaults | Navigation surfaces and runtime provider composition |

```mermaid
flowchart TD
    Root["Host Root"] --> ChatProvider["Chat Runtime Provider"]
    Root --> EndpointProvider["Endpoints Runtime Provider"]
    Root --> TopicProvider["Page Topics Provider"]
    Root --> TitleProvider["Help Center Title Provider"]
    Root --> NavProvider["Site Navigation Provider"]
    Page["Page Surface"] --> PageRecord["Page Record Store"]
    Page --> TopicProvider
    ChatProvider --> ChatConsumers["Chat Consumers"]
    EndpointProvider --> ContentConsumers["Content and Form Consumers"]
    TopicProvider --> TopicConsumers["FAQ and Quick Action Consumers"]
    TitleProvider --> Layouts["Help Center Layouts"]
    NavProvider --> LinkSurfaces["External Link Surfaces"]
    PageRecord --> ChatConsumers
```

## Runtime Provider Rules

### Optional And Required Reads

The runtime contexts expose two access patterns where a runtime is required:

- An optional hook returns `null` when its provider is absent. This supports surfaces that can no-op or fall back to same-origin behavior.
- A required hook throws a descriptive error when its provider is absent. This protects consumers that cannot operate without configured endpoints or chat runtime data.

The pattern is used by `useAssistantRuntime`, `useChatRuntime`, `useRequiredChatRuntime`, `useEndpointsRuntime`, and `useRequiredEndpointsRuntime`. The Help Center title, page topics, and site navigation contexts instead provide meaningful defaults for their specific concerns.

### Provider Identity And Memoization

Provider values should be memoized by the host. A new object reference can invalidate downstream memoized consumers and effect dependencies, causing avoidable chat-tree re-renders or repeated endpoint fetches. The same requirement applies when a host uses `useOuterOrDefault` to create a fallback runtime.

### Outer Provider Precedence

`useOuterOrDefault` reads an outer context first and returns the caller's memoized fallback only when no outer value exists. This lets an embedded host override a hub default while preserving a stable provider tree. Its dependency list controls when the fallback factory is recomputed, so reactive callbacks must be represented by stable dependencies.

## Assistant Runtime

The assistant runtime is the seam for surfaces such as FAQ ask cards and prompt launchers. It is independent of the chat panel runtime because assistant availability, branding, question loading, and ask analytics can change with the visitor or mounted chat instance.

### Core Contracts

- `AssistantRuntime` declares `available`, optional assistant name and icon, an optional source, a prompt endpoint, an `open` callback, analytics callback, and card copy.
- `AssistantOpenRequest` carries an optional prompt, optional playbook request, and optional topic.
- `AssistantAskEvent` identifies the prompt and topic after a question is sent.
- `AssistantAskCardCopy` customizes title, description, and question count.
- `useAssistantRuntime` returns the nearest runtime or `null`.

The nearest provider wins. This allows an embedded chat mounted beside a page to capture ask actions from all descendants without passing callbacks through each FAQ or prompt component. If there is no provider, or `available` is false, ask surfaces should render no assistant launcher.

```mermaid
sequenceDiagram
    participant Surface as "Ask Surface"
    participant Runtime as "Assistant Runtime"
    participant Chat as "Mounted Chat"
    participant Analytics as "Analytics Consumer"

    Surface->>Runtime: Read availability and prompt configuration
    Runtime-->>Surface: Return nearest runtime
    Surface->>Runtime: Send open request with prompt and topic
    Runtime->>Chat: Open chat and optionally submit prompt
    Chat-->>Runtime: Question sent
    Runtime->>Analytics: Emit prompt id and topic
```

## Chat Runtime

`ChatRuntime` is the main host integration contract for the shared chat panel. It combines endpoint configuration, navigation behavior, identity namespacing, content URL composition, attachment support, image behavior, and media route configuration.

### Endpoint Configuration

The `endpoints` object includes:

- `chatStreamUrl` for streaming chat requests.
- `commandsUrl` for slash-command discovery.
- Optional conversation-list, ticket-agent, ticket-stream, ticket-read, search, document-link resolution, empty-state, and AI-agent configuration routes.
- `buildListUrl` for entity-card list requests.
- Required attachment upload, attachment-view prefix, and identity routes.
- Optional image proxy, image proxy bypass domains, generated image directory, captions prefix, and Supabase storage origin.

The endpoint values are paths from the perspective of the current host. An embedded application should point them at its reverse-proxy paths so chat, ticket, search, attachment, and media requests share the same authentication and origin policy.

### Navigation Configuration

The `navigation` object supports two modes:

- `host` delegates same-tab in-app navigation to the host's synchronous `navigate` callback.
- `embed` treats the chat as a guest surface and opens links externally, using `defaultContentOrigin` when a relative URL cannot be resolved to a platform.

`openExternal` must remain synchronous so browsers preserve the originating user gesture. `ownPage`, `opensTabs`, and `composeContentUrl` further control whether records remain in the host, whether a new-tab action is offered, and how a host composes record addresses.

The optional `source` identifies the chat platform where the host genuinely knows it in advance. It is not a substitute for server-side authorization or identity resolution. The runtime intentionally has no client-supplied user field; display identity comes from the server-resolved `useChatIdentity` flow.

### Strict And Optional Chat Reads

`useChatRuntime` returns the active runtime or `null`, allowing optional consumers to fall back to no-op or default behavior. `useRequiredChatRuntime` throws when chat internals render outside a provider, which makes missing root wiring visible in development and tests.

## Endpoints Runtime

`EndpointsRuntime` is independent from `ChatRuntime`. This separation allows a host to configure shared content and forms without mounting chat, or to embed chat without adopting every Help Center endpoint.

The contract contains:

- Announcement, access-code validation, and access-code consumption routes.
- Contact submission and optional form-draft persistence routes.
- Optional private-storage viewing, FAQ, related-content, icon, and YouTube poster routes.

`useEndpointsRuntime` is appropriate for optional polling or content surfaces that can skip work without a provider. `useRequiredEndpointsRuntime` is appropriate for operations such as form submission and access-code validation that cannot function safely without explicit endpoint configuration.

## Help Center Title Size

`HelpCenterTitleSizeProvider` establishes one host decision for Help Center page headers. The supported values are `h1` and `h2`; the default is `h1` when no provider is mounted.

`useHelpCenterTitleSize` lets shared pages pass the value to their layout instead of hard-coding a heading scale. A host that renders shared Help Center pages inside an application-style layout can mount one provider with `h2` at the root of that subtree.

## Page Record Store

The page-record implementation is an external store rather than a React context. A page renders `PageRecord` with a normalized `record://<type>/<id>` URI and an optional display name. The component renders nothing and registers its record while mounted.

The store assigns each mounted record a place. The record with the highest place is treated as the visible page, which handles nested layouts and later-mounted page regions. `usePageRecord` subscribes with `useSyncExternalStore`, providing a server-safe `null` snapshot. `currentPageRecord` offers an immediate read for send-time operations.

This design avoids prop drilling from a page deep in the tree to a chat mounted at the application root. Unmounting removes the record and notifies subscribers. A page with no single record states no record.

```mermaid
flowchart TD
    Layout["Page Layout"] --> RecordA["PageRecord: Device"]
    Detail["Nested Detail Surface"] --> RecordB["PageRecord: Ticket"]
    RecordA --> Store["Mounted Page Record Store"]
    RecordB --> Store
    Store --> Current["Highest Place Is Current"]
    Current --> Chat["Chat and Command Consumers"]
```

## Page Topics

`PageTopicsProvider` supplies the page mount path, an optional pathname override, and a default `showTopic` decision. It inherits missing values from an enclosing provider, which permits a root host configuration with local overrides.

- `usePageTopic` derives the topic from the configured pathname or router pathname.
- `usePageAddress` returns the page address used for display and diagnostics.
- `usePageTopicStamp` reports whether surfaces should show the topic stamp by default.

The provider normalizes a host mount such as a Help Center prefix before deriving the topic. This keeps FAQ blocks, assistant ask cards, and chat quick actions aligned without requiring each surface to receive a topic prop. A surface may still override the default display decision locally.

## Site Navigation Link Context

`SiteNavLinkProvider` exposes a host-specific `SiteNavLinkRenderer`. Without a provider, consumers use `defaultRenderSiteNavLink` from the shared navigation component. `useSiteNavLink` reads the nearest renderer for links outside headers, menus, and footers where those components usually accept their renderer directly.

This context changes presentation and host routing behavior without changing the link data model.

## Outer Runtime Defaults

`useOuterOrDefault` supports providers that need a default while allowing an embedding application to supply an outer value. Its behavior is:

1. Read the outer value from the supplied context.
2. Memoize the fallback produced by `factory` using the supplied dependency list.
3. Return the outer value when present, otherwise return the fallback.

The helper is especially useful for chat and endpoint runtimes shared by a hub and an embedded application. Hosts should keep the dependency list accurate and stabilize callbacks used by the factory. An unstable fallback causes the same downstream invalidation that direct inline provider values cause.

## Integration Flow

A typical host mounts runtime providers once near the application root, then places page-specific records and topic overrides around the relevant page subtree.

```mermaid
sequenceDiagram
    participant Host as "Host Root"
    participant Providers as "Runtime Providers"
    participant Page as "Page Surface"
    participant Chat as "Chat Surface"
    participant API as "Configured API"

    Host->>Providers: Mount memoized runtime values
    Page->>Providers: Read page topic and title size
    Page->>Page: Register current page record
    Chat->>Providers: Read chat and assistant runtime
    Chat->>Page: Read current page record when needed
    Chat->>API: Request chat, commands, identity, or attachments
    API-->>Chat: Return server-resolved data
```

## Testing And Storybook Guidance

Chat internals rendered directly in tests or Storybook should be wrapped in a `ChatRuntimeContext.Provider` with a complete mocked `ChatRuntime`, or in the host's runtime provider when that provider is available. Consumers that call `useRequiredEndpointsRuntime` similarly need an `EndpointsRuntimeContext.Provider` with mocked endpoint paths.

Tests should also cover the absence behavior of optional hooks, because `null` is an intentional signal rather than an error. For page records, verify registration, replacement by a later-mounted record, cleanup on unmount, and the server snapshot returning `null`.

## Operational Considerations

- Treat endpoint strings as host configuration, not as values to derive from an unrelated URL.
- Keep chat and endpoint runtime objects referentially stable.
- Do not pass client-side user identity through `ChatRuntime`; use the server-resolved identity contract.
- In embed mode, configure `defaultContentOrigin` whenever relative content links may be encountered.
- Keep `openExternal` synchronous when it is supplied.
- Configure attachment, ticket, search, document resolution, and media routes through the same reverse proxy when an embedded host requires authenticated cross-origin access.
- Use page topics and page records as contextual signals, not as authorization data.

## Component Reference

| Source | Core components |
| --- | --- |
| [Assistant runtime context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts/assistant-runtime-context.tsx) | `AssistantAskCardCopy`, `AssistantAskEvent`, `AssistantOpenRequest`, `AssistantRuntime`, `useAssistantRuntime` |
| [Chat runtime context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts/chat-runtime-context.tsx) | `ChatRuntime`, `useChatRuntime`, `useRequiredChatRuntime` |
| [Endpoints runtime context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts/endpoints-runtime-context.tsx) | `EndpointsRuntime`, `useEndpointsRuntime`, `useRequiredEndpointsRuntime` |
| [Help Center title size context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts/help-center-title-size-context.tsx) | `HelpCenterTitleSizeProviderProps`, `useHelpCenterTitleSize` |
| [Page record](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts/page-record.ts) | `PageRecordProps`, `StatedPageRecord`, `currentPageRecord`, `usePageRecord` |
| [Page topics context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts/page-topics-context.tsx) | `PageTopicsProvider`, `PageTopicsProviderProps`, `usePageAddress`, `usePageTopic`, `usePageTopicStamp` |
| [Site navigation link context](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts/site-nav-link-context.tsx) | `useSiteNavLink` |
| [Outer-or-default helper](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/contexts/use-outer-or-default.ts) | `useOuterOrDefault` |

## Source And Ownership

The documented implementations are supplied by the OpenFrame OSS Library rather than defined locally in this repository. Their source links are pinned to the commit used by the component inventory above. When changing host integration, update the application provider wiring and verify that the corresponding library contract still matches the consumed artifact version.
