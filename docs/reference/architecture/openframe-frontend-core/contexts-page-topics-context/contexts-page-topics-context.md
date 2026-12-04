# Contexts Page Topics Context

The Contexts Page Topics Context module provides the shared page identity used by OpenFrame surfaces that need to act on or explain the page currently being viewed. It supplies a single provider-level configuration for the host mount path, the effective page address, and whether topic metadata should be displayed.

The module is implemented in the `@flamingo-stack/openframe-frontend-core` artifact and is consumed by the web application through the frontend-core package. Its source is [page-topics-context.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/contexts/page-topics-context.tsx).

## Purpose and Scope

The Contexts Page Topics Context module solves a coordination problem between a host application and reusable page surfaces:

- The host decides once where its hub pages are mounted, such as `/help-center`.
- The context derives the topic from the page address rather than requiring every surface to receive a topic prop.
- The context preserves the full page address for labels and diagnostics.
- Nested providers can override selected settings for a subtree.
- Consumers can determine whether topic stamps should be visible without coupling themselves to provider implementation details.

The module does not fetch page data, change browser history, or own routing. It delegates path normalization and topic derivation to the `utils/page-topics` helpers and delegates the default pathname lookup to the navigation shim's `usePathname` hook.

## Architecture Overview

The module is a small React context boundary between the host router and reusable frontend-core surfaces.

```mermaid
flowchart TD
    HostRouter["Host Router"] --> RouterPath["Router Pathname"]
    HostRouter --> Provider["PageTopicsProvider"]
    ExplicitPath["Explicit Pathname"] --> Provider
    MountConfig["Optional Base Path"] --> Provider
    Provider --> Context["Page Topics Context"]
    Context --> TopicHook["usePageTopic"]
    Context --> AddressHook["usePageAddress"]
    Context --> StampHook["usePageTopicStamp"]
    TopicHook --> TopicHelpers["pageTopicFor"]
    AddressHook --> AddressHelpers["pageAddressFor"]
    TopicHook --> Surfaces["FAQ, Ask Card, and Chat Surfaces"]
    AddressHook --> TopicLabel["Page Topic Label"]
    StampHook --> Surfaces
```

### Runtime Responsibilities

| Element | Responsibility |
| --- | --- |
| `PageTopicsProvider` | Creates or overrides the page topics context for a React subtree. |
| `PageTopicsValue` | Stores the effective base path, optional explicit pathname, and topic-stamp preference. |
| `usePageTopic` | Returns the topic path for the current page, or `undefined` without a provider. |
| `usePageAddress` | Returns the full page address used to derive the topic, or `undefined` without a provider. |
| `usePageTopicStamp` | Returns the effective display preference, defaulting to `false`. |
| `usePathname` | Supplies the router pathname when the provider does not receive one explicitly. |
| `pageTopicFor` | Removes the configured host mount from the page address and produces the page topic. |
| `pageAddressFor` | Produces the normalized address retained for display and diagnostics. |

## Provider Configuration

`PageTopicsProvider` accepts a configuration object with one required field and two optional behavior fields.

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `basePath` | `string` | Inherited value, otherwise unset | The host mount where hub pages are exposed, for example `/help-center`. The topic is derived relative to this mount. |
| `pathname` | `string` | Router pathname | The page address to use when a subtree is rendered for a different route than the router currently reports. |
| `showTopic` | `boolean` | Inherited value, otherwise `false` | Enables topic stamps on compatible surfaces. Individual surface props may still override this preference. |
| `children` | `ReactNode` | Required | The React subtree that can consume the context. |

The provider is intended to be mounted once at the host root. Nested providers are supported for special rendering cases, such as a prerendered layout slot or an embedded subtree that must temporarily use an explicit page address.

## Context Inheritance

The provider reads the enclosing context before creating its value. Each option follows an independent inheritance rule:

1. `basePath` uses the nearest explicit `basePath`; if absent, it inherits the enclosing provider's value.
2. `pathname` is not inherited by the provider implementation. An omitted nested `pathname` causes consumers to read the current router pathname.
3. `showTopic` uses the nearest explicit value; if absent, it inherits the enclosing provider's preference.
4. If there is no enclosing provider, the default stamp preference is disabled.

