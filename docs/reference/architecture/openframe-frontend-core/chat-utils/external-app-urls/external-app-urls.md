# External App Urls

The External App Urls module provides the chat-facing URL builders used to create deep links into third-party applications. It currently exposes one helper, `clickupTaskUrl`, which converts a ClickUp external task identifier into a ClickUp task-detail URL or returns `null` when the identifier is unavailable.

The module is implemented in the shared OpenFrame frontend library and consumed at runtime by applications that use the `@flamingo-stack/openframe-frontend-core` package. The implementation is intentionally small: it centralizes the ClickUp host and path format so chat chips and inline-card tracking rows do not assemble external URLs independently.

## Module Scope

External App Urls is a focused utility module rather than a service, component, or network client. It has these characteristics:

- **Pure computation:** It performs no network requests, storage access, routing, or side effects.
- **Single integration:** It currently supports ClickUp task deep links.
- **Nullable output:** Missing identifiers produce `null`, allowing callers to omit unavailable links safely.
- **Shared-library ownership:** The source belongs to OpenFrame OSS Library, while this frontend repository runs the packaged library code in its web applications.

The source implementation is available in [External App Urls in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/chat/utils/external-app-urls.ts).

## Architecture Overview

External App Urls sits at the boundary between normalized chat data and an external application link. Chat-facing surfaces provide an external identifier, the helper applies the shared ClickUp base URL and task path, and the resulting value is used by the presentation layer.

```mermaid
flowchart LR
    ChatData["Chat External Identifier"] --> UrlBuilder["clickupTaskUrl"]
    UrlBuilder -->|"valid identifier"| ClickUpUrl["ClickUp Task URL"]
    UrlBuilder -->|"missing identifier"| NoLink["null"]
    ClickUpUrl --> ChatSurface["Chat Link Surface"]
    ChatSurface --> ClickUp["ClickUp Web Application"]
```

The helper does not validate that a task exists in ClickUp. It only determines whether an identifier is present and formats the corresponding deep link.

## Public API

### `clickupTaskUrl`

```typescript
export function clickupTaskUrl(externalId: string | null | undefined): string | null
```

The function accepts a ClickUp external identifier and returns a URL for the ClickUp task-detail page.

| Input | Result |
| --- | --- |
| Non-empty string | `https://app.clickup.com/t/<externalId>` |
| `null` | `null` |
| `undefined` | `null` |
| Empty string | `null` |

The function uses a falsy check, so an empty string is treated as unavailable. A non-empty string is interpolated into the path without additional transformation.

### URL Construction

The module keeps the host in the `CLICKUP_APP_BASE` constant:

```typescript
const CLICKUP_APP_BASE = 'https://app.clickup.com';
```

For a valid identifier, the helper appends `/t/` and the identifier:

```typescript
const url = clickupTaskUrl('abc123');
// https://app.clickup.com/t/abc123
```

The helper returns `null` rather than constructing a URL containing `undefined`. This protects callers from rendering visibly broken links when upstream chat or integration data does not include an external identifier.

## Data Flow

A typical data flow begins with an integration record or chat entity that carries a ClickUp identifier. A chat chip or inline card passes that identifier to the utility and decides how to render the result.

```mermaid
sequenceDiagram
    participant Source as Chat Entity
    participant Utility as External App Urls
    participant Surface as Chat Surface
    participant ClickUp as ClickUp
    Source->>Utility: Provide externalId
    alt identifier is present
        Utility-->>Surface: Return ClickUp task URL
        Surface->>ClickUp: Open task deep link
        ClickUp-->>Surface: Display task detail page
    else identifier is missing
        Utility-->>Surface: Return null
        Surface-->>Source: Omit or disable external link
    end
```

The utility is synchronous. Navigation behavior, target selection, modifier-click handling, and error presentation remain responsibilities of the consuming chat surface and its navigation utilities.

## Component Relationships

The module has one local implementation dependency and several conceptual consumers:

- **`CLICKUP_APP_BASE`:** Private module constant that defines the ClickUp application origin.
- **`clickupTaskUrl`:** Public formatter that combines the origin, task route, and external identifier.
- **Chat chips:** Can use the returned URL for an actionable integration link.
- **Inline-card tracking rows:** Can use the same URL without duplicating ClickUp route knowledge.
- **OpenFrame frontend library:** Packages and exports the utility for applications using the shared chat utilities.

