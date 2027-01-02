# Openframe App Link

The Openframe App Link module provides the canonical URL builders used to hand work from the web experience to the OpenFrame desktop application. It creates links using the registered `openframe-console` scheme, normalizes application route paths, serializes optional query parameters, and exposes a specialized link for opening an AI playbook in Mingo.

The module is supplied by the `@flamingo-stack/openframe-frontend-core` artifact consumed by OpenFrame OSS Frontend. Its implementation is maintained in the OpenFrame OSS Library:

[View the Openframe App Link source](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/utils/openframe-app-link.ts)

## Purpose And Scope

Openframe App Link is a small integration boundary between browser-based OpenFrame surfaces and the installed desktop console. It does not launch the desktop application itself, execute an AI action, or make a network request. Instead, it produces a deep-link string that the operating system and the desktop application can interpret.

The module has two public link builders:

- `openFrameAppLink` builds a link for any desktop-app route and optional string parameters.
- `aiPlaybookLink` builds the `ai/playbook` link used to place a playbook command in Mingo's message box.

The module also defines the route and scheme constants that form the deep-link contract.

## Module Architecture

The implementation is deliberately thin. The public builders compose three concerns:

1. **Scheme selection** — `OPENFRAME_APP_SCHEME` identifies the desktop application protocol.
2. **Route normalization** — `openFrameAppLink` removes leading slashes so callers can pass either `settings` or `/settings` without changing the generated authority and path structure.
3. **Query serialization** — `queryString` converts parameter values into a query string, while `withQuery` appends that query string to the route only when there is query content.

```mermaid
flowchart LR
    Caller["Web Surface"] --> Builder["openFrameAppLink"]
    Builder --> Normalize["Normalize Route"]
    Builder --> Query["Serialize Optional Parameters"]
    Normalize --> Link["openframe-console://route"]
    Query --> Link
    Link --> Desktop["OpenFrame Desktop App"]
    Playbook["aiPlaybookLink"] --> Builder
    Playbook --> Route["ai/playbook Route"]
    Route --> Builder
```

The two imported helpers are implementation dependencies from the same frontend-core utility collection. `queryString` is responsible for converting the parameter record into encoded query text, and `withQuery` is responsible for combining a base URL-like value with that query text. Openframe App Link owns the application scheme, route policy, and public API; it does not duplicate query encoding logic.

## Public API

### `OPENFRAME_APP_SCHEME`

```typescript
const OPENFRAME_APP_SCHEME = 'openframe-console'
```

The scheme registered by the OpenFrame desktop application. A generated link begins with `openframe-console://`.

This value is part of the desktop handoff contract. Changing it would prevent operating systems from dispatching generated links to the installed application unless the desktop registration and all consumers were changed together.

### `openFrameAppLink`

```typescript
function openFrameAppLink(
  route: string,
  params: Record<string, string | undefined> = {},
): string
```

Builds a deep link for an arbitrary desktop-app route.

#### Inputs

- `route` — the route to open in the desktop application. Leading slash characters are removed.
- `params` — optional string parameters. Values that are `undefined` are omitted from the generated query string.

#### Output Shape

```text
openframe-console://<normalized-route>?<encoded-parameters>
```

The query suffix is present only when the serialized parameter set contains values. The function delegates parameter encoding and query joining to the shared frontend-core utilities.

#### Examples

```typescript
openFrameAppLink('downloads')
// openframe-console://downloads

openFrameAppLink('/downloads', { item: 'installer', source: 'web' })
// openframe-console://downloads?item=installer&source=web

openFrameAppLink('settings', { section: 'billing', token: undefined })
// openframe-console://settings?section=billing
```

The exact encoding of reserved characters follows the behavior of the shared `queryString` utility. Callers should provide semantic values rather than pre-encoding them.

### `AI_PLAYBOOK_ROUTE`

```typescript
const AI_PLAYBOOK_ROUTE = 'ai/playbook'
```

The desktop-app route that opens Mingo with a playbook command prepared in the message box.

This route identifies preparation only. Navigating through an AI playbook link does not start a run.

### `aiPlaybookLink`

```typescript
function aiPlaybookLink(command: string, source?: string): string
```

Builds an OpenFrame desktop link for the AI playbook route.

- `command` becomes the `name` query parameter.
- `source`, when provided, becomes the `source` query parameter.
- The generated link opens Mingo with the command written in the message box.
- The user must send the message to start the playbook; link creation and link activation do not execute it.

