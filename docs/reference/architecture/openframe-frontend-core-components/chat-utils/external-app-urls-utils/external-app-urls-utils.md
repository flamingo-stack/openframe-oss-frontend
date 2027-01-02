# External App Urls Utils

The External App Urls Utils module provides stable URL builders for third-party application deep links used by OpenFrame chat surfaces. Its current scope is intentionally narrow: it exposes a ClickUp task URL helper and relies on the consumer to decide how that URL is rendered or opened.

The module is implemented in the published OpenFrame frontend library consumed by this application. The source file is [`external-app-urls.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/external-app-urls.ts).

## Module Role

External App Urls Utils sits at the boundary between normalized external-record identifiers and user-facing links. It prevents chat components from assembling vendor URLs independently and prevents malformed links when an external identifier is absent.

The module currently exports one function:

- `clickupTaskUrl` — converts a ClickUp external task identifier into a ClickUp task-detail URL, or returns `null` when the identifier is missing.

The implementation defines the ClickUp application origin locally as `https://app.clickup.com` and appends the task identifier beneath `/t/`.

## Architecture Overview

External App Urls Utils is a small library-side utility rather than a component or service. Callers provide an identifier, the utility returns either a complete external URL or `null`, and a UI consumer decides whether to render the result as a link, pass it into a navigation runtime, or omit the action.

```mermaid
flowchart LR
    Caller["Chat surface or mapper"] --> Helper["clickupTaskUrl"]
    Helper --> Decision{{"External ID present?"}}
    Decision -->|"Yes"| Url["https://app.clickup.com/t/{externalId}"]
    Decision -->|"No"| Empty["null"]
    Url --> Item["HoverDropdownItem href"]
    Empty --> Omit["No external link"]
    Item --> Dropdown["HoverDropdownItem renderer"]
```

## Core Components

### `clickupTaskUrl`

`clickupTaskUrl` accepts `string | null | undefined` and returns `string | null`.

Behavior:

1. A falsy identifier returns `null`.
2. A present identifier is interpolated into `https://app.clickup.com/t/{externalId}`.
3. The helper does not fetch ClickUp data, validate task existence, encode the identifier, or decide how the link opens.

Returning `null` is an intentional safety boundary. It prevents consumers from producing a visible URL ending in `/t/undefined` or `/t/null` when upstream records do not contain an external task identifier.

```typescript
import { clickupTaskUrl } from './external-app-urls';

const href = clickupTaskUrl(externalId);

if (href) {
  // Supply the URL to the appropriate link or navigation adapter.
}
```

The helper's source is [`clickupTaskUrl` in `external-app-urls.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/utils/external-app-urls.ts).

## Consumer Integration

The related `HoverDropdownItem` type accepts an optional `href`. This allows a caller to use the URL helper while keeping presentation and navigation policy in the UI layer. The dropdown component is defined in [`hover-dropdown.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/hover-dropdown.tsx).

A typical integration follows this sequence:

```mermaid
sequenceDiagram
    participant Record as "Chat record"
    participant Builder as "URL builder"
    participant Item as "HoverDropdownItem"
    participant User as "User"
    participant ClickUp as "ClickUp UI"

    Record->>Builder: Provide external task ID
    Builder-->>Record: Return URL or null
    Record->>Item: Set href when URL exists
    User->>Item: Select task row
    Item->>ClickUp: Navigate to task detail page
```

The `HoverDropdownItem` contract also supports `targetPlatform`, `path`, `alwaysNewTab`, `onClick`, and `secondaryAction`. External App Urls Utils does not populate or interpret those fields. In particular, navigation behavior remains with the caller's anchor renderer, which may use an embed-aware or chat-aware routing strategy.

## Data and Control Flow

The utility has no mutable state, asynchronous behavior, browser dependency, or network side effect. Its complete data flow is a pure transformation:

```mermaid
flowchart TD
    Input["string, null, or undefined external ID"] --> Guard{{"Value is truthy?"}}
    Guard -->|"No"| NullResult["Return null"]
    Guard -->|"Yes"| Interpolate["Append ID to ClickUp task path"]
    Interpolate --> Result["Return complete ClickUp URL"]
```

This design makes the helper safe to call during rendering and straightforward to test with present, empty, `null`, and `undefined` inputs.

## Boundaries and Non-Responsibilities

External App Urls Utils deliberately does not:

- Resolve ClickUp task metadata.
- Confirm that a task exists or that the user has access to it.
- Authenticate requests to ClickUp.
- Sanitize or canonicalize arbitrary ClickUp identifiers beyond the presence check.
- Open a new browser tab or select a navigation target.
- Render dropdowns, links, buttons, icons, or loading states.
- Build HubSpot or administrative URLs.

The source documentation notes that HubSpot and admin routes remain in the hub because they are consumed exclusively by hub-internal mappers. New vendor URL helpers should follow the same ownership boundary: place a helper in this shared module only when it is a reusable library-side deep link for frontend consumers.

## Dependency and Packaging Context

The helper is supplied by the `@flamingo-stack/openframe-frontend-core` package, consumed by this application through the OpenFrame OSS Library preview dependency pinned in the repository ecosystem metadata. The utility is therefore library code assembled into the application's frontend rather than an application-local route handler.

At the UI boundary, `HoverDropdownItem` is the relevant shape for presenting an optional external link. Its `href` is only one part of the item contract; the consuming surface remains responsible for choosing a renderer and applying any platform-specific navigation policy.

## Operational Considerations

- **Missing identifiers:** Treat `null` as the expected no-link result, not as an error.
- **External navigation:** The returned URL points to ClickUp and may require the user's ClickUp session or appropriate permissions.
- **Identifier handling:** The helper interpolates the supplied identifier directly. Callers should provide the identifier in the format expected by ClickUp and should not treat the helper as a general URL sanitizer.
- **Future expansion:** Additional shared third-party deep links can be added alongside `clickupTaskUrl`, while app-specific routes should remain in their owning application or hub mapper.

## Summary

External App Urls Utils centralizes the ClickUp task deep-link format used by chat experiences. Its small API provides a complete URL when an external identifier exists and a deliberate `null` result otherwise. Presentation, routing, permissions, and vendor-specific data retrieval remain outside the utility, allowing the same pure helper to support dropdown rows and other chat surfaces without coupling it to a particular UI implementation.