```mermaid
classDiagram
    class ExternalAppUrls {
        -CLICKUP_APP_BASE: string
        +clickupTaskUrl(externalId: string | null | undefined): string | null
    }
    class ChatChip {
        +renderExternalAction()
    }
    class InlineCardRow {
        +renderTrackingLink()
    }
    class ClickUp {
        +displayTask(taskId: string)
    }
    ChatChip ..> ExternalAppUrls : calls
    InlineCardRow ..> ExternalAppUrls : calls
    ExternalAppUrls ..> ClickUp : targets
```

## Process Flow

The implementation follows a short, deterministic process:

1. Receive the external identifier.
2. Test whether the value is present.
3. Return `null` when the value is `null`, `undefined`, or an empty string.
4. Otherwise concatenate the ClickUp application origin, `/t/`, and the identifier.
5. Let the caller decide whether and how to navigate to the returned URL.

```mermaid
flowchart TD
    Start["Receive externalId"] --> Present{{"Identifier present?"}}
    Present -->|"no"| ReturnNull["Return null"]
    Present -->|"yes"| Build["Append identifier to /t/"]
    Build --> ReturnUrl["Return ClickUp task URL"]
    ReturnNull --> Finish["Caller omits external link"]
    ReturnUrl --> Finish2["Caller renders navigation action"]
```

## Validation and Safety Considerations

The helper provides presence checking, not full URL validation or identifier sanitization. Callers should therefore pass the canonical external identifier supplied by the ClickUp integration rather than arbitrary user-entered text.

Important boundaries are:

- The fixed origin prevents callers from selecting a different host through a function option.
- The helper does not make a request to verify the task or authenticate the user.
- The returned URL may still fail to open if the task does not exist or the user lacks ClickUp access.
- Because the identifier is inserted directly into a URL path, callers should avoid passing untrusted free-form values.
- The function does not encode or normalize the identifier. Any encoding requirement belongs at the integration boundary where the identifier is obtained and normalized.

## Error and Empty-State Behavior

There are no thrown errors for the supported missing-value cases. Returning `null` gives the presentation layer an explicit empty state and avoids links such as `/t/undefined`.

A consumer should treat `null` as “no external action available.” It should not attempt to navigate, render an anchor with a null destination, or substitute a fabricated ClickUp URL.

## Testing Guidance

Tests for this module should remain small and behavior-focused. At minimum, cover:

- A representative non-empty identifier returns the expected ClickUp task URL.
- `null` returns `null`.
- `undefined` returns `null`.
- An empty string returns `null`.
- The returned path uses `/t/` and preserves the supplied non-empty identifier.

A representative test shape is:

```typescript
expect(clickupTaskUrl('abc123')).toBe('https://app.clickup.com/t/abc123');
expect(clickupTaskUrl(null)).toBeNull();
expect(clickupTaskUrl(undefined)).toBeNull();
expect(clickupTaskUrl('')).toBeNull();
```

These tests do not need browser automation or network mocks because the helper is a pure formatter.

## Extension Guidance

If another third-party deep-link helper is added, keep the same separation of concerns:

- Store the external application's fixed base URL in a private constant.
- Accept the integration's external identifier as a nullable input when the source data is optional.
- Return `null` for missing identifiers rather than producing malformed links.
- Keep navigation and UI behavior outside the URL formatter.
- Add focused tests for both valid and missing identifiers.
- Document the source integration and route pattern so future consumers do not duplicate it.

The source file notes that HubSpot and administrative routes remain hub-side because they are consumed exclusively by hub-internal mappers. That boundary should be preserved unless those routes become shared frontend-library concerns.

## Runtime and Dependency Context

This module is part of the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. It runs as library code inside the application's chat surfaces; it is not a standalone HTTP endpoint and does not require a ClickUp SDK.

Its runtime dependency chain is therefore minimal:

```mermaid
flowchart LR
    App["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> Utility["External App Urls"]
    Utility --> External["ClickUp Web Application"]
```

The final edge represents a browser navigation target, not a runtime package dependency or an API call made by the helper.

## Operational Notes

- Changes to the ClickUp URL pattern should be made in the shared library source and verified against all chat surfaces that use the helper.
- A change to the ClickUp origin affects every generated ClickUp task link.
- Consumers should continue to handle `null` so missing integration data remains a normal state.
- Link-opening policy, authentication, permissions, and task availability are controlled by ClickUp and by the consuming application's navigation behavior.