#### Example

```typescript
aiPlaybookLink('/disk-cleanup', 'security-story')
// openframe-console://ai/playbook?name=%2Fdisk-cleanup&source=security-story
```

The command is passed as data through the query-string utility, so characters such as `/`, spaces, and `&` are encoded according to the shared serializer.

## Link Construction Flow

The generic builder is the foundation for the specialized AI builder. `aiPlaybookLink` supplies a fixed route and maps its arguments to the query parameter names expected by the desktop app.

```mermaid
sequenceDiagram
    participant Surface as Web Surface
    participant Playbook as aiPlaybookLink
    participant Generic as openFrameAppLink
    participant Query as Query Utilities
    participant Console as OpenFrame Desktop App
    Surface->>Playbook: command and optional source
    Playbook->>Generic: ai/playbook and name/source parameters
    Generic->>Generic: remove leading route slashes
    Generic->>Query: serialize defined parameters
    Query-->>Generic: encoded query string
    Generic-->>Playbook: openframe-console deep link
    Playbook-->>Surface: link string
    Surface->>Console: user activates link
    Console->>Console: open Mingo with prepared command
    Note over Console: The user sends the command to start a run
```

## Route Normalization And Query Behavior

### Route Normalization

The generic builder applies `route.replace(/^\\/+/, '')`. This means all leading slash characters are removed before the scheme separator is assembled:

```typescript
openFrameAppLink('chat')
openFrameAppLink('/chat')
openFrameAppLink('///chat')
```

All three calls target the normalized `chat` route. The function does not otherwise validate or transform the route. Route ownership therefore remains with the caller and the desktop application.

### Optional Parameters

The parameter record accepts `string | undefined` values. `undefined` is intentionally used to represent an absent optional parameter. This allows callers to construct a record without conditionally spreading every optional field.

```typescript
openFrameAppLink('reports', {
  organization: 'acme',
  view: undefined,
})
// The organization parameter is serialized; view is omitted.
```

The module does not define a numeric, boolean, array, or nested-object parameter contract. Callers should convert such values to the expected string representation before calling the builder.

### Encoding Responsibility

Query encoding is delegated to `queryString`. This keeps URL escaping consistent with other frontend-core links and avoids treating command text or external identifiers as raw URL syntax. Do not concatenate query parameters manually around a generated link, because doing so can produce malformed separators or double-encoded values.

## Integration Boundaries

Openframe App Link sits between browser UI code and the desktop application's protocol handler.

```mermaid
flowchart TD
    UI["Browser UI Action"] --> Api["Openframe App Link API"]
    Api --> Scheme["openframe-console Scheme"]
    Scheme --> OS["Operating System Protocol Dispatch"]
    OS --> App["OpenFrame Desktop Application"]
    App --> RouteHandler["Desktop Route Handler"]
    RouteHandler --> Mingo["Mingo Message Box"]
```

### Upstream Consumers

The module is consumed at runtime through the `@flamingo-stack/openframe-frontend-core` frontend library. The OpenFrame OSS Frontend application pins that package to the package preview version recorded for the repository. The module tree identifies the utility as part of the shared `openframe-frontend-core` utilities rather than as application-local routing code.

The public API is suitable for actions such as:

- Download or installer handoffs into the desktop application.
- “Open the app” actions from web pages.
- “Fix with OpenFrame Mingo” actions.
- Playbook links that prepare a command for user approval and submission.

These use cases describe the intended handoff boundary; the module itself only returns strings.

### Downstream Runtime

The downstream runtime is the OpenFrame desktop application's registered protocol handler. The browser does not need to know how the desktop application routes the request after activation. It only needs to preserve the generated deep link as a navigable URL or link target.

## Process Flows

### Generic Desktop Handoff

```mermaid
flowchart TD
    Start["User Activates Desktop Action"] --> Build["Build Route And Parameters"]
    Build --> Normalize["Remove Leading Route Slashes"]
    Normalize --> Serialize["Serialize Defined Parameters"]
    Serialize --> Handoff["Return openframe-console Link"]
    Handoff --> Registered["Protocol Handler Receives Link"]
    Registered --> Route["Desktop App Opens Requested Route"]
```

### AI Playbook Handoff

