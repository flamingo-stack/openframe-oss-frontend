# Navigation And Router

## Purpose

The Navigation And Router module provides the small, shared navigation primitives that keep web, mobile, and desktop behavior consistent across the OpenFrame frontend. It covers three concerns:

- Programmatic same-tab and new-tab navigation for interactive controls rendered inside linked table rows.
- Capability declarations for cursor-paginated lists, including whether a list can safely request a previous page from the server.
- Runtime identification of the hosting shell so callers can distinguish browser, mobile, and desktop behavior.

The module is intentionally narrow. It does not own application routes, page layouts, authentication, or the complete pagination implementation. Instead, it supplies policy and adapters consumed by those higher-level features.

## Module Position

The frontend publishes the `openframe_console` application and consumes the `@flamingo-stack/openframe-frontend-core` package at the pinned prerelease version recorded in the repository ecosystem metadata. The Navigation And Router module bridges application-specific behavior to shared core utilities, Next.js navigation, and native-shell detection.

```mermaid
flowchart LR
    UI["Interactive UI and Data Tables"] --> NAV["Navigation And Router"]
    NAV --> ROUTER["Next.js Router"]
    NAV --> CORE["OpenFrame Frontend Core"]
    NAV --> MODE["Application Mode"]
    NAV --> SHELL["Browser, Mobile, or Desktop Globals"]
    NAV --> PAGER["Cursor Pager Capabilities"]
    ROUTER --> DEST["Same-Tab Destination"]
    CORE --> NEWTAB["New-Tab Navigation"]
    PAGER --> LISTS["Paged List Queries"]
    SHELL --> BEHAVIOR["Shell-Specific Behavior"]
```

## Architecture Overview

The module contains three source files:

| Source file | Core component | Responsibility |
| --- | --- | --- |
| [`apps/web/src/lib/open-in-new-tab.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/open-in-new-tab.ts) | `Router` | Defines the minimal router contract and returns a click handler for same-tab navigation. It also re-exports the shared new-tab helper. |
| [`apps/web/src/lib/paged-lists.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/paged-lists.ts) | `PagedListCaps` | Describes pagination capabilities and maps each supported list to its safe server-side previous-page strategy. |
| [`apps/web/src/lib/platform.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/platform.ts) | `ShellGlobals` | Probes injected browser globals and exposes memoized shell predicates for web, mobile, and desktop execution. |

The files are related by policy rather than direct imports. Navigation handlers depend on the router contract, paged-list policy depends on application mode, and shell predicates depend on runtime globals. Consumers use each concern independently.

## Navigation Handlers

### Same-Tab Navigation

`navigateTo(router, href)` is a click-handler factory. It accepts a minimal `Router` object with a `push(href)` method, returns a React mouse-event handler, prevents the browser's default action, and delegates navigation to `router.push(href)`.

This pattern is intended for action buttons inside a row that is already rendered as a link. The button does not need its own `href`, which avoids invalid nested-anchor markup while preserving client-side navigation.

```typescript
const handleNavigate = navigateTo(router, href)
```

The actual handler performs these steps:

1. Receive the mouse event.
2. Prevent the default browser navigation.
3. Push the destination through the supplied router.

The module deliberately accepts a structural router type instead of importing a concrete router implementation. A router returned by Next.js `useRouter()` satisfies that contract while keeping this utility easy to test.

### New-Tab Navigation

`openInNewTab` is re-exported from `@flamingo-stack/openframe-frontend-core/utils`. The shared implementation is the canonical behavior for table actions that must open a destination in another tab. Keeping the export local gives application code one navigation import while centralizing the implementation in the frontend core package.

Use the two handlers according to destination intent:

| Intent | Handler | Result |
| --- | --- | --- |
| Open the row action in the current tab | `navigateTo(router, href)` | Cancels the event and calls the Next.js router. |
| Open the row action in a separate tab | `openInNewTab(...)` | Uses the shared frontend-core implementation. |

## Paged List Capabilities

`PagedListCaps` is the policy contract used by the shared cursor pager. It has two boolean fields:

- `serverPrev`: the API can safely use `last` and `before` to retrieve the page preceding the current cursor.
- `reliableHasPrev`: the API's `hasPreviousPage` value can be trusted to detect whether a forward page has a predecessor, including protection against a server silently falling back to page one when it cannot decode a cursor.

The module exports `PAGED_LISTS`, a typed registry keyed by `PagedListId`. This prevents each table from independently rediscovering backend pagination quirks.

### Capability Strategies

The registry is built from four reusable capability profiles:

| Profile | Server previous page | Reliable previous-page flag | Typical use |
| --- | ---: | ---: | --- |
| `FORWARD_ONLY` | No | No | Schemas that only expose forward pagination. |
| `SERVER_PREV` | Yes | No | Keyset lists where `last` and `before` are valid but the flag needs additional caution. |
| `PAGE_INDEX` | No | Yes | Page-index cursors where the server's previous-page flag is reliable, but backward server paging is unavailable. |
| `PAGE_INDEX_BACK` | Yes | Yes | Page-index lists whose SaaS backend supports both backward requests and reliable previous-page detection. |

The shared pager still uses browser history to move backward everywhere. `serverPrev` only controls whether a shared link can request the previous page from the API. This separation allows a list to offer predictable browser navigation even when its API is forward-only.

### SaaS-Aware Capabilities

Some registry entries are getters rather than static values. They call `saasOnly`, which checks `isSaasTenantMode()` and returns a SaaS capability profile or an OSS fallback. This is required for APIs whose older OSS library implementation handled `before` incorrectly or did not expose the backward-paging fields.

SaaS-aware entries include:

- Page-index inventory lists such as software, vulnerabilities, software actions, and device/software relationships.
- Keyset lists such as devices, assigned devices, logs, users, invitations, time entries, knowledge-base items, archived articles, and assigned items.

The registry also distinguishes SaaS-only lists such as remote sessions and insights from forward-only directory, mailbox, email, and archived-dialog lists. The comments in `paged-lists.ts` document the backend behavior and the associated cursor failure modes; those comments are part of the maintenance contract for changing a capability.

### Registry Flow

```mermaid
flowchart TD
    TABLE["Paged Table Mounts"] --> ID["Select PagedListId"]
    ID --> CAPS["Read PAGED_LISTS Entry"]
    CAPS --> MODECHECK{{"SaaS Tenant?"}}
    MODECHECK -->|"Yes"| SAAS["Use SaaS Capabilities"]
    MODECHECK -->|"No"| OSS["Use OSS-Safe Fallback"]
    SAAS --> PAGER["Configure Shared Cursor Pager"]
    OSS --> PAGER
    PAGER --> PREV["Server Previous Page When Supported"]
    PAGER --> HISTORY["Browser History Backward Paging"]
```

## Shell Detection

`ShellGlobals` describes only the globals that this module probes:

- `__TAURI_INTERNALS__` and `__TAURI__` identify the Tauri desktop shell.
- `Capacitor.isNativePlatform()` identifies the mobile shell.
- `Capacitor.getPlatform()` distinguishes iOS from Android after mobile detection.

The module exposes the `ShellKind` values `web`, `mobile`, and `desktop`, plus predicates for common decisions:

| Function | Returns true when | Intended boundary |
| --- | --- | --- |
| `shellKind()` | Always returns the detected shell kind, or `web` during SSR. | Use when the exact shell is needed. |
| `isAppShell()` | The runtime is mobile or desktop. | Shared native behavior, such as shell-owned credentials. |
| `isMobileShell()` | The runtime is the Capacitor phone shell. | Phone-only behavior such as push, biometrics, and safe-area handling. |
| `isDesktopShell()` | The runtime is the Tauri desktop shell. | Desktop-only behavior such as Tauri event bridges. |
| `mobilePlatform()` | Returns `ios`, `android`, or `null`. | Platform-specific mobile behavior. |
| `isApplePlatform()` | The runtime is iOS or an Apple browser environment. | Apple-specific authentication surfaces. |

### Detection Order And Caching

Desktop detection runs before mobile detection. This ordering is deliberate: a historical desktop bridge could expose a Capacitor-shaped API, so checking Tauri first prevents desktop installations from being classified as mobile.

Detection is memoized after the first browser-side call because a document cannot change its hosting shell during a session. During server-side rendering, `shellKind()` returns `web` without reading `window`; this also avoids sharing a browser-specific answer across server requests.

```mermaid
flowchart TD
    CALL["Shell Predicate Called"] --> SSR{{"window Available?"}}
    SSR -->|"No"| WEBSSR["Return web for SSR"]
    SSR -->|"Yes"| CACHE{{"Cached Kind?"}}
    CACHE -->|"Yes"| RESULT["Return Cached Kind"]
    CACHE -->|"No"| TAURI{{"Tauri Global Present?"}}
    TAURI -->|"Yes"| DESKTOP["Classify as desktop"]
    TAURI -->|"No"| CAP{{"Capacitor Native?"}}
    CAP -->|"Yes"| MOBILE["Classify as mobile"]
    CAP -->|"No"| WEB["Classify as web"]
    DESKTOP --> STORE["Memoize Result"]
    MOBILE --> STORE
    WEB --> STORE
    STORE --> RESULT
```

### Apple Platform Semantics

`isApplePlatform()` intentionally has broader semantics than `mobilePlatform()`. It returns true for iOS mobile and for Apple browser user agents, including macOS and iPadOS Safari behavior. It is intended for Apple-specific authentication presentation, not for choosing mobile-only capabilities. Call `isMobileShell()` or `mobilePlatform()` when the distinction is about phone behavior.

## End-To-End Interaction

The following flow shows how an interactive list action can combine the module's concerns without coupling them together:

```mermaid
sequenceDiagram
    participant User
    participant Row as "Data Table Row"
    participant Handler as "Navigation Handler"
    participant Router as "Next.js Router"
    participant Page as "Destination Page"
    User->>Row: Click action button
    Row->>Handler: Invoke click handler
    Handler->>Handler: Prevent default anchor behavior
    Handler->>Router: push destination href
    Router->>Page: Render destination in same tab
```

A paginated table follows a separate policy path:

1. The table selects its `PagedListId`.
2. The pager reads the corresponding `PagedListCaps` entry.
3. SaaS-aware getters evaluate the current tenant mode when necessary.
4. The pager includes `last` and `before` only when `serverPrev` is true.
5. The pager uses `reliableHasPrev` to decide whether the API's previous-page flag can be trusted.
6. Browser history remains the fallback navigation mechanism for backward movement.

## Design Invariants

- **No nested anchors:** action buttons inside linked rows use click handlers instead of adding a second link.
- **Minimal router dependency:** same-tab navigation requires only a `push` function, not a concrete router class.
- **Centralized pagination policy:** list-specific cursor behavior belongs in `PAGED_LISTS`, not in individual table components.
- **Conservative capability claims:** a list is marked as supporting server-side previous-page requests only when the target backend behavior is known to be safe.
- **Shell distinctions remain explicit:** `isAppShell()` must not replace `isMobileShell()` when behavior is phone-only.
- **SSR remains browser-safe:** shell detection returns `web` without accessing browser globals during server rendering.
- **Desktop wins over mobile during probing:** Tauri globals are checked first to preserve the shell distinction if bridge shims are present.

## Extension And Maintenance Guidance

### Adding A New Paged List

1. Add a stable key to `PAGED_LISTS`.
2. Choose the most conservative capability profile supported by the API schema and runtime behavior.
3. Use a getter with `saasOnly` when backend behavior differs by tenant mode.
4. Confirm the query declares the variables implied by `serverPrev` and spreads the pager variables correctly.
5. Update the explanatory comments with the backend limitation or cursor semantics that justify the choice.

Do not enable `serverPrev` solely because a schema appears to contain `before`. A cursor can be accepted and still return the wrong page or silently reload page one.

### Adding A Shell-Specific Behavior

1. Use `isMobileShell()` for phone-only behavior.
2. Use `isDesktopShell()` for Tauri-only behavior.
3. Use `isAppShell()` only when mobile and desktop should receive the same behavior.
4. Keep browser-global probing inside `platform.ts` rather than duplicating checks in feature modules.
5. Preserve the SSR fallback and desktop-first detection order.

### Testing Considerations

Navigation handlers should be tested for default-event cancellation and the expected `push` call. Pagination consumers should test both capability branches for SaaS-aware getters, especially page-index and keyset lists. Shell tests should cover SSR, ordinary web, mobile, desktop, and the case where desktop exposes a Capacitor-shaped compatibility bridge.

## Source Map

The module's application-owned source is:

- [`open-in-new-tab.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/open-in-new-tab.ts)
- [`paged-lists.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/paged-lists.ts)
- [`platform.ts`](https://github.com/flamingo-stack/openframe-oss-frontend/blob/main/apps/web/src/lib/platform.ts)

The new-tab implementation is supplied by the pinned `@flamingo-stack/openframe-frontend-core` dependency, while the application-specific handler, pagination registry, and shell policy are maintained in this repository.