This means a nested provider can change the base path or display preference while leaving pathname resolution connected to the router. An explicit pathname is therefore a deliberate override for that subtree, not a general inherited value.

```mermaid
flowchart TD
    Outer["Outer Provider"] --> OuterValue["Base Path and Stamp Preference"]
    OuterValue --> Inner["Nested Provider"]
    InnerConfig["Nested Overrides"] --> Inner
    Inner --> InnerValue["Effective Nested Context"]
    Router["Current Router Path"] --> InnerValue
    InnerValue --> Consumers["Nested Consumers"]
```

## Page Identity Model

The module exposes two related but distinct values:

- **Page address**: the normalized route address read from the explicit `pathname` or the router. It retains the host mount and is suitable for a diagnostic or editor-facing stamp.
- **Page topic**: the page identity derived from the address with the configured `basePath` taken into account. It is the value used by page-aware surfaces to ask for content associated with the page.

For example, when the host mounts its hub at `/help-center` and the router address is `/help-center/devices`, the conceptual result is:

| Value | Result |
| --- | --- |
| Page address | `/help-center/devices` |
| Page topic | `/devices` |

The exact normalization behavior belongs to `pageAddressFor` and `pageTopicFor`. Consumers should use the hooks rather than reproduce path slicing or normalization locally.

## Hook Behavior

### `usePageTopic`

`usePageTopic()` returns a `string` containing the topic for the page on screen.

Resolution sequence:

1. Read the nearest `PageTopicsContext`.
2. Read the explicit provider pathname when present.
3. Otherwise read the pathname returned by `usePathname`.
4. Fall back to `/` if both pathname sources are nullish.
5. Call `pageTopicFor` with the selected pathname and the effective `basePath`.
6. Return `undefined` when no provider exists.

The no-provider result is intentional. It allows reusable surfaces to remain safe when rendered outside a page-topics-enabled host.

### `usePageAddress`

`usePageAddress()` follows the same source selection as `usePageTopic`, but calls `pageAddressFor` and keeps the host mount in the result. It is intended for the address portion of a topic stamp and for tooling that needs to explain which route supplied the topic.

### `usePageTopicStamp`

`usePageTopicStamp()` returns the effective `showTopic` preference. It returns `false` when no provider exists, so surfaces can conditionally render their topic metadata without null checks.

## Data Flow

```mermaid
sequenceDiagram
    participant Host as Host Application
    participant Provider as PageTopicsProvider
    participant Router as Router Pathname
    participant Hook as Consumer Hook
    participant Helper as Page Topic Helpers
    participant Surface as Page Surface

    Host->>Provider: Configure basePath, pathname, and showTopic
    Provider->>Router: Read pathname when no explicit pathname exists
    Surface->>Hook: Request page topic or address
    Hook->>Provider: Read nearest context
    Hook->>Router: Read current pathname when needed
    Hook->>Helper: Normalize address or derive topic
    Helper-->>Hook: Return page identity
    Hook-->>Surface: Return topic, address, or stamp preference
```

## Surface Integration

The context is designed for surfaces that operate on the current page, including:

- FAQ blocks that need to select page-specific questions.
- Ask cards that need to construct a page-specific request.
- Chat quick actions that should be associated with the page being viewed.
- Topic labels that show the page address and, when different, the topic used for lookup.

These surfaces should read `usePageTopic`, `usePageAddress`, and `usePageTopicStamp` as needed. They should not require callers to thread a topic prop through every component. A surface-specific `showTopic` prop may still take precedence over the provider-level display preference, as described by the provider contract.

```mermaid
flowchart LR
    Page["Page Address"] --> Context["PageTopicsProvider"]
    Context --> Topic["Page Topic"]
    Context --> Address["Page Address for Stamp"]
    Context --> Preference["Show Topic Preference"]
    Topic --> FAQ["FAQ Block"]
    Topic --> Ask["Ask Card"]
    Topic --> Quick["Chat Quick Actions"]
    Address --> Label["Page Topic Label"]
    Preference --> Label
```

## Rendering and Memoization

The provider creates its context value with `useMemo`. The memoized value is recomputed when one of the effective inputs changes:

- the effective `basePath`;
- the explicit `pathname`; or
- the effective `showTopic` preference.

This keeps the context value referentially stable across renders when those inputs are unchanged. The provider itself remains a client component because it uses React context and pathname hooks.