```mermaid
flowchart TD
    Trigger["User Chooses AI Playbook Action"] --> Command["Receive Playbook Command"]
    Command --> OptionalSource["Attach Optional Source"]
    OptionalSource --> BuildPlaybook["Build ai/playbook Link"]
    BuildPlaybook --> OpenMingo["Open Mingo"]
    OpenMingo --> Prefill["Place Command In Message Box"]
    Prefill --> UserReview["User Reviews And Sends"]
    UserReview --> Run["Playbook Run Begins"]
```

The final transition is outside this module. Openframe App Link guarantees only the prepared deep link and explicitly does not trigger execution.

## Usage Guidance

### Prefer The Specialized Builder For Playbooks

Use `aiPlaybookLink` when the destination is Mingo's playbook route. It centralizes the route name and the `name` parameter contract:

```typescript
const href = aiPlaybookLink('/disk-cleanup', 'device-security-story')
```

Use `openFrameAppLink` for other desktop routes:

```typescript
const href = openFrameAppLink('devices', { id: deviceId })
```

### Keep Commands Unencoded At The Call Site

Pass the original command to `aiPlaybookLink`. The shared query serializer should perform URL encoding exactly once:

```typescript
const href = aiPlaybookLink('/patch --device "laptop-01"')
```

Do not call `encodeURIComponent` before passing the command unless the desktop contract explicitly requires a pre-encoded value; pre-encoding can cause double encoding.

### Treat Links As User-Initiated Handoffs

A playbook link should be presented as an action that prepares work for review. UI copy and surrounding behavior should not imply that merely rendering or activating the link has executed the command.

### Preserve The Generated String

The returned value is already a complete custom-scheme link. Pass it directly to the UI link or navigation mechanism responsible for the handoff. Avoid adding an HTTP origin, leading slash, or manually assembled query suffix.

## Error And Edge-Case Considerations

The implementation contains no explicit error handling and does not throw for ordinary string inputs. Important behavior follows from that design:

- An empty route produces a scheme link with an empty normalized route. Route validation is not performed here.
- Leading slashes are removed, but internal slashes remain part of the route.
- `undefined` parameter values are omitted by the shared query-string layer.
- Empty strings are distinct from `undefined`; whether an empty query value is retained follows the shared serializer's contract.
- The module does not check whether the desktop application is installed.
- The module does not verify that a route is supported by the installed desktop version.
- The module does not execute, retry, or report the result of opening a link.

Applications needing installation detection, fallback navigation, analytics, or user-facing failure handling must implement those concerns around the generated link.

## Security And Data Handling

The module has no storage, network, authentication, or code-execution behavior. Its main data-handling responsibility is placing caller-provided strings into a custom-scheme URL.

Callers should still treat route parameters and playbook commands as potentially sensitive URL data:

- Do not include secrets, access tokens, or credentials in `params`.
- Avoid placing unnecessary personal or tenant data in query parameters.
- Remember that activated links may be visible to browser history, logs, analytics tooling, or operating-system handlers depending on the surrounding application.
- Rely on the shared query serializer for encoding rather than constructing raw query syntax.
- Keep execution behind an explicit user action in the desktop application.

## Testing Recommendations

Tests for integrations using this module should verify the contract at the string boundary:

1. A route without a leading slash uses the `openframe-console` scheme.
2. One or more leading slashes are removed from the route.
3. Defined parameters are serialized into the query string.
4. `undefined` parameters are omitted.
5. Reserved characters in commands and parameter values are encoded.
6. `aiPlaybookLink` uses the `ai/playbook` route and maps `command` to `name`.
7. An omitted `source` does not add an unintended source value.
8. Creating or activating a playbook link does not imply that a run has started.

Because query encoding is delegated to shared utilities, low-level encoding behavior should be covered by the tests for those utilities as well as by focused integration tests here.

## Maintenance Considerations

The following values are cross-component contracts and should be changed only with coordinated updates to the desktop application and its consumers:

- `OPENFRAME_APP_SCHEME`
- `AI_PLAYBOOK_ROUTE`
- The `name` query parameter used by `aiPlaybookLink`
- The optional `source` query parameter

The generic builder should remain small and compositional. New desktop destinations should normally be added as route-specific wrappers that call `openFrameAppLink`, rather than by duplicating scheme and query construction logic.

## Summary

Openframe App Link is the shared deep-link boundary for handing browser actions to the OpenFrame desktop application. `openFrameAppLink` creates normalized, query-aware custom-scheme links, while `aiPlaybookLink` specializes that behavior for preparing Mingo playbook commands. The module is intentionally side-effect free: it constructs links, leaves dispatch to the operating system, and leaves execution to an explicit action in the desktop application.
