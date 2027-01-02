# Empty State Config Hooks

The Empty State Config Hooks module provides the client-side contract for configuring a chat surface before the first conversation begins. It retrieves the host platform's assistant identity, greeting, quick actions, and command cards, then adapts those values to the page topic and record currently visible to the user.

The module is implemented by the OpenFrame OSS Library and consumed at runtime by applications in OpenFrame OSS Frontend. The source implementation is [`use-empty-state-config.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/hooks/use-empty-state-config.ts).

## Responsibilities

The Empty State Config Hooks module has five primary responsibilities:

1. Define the wire-level TypeScript contracts for empty-state identity and actions.
2. Build a request URL that includes the current page topic and, when applicable, the current record.
3. Fetch configuration through the shared authenticated embed transport.
4. Normalize playbooks into chat quick-action chips.
5. Cache one settled result per URL for the lifetime of the chat session while degrading gracefully when configuration is unavailable.

It is intentionally non-critical chat chrome. A missing, unauthorized, rate-limited, malformed, or unavailable configuration endpoint must not prevent the chat interface from rendering its built-in defaults.

## Module Position

The module sits in the chat hook layer of the OpenFrame frontend core library. It depends on page context to identify the current location, the shared authenticated fetch utility for transport and authentication, and command-record utilities to personalize record references.

```mermaid
flowchart LR
    Page["Page Context"] -->|"topic and record"| Hook["Empty State Hook"]
    Hook -->|"URL and auth"| Fetch["Authenticated Fetch"]
    Fetch -->|"JSON response"| Normalize["Playbook Normalization"]
    Normalize --> Cache["React Query Cache"]
    Cache --> Chat["Chat Empty State"]
    Record["Record Context"] --> Hook
```

## Public Contracts

### Empty State Quick Action

`EmptyStateQuickAction` extends the shared playbook chip contract and represents an action that can be rendered by the chat empty state.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Stable action identifier. |
| `label` | `string` | Text shown on the chip or card. |
| `prompt` | `string` | Prompt submitted when the action is selected. |
| `playbook` | Optional shared reference | The playbook or command associated with the action. |
| `iconName` | Optional `string` | Name of a library glyph. |
| `iconUrl` | Optional `string` | URL for an uploaded icon. |
| `iconProps` | Optional record | Additional icon properties. |
| `description` | Optional `string` | The playbook subtitle shown as supporting text. |
| `answers` | Optional record | Answer values used when a playbook is rendered against a page record. |

The source accepts the icon in one of three forms: a library glyph name, an uploaded URL, or a set of icon properties. A consumer can therefore render the same action contract with different icon providers without changing the fetch layer.

### Empty State Icon

`EmptyStateIcon` describes the assistant identity icon:

- `name`: a library-glyph name.
- `url`: an uploaded image URL.
- `props`: icon rendering properties.

The value may be `null`, which tells the consumer to use the platform's default assistant mark.

### Empty State Configuration

`EmptyStateConfig` is the normalized result exposed to chat consumers.

| Field | Type | Default | Purpose |
| --- | --- | --- | --- |
| `name` | `string \| null` | `null` | Assistant display name. |
| `icon` | `EmptyStateIcon \| null` | `null` | Assistant identity icon. |
| `greeting` | `string \| null` | `null` | Admin-configured greeting. |
| `quickActions` | `EmptyStateQuickAction[]` | `[]` | Page-aware actions offered to the user. |
| `cards` | `EmptyStateQuickAction[]` | `[]` | Capability cards displayed beneath the greeting. |

A `null` greeting is deliberately preserved. The caller can then apply an explicit prop or an in-code default rather than treating an absent server value as an error.

## URL Construction

`emptyStateUrlForTopic` adds context to the host-provided endpoint without taking ownership of the host's route structure.

- If a topic exists, it is sent as the `topic` query parameter.
- If a record URI exists, it is sent as the `record` query parameter.
- Missing values are omitted.
- An endpoint that already has a query string receives additional parameters with `&`; otherwise it receives `?`.
- If neither value exists, the original URL is returned unchanged.

The topic is the page path, such as `/pricing` or `/`. The record is the URI of the single page record associated with the chat surface. This lets the host prioritize actions written for the current page, then actions written without a topic, while avoiding actions intended for unrelated topics.

```mermaid
flowchart TD
    Start["Host Endpoint"] --> Topic{{"Topic Available?"}}
    Topic -->|"Yes"| AddTopic["Append topic"]
    Topic -->|"No"| Record{{"Record Available?"}}
    AddTopic --> Record
    Record -->|"Yes"| AddRecord["Append record"]
    Record -->|"No"| ReturnUrl["Return URL"]
    AddRecord --> ReturnUrl
```

The library does not add a `source` parameter. The server resolves the current deployment platform, and the caller supplies the endpoint URL exactly as provided by the host. This keeps the library independent of hub-internal route paths and supports both relative proxied URLs and absolute URLs.

## Fetching And Normalization

`fetchEmptyStateConfig` performs a bare authenticated `GET` request:

1. Resolve the supplied URL against `window.location.origin`.
2. Call `embedAuthedFetch` with the caller's abort signal and empty headers.
3. Parse the JSON response when the status is successful.
4. Convert `playbooks` and card playbooks into `EmptyStateQuickAction` values.
5. Preserve already-formed `quickActions` when a host sends chips directly.
6. Return the neutral fallback for all non-success and recoverable errors.

A playbook is normalized by `chipsOf` as follows:

- `id` comes from the playbook identifier.
- `label` comes from the playbook title.
- `prompt` comes from the playbook prompt.
- `playbook` comes from the playbook reference.
- Icon fields are copied unchanged.
- A subtitle becomes `description` when present.
- Non-empty answer maps are retained.

```mermaid
sequenceDiagram
    participant Chat as Chat Surface
    participant Hook as Empty State Hook
    participant Host as Host Endpoint
    participant Auth as Authenticated Fetch
    Chat->>Hook: Request configuration for page
    Hook->>Hook: Add topic and record to URL
    Hook->>Auth: GET resolved URL with abort signal
    Auth->>Host: Authenticated request
    Host-->>Auth: Configuration JSON or HTTP error
    Auth-->>Hook: Response
    Hook->>Hook: Normalize playbooks into chips
    Hook-->>Chat: Config or neutral fallback
```

## React Query Lifecycle

`useEmptyStateConfig` is the shared hook used by chat surfaces. It reads the page topic through `usePageTopic` and the current record through `usePageRecord`.

The query key is `['chat-empty-state', url]`. Because the complete request context is encoded in the URL, consumers for the same topic and record share one request and one cached result. The configuration is treated as session-static:

- `staleTime` is infinite.
- `gcTime` is infinite.
- Automatic retries are disabled.
- Remounting or toggling chat modes reads the cached value instead of refetching.

The hook returns three values:

| Value | Meaning |
| --- | --- |
| `config` | Normalized configuration, or neutral defaults before a successful response. |
| `loading` | `true` only while an enabled request is still loading. |
| `loaded` | `true` when the request is settled or when fetching is disabled. |

The `enabled` option is combined with the presence of `emptyStateUrl`. Passing `enabled: false`, or omitting the URL, skips the network request and immediately reports `loaded: true` with neutral defaults. This supports host-mode chat surfaces that intentionally use in-code configuration.

`forPageRecord` defaults to `true`. When it is `false`, the identity request omits the page record so the assistant name and icon are not tied to one record. Quick actions and cards are otherwise named against the record when one exists.

## Record Personalization

After React Query returns a configuration, the hook uses the page record's name and URI to personalize record references:

- `nameCommandRecord` rewrites playbook command references for the current record.
- `nameAnswerRecords` rewrites answer references for the current record.

If the page record has no name, the response is returned unchanged. This separation keeps transport normalization independent from record presentation and allows the same cached response to be adapted for the active page.

```mermaid
flowchart LR
    Config["Cached Configuration"] --> HasRecord{{"Named Record?"}}
    HasRecord -->|"No"| Unchanged["Use Actions As Received"]
    HasRecord -->|"Yes"| Commands["Name Command Records"]
    HasRecord -->|"Yes"| Answers["Name Answer Records"]
    Commands --> Personalized["Personalized Actions"]
    Answers --> Personalized
```

## Failure And Cancellation Behavior

The module distinguishes cancellation from ordinary failure.

| Condition | Behavior |
| --- | --- |
| `401`, `403`, `404`, or `429` | Return neutral defaults silently. These can represent authentication, authorization, rate limiting, or disabled chat. |
| `5xx` response | Log the endpoint path and status, then return neutral defaults. |
| Network failure, proxy rejection, or invalid JSON | Warn and return neutral defaults. |
| `AbortError` | Re-throw so React Query can treat the request as cancelled. |
| Disabled query or missing URL | Do not fetch and return neutral defaults immediately. |

The fallback is `{ name: null, icon: null, greeting: null, quickActions: [], cards: [] }`. Consequently, a backend outage affects only server-configured empty-state content; it does not create a chat error toast or leave the welcome surface indefinitely spinning.

## Endpoint Compatibility

The hook accepts two response shapes:

1. A host response with `playbooks` and `cards`, which are converted to chips.
2. A response from a host without playbooks that supplies `quickActions` directly.

The implementation documents compatibility with the chat empty-state endpoint, such as `GET /api/chat/empty-state`, and with a flat agent configuration endpoint, such as `GET /api/ai-agents/[slug]`. The hook does not construct either route itself. The host supplies `emptyStateUrl`, so route ownership remains outside the library.

## Integration Guidance

A chat surface integrating this module should:

1. Obtain the host's empty-state endpoint from the chat runtime or agent configuration.
2. Pass that URL to `useEmptyStateConfig`.
3. Render the configured identity when `name` or `icon` is non-null, otherwise use the platform defaults.
4. Use `greeting` when present and apply the consumer's explicit fallback when it is null.
5. Render `quickActions` as page-aware actions and `cards` as capability cards.
6. Respect `loading` and `loaded` without turning a configuration failure into a blocking error state.
7. Treat action prompts and record references as data supplied by the host rather than reconstructing them in the UI.

The hook is a data and lifecycle boundary, not a visual component. Icon resolution, chip layout, greeting presentation, and action execution belong to the consuming chat components.

## Security And Transport Considerations

- Authentication is delegated to `embedAuthedFetch`, which supplies the shared bearer-act-as behavior and its 401 recovery path.
- The request contains no body and opts out of the default JSON content type.
- The client does not select a platform with a `source` parameter; platform resolution remains server-side.
- Relative URLs are resolved against the current origin, allowing an authenticated proxy to remain same-origin.
- Absolute URLs are supported for hosts that expose the endpoint directly.
- The module logs only the failing path and status for server errors, while ordinary expected authorization failures remain silent.

## Operational Invariants

Maintainers should preserve these invariants when changing the module:

- Empty-state configuration remains optional and non-blocking.
- Abort signals must continue to propagate as cancellation.
- The URL must fully describe the query context used in the React Query key.
- Topic and record parameters must remain optional and must not be fabricated.
- Playbook conversion must preserve identifiers, prompts, references, icons, subtitles, and answer maps.
- Cache settings must not cause repeated requests for static configuration during a chat session.
- Record personalization must happen after retrieval so the shared response remains reusable.

## Summary

The Empty State Config Hooks module provides a resilient bridge between host-managed chat configuration and OpenFrame's chat empty state. It combines page-aware URL construction, authenticated retrieval, playbook normalization, session-level deduplication, and record-aware personalization. Its fallback-first behavior ensures that configuration services can fail independently while the chat remains usable with built-in defaults.