The hooks do not maintain a separate page-topic store. They derive values from the current context and pathname at read time. This avoids stale topic state when navigation changes the router pathname.

## Process Flows

### Normal Routed Page

```mermaid
flowchart TD
    Start["Page Renders"] --> ProviderCheck{{"Provider Available?"}}
    ProviderCheck -->|"No"| Undefined["Return Undefined or False"]
    ProviderCheck -->|"Yes"| PathChoice{{"Explicit Pathname?"}}
    PathChoice -->|"Yes"| Explicit["Use Provider Pathname"]
    PathChoice -->|"No"| RouterPath["Use Router Pathname"]
    Explicit --> Address["Resolve Page Address"]
    RouterPath --> Address
    Address --> Topic["Resolve Page Topic"]
    Topic --> Surface["Render Page-Aware Surface"]
```

### Subtree with an Explicit Address

An explicit pathname is useful when a layout or embedded subtree is rendered for one page while the router temporarily reports another address. The provider supplies the intended address until the subtree can use the normal router-derived value again.

```mermaid
flowchart TD
    Layout["Layout Slot"] --> Override["Nested Provider with Pathname"]
    Override --> Address["Explicit Page Address"]
    Address --> Topic["Derived Page Topic"]
    Topic --> Render["Stable Subtree Rendering"]
    Hydrate["Router Hydrates"] --> Normal["Normal Router Path"]
    Normal --> Render
```

## Failure and Boundary Behavior

The module has intentionally conservative boundary behavior:

- **No provider**: `usePageTopic` and `usePageAddress` return `undefined`; `usePageTopicStamp` returns `false`.
- **No explicit pathname**: the hooks use the navigation shim's pathname result.
- **Nullish router pathname**: the hooks use `/` as the fallback input to the path helpers.
- **No base path**: the path helpers receive an undefined base path and determine the topic from the root-mounted page address.
- **Nested provider**: inherited base path and stamp settings remain available unless explicitly replaced.
- **Surface-level display override**: a consumer can choose not to display a stamp even when the provider enables it, or display it according to its own contract.

The module does not validate route ownership or verify that a topic exists in a backend data source. Those concerns belong to the page-topic utility layer and the consuming surface.

## Usage Pattern

A host normally mounts the provider around the page-aware portion of the application:

```tsx
import { PageTopicsProvider } from '@flamingo-stack/openframe-frontend-core/contexts/page-topics-context';

export function HelpCenterShell({ children }: { children: React.ReactNode }) {
  return (
    <PageTopicsProvider basePath="/help-center" showTopic>
      {children}
    </PageTopicsProvider>
  );
}
```

A consumer then derives the identity without accepting a topic prop:

```tsx
import {
  usePageAddress,
  usePageTopic,
  usePageTopicStamp,
} from '@flamingo-stack/openframe-frontend-core/contexts/page-topics-context';

export function PageAwareSurface() {
  const topic = usePageTopic();
  const address = usePageAddress();
  const showTopic = usePageTopicStamp();

  if (!topic) return null;

  return {
    topic,
    address,
    showTopic,
  };
}
```

The import paths shown above express the module's public role. The consuming application should use the package export map provided by its installed frontend-core version.

## Maintenance Guidance

When changing this module:

1. Preserve the distinction between the full page address and the derived page topic.
2. Keep the provider-level decision at the host root where possible.
3. Use `pageTopicFor` and `pageAddressFor` rather than duplicating normalization logic.
4. Maintain the no-provider behavior because reusable surfaces may render outside the provider.
5. Treat an explicit pathname as a rendering override, especially for hydration and layout-slot scenarios.
6. Update consumers and tests if the inheritance rules change, particularly the non-inheritance behavior of `pathname`.
7. Keep topic display opt-in by default to avoid adding editor-facing metadata to unrelated surfaces.

## Module Summary

The Contexts Page Topics Context module is the page-identity boundary for frontend-core surfaces. `PageTopicsProvider` supplies host routing context, `usePageTopic` exposes the normalized topic used for page-aware operations, `usePageAddress` exposes the original address used for explanation and labeling, and `usePageTopicStamp` exposes the shared display preference. Together they let FAQ, ask, and chat surfaces agree on page identity without prop drilling or duplicated route parsing.
