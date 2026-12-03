# Vitest Setup

The Vitest Setup module is the shared test bootstrap for the OpenFrame frontend core package. It prepares the jsdom environment, installs safe browser and storage fallbacks, registers the navigation implementation used by embedded Next.js shims, and exposes URL-navigation controls for tests.

The module is defined in the upstream OpenFrame OSS Library and is run by this repository's web applications through the `@flamingo-stack/openframe-frontend-core` artifact. The source file is [vitest.setup.ts](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/vitest.setup.ts).

## Purpose And Scope

Vitest Setup provides one deterministic baseline for tests that use browser APIs, responsive hooks, persistent client state, or navigation-aware query state. Its responsibilities are:

- Load `@testing-library/jest-dom` matchers.
- Provide inert `matchMedia` and `ResizeObserver` implementations when jsdom does not provide them.
- Restore a usable in-memory `localStorage` when Node's global Web Storage support conflicts with jsdom.
- Register a test navigation implementation through the frontend core navigation shim.
- Expose typed `mockReplace` and `mockPush` spies for URL-navigation assertions.
- Expose `mockSearchParams` and `setMockSearchParams` for controlling query parameters between renders.
- Provide deterministic pathname, route parameters, redirect, permanent redirect, and not-found behavior.
- Reset navigation calls and query parameters before every test.

This is test infrastructure rather than application runtime code. It should be imported by the Vitest setup configuration, not by production modules.

## Architecture Overview

The setup is layered: environment compatibility is established first, then navigation state is registered, then location behavior and per-test cleanup are configured.

```mermaid
flowchart TD
    TestRunner["Vitest Test Runner"] --> Bootstrap["Vitest Setup Bootstrap"]
    Bootstrap --> MatchMedia["matchMedia Fallback"]
    Bootstrap --> ResizeObserver["ResizeObserver Fallback"]
    Bootstrap --> Storage["localStorage Compatibility Layer"]
    Bootstrap --> Navigation["Registered Navigation Implementation"]
    Navigation --> RouterHooks["Router And Search Hooks"]
    Navigation --> Redirects["Redirect And Not Found Stubs"]
    Bootstrap --> Location["window.location Test Object"]
    Bootstrap --> Cleanup["beforeEach Cleanup"]
    RouterHooks --> Consumers["Navigation-Aware Hooks And Components"]
    Cleanup --> Consumers
```

## Initialization Sequence

Module evaluation performs setup immediately. This means importing the setup file establishes the shared environment before individual test files mount components.

1. Jest DOM matchers are loaded.
2. `window.matchMedia` is installed if the current environment does not provide it.
3. `globalThis.ResizeObserver` is installed if it is absent.
4. `installLocalStorageIfMissing` checks whether the global storage object is usable and installs `MemoryStorage` only when necessary.
5. Navigation spies and the mutable search-parameter state are created.
6. `registerNavigation` receives the test implementation.
7. `window.location` is replaced with a predictable object containing callable navigation methods.
8. A `beforeEach` hook clears navigation spy history and restores empty query parameters.

```mermaid
sequenceDiagram
    participant Vitest as "Vitest"
    participant Setup as "Vitest Setup"
    participant Browser as "jsdom Browser APIs"
    participant Shim as "Navigation Shim"
    participant Test as "Test Case"
    Vitest->>Setup: Import setup module
    Setup->>Browser: Install missing browser fallbacks
    Setup->>Setup: Check localStorage usability
    Setup->>Shim: registerNavigation(test implementation)
    Setup->>Browser: Replace window.location
    Vitest->>Setup: Run beforeEach
    Setup->>Setup: Clear calls and search parameters
    Vitest->>Test: Execute isolated test
    Test->>Shim: Read or invoke navigation hooks
```

## Environment Compatibility

### `matchMedia` Fallback

jsdom may not implement `window.matchMedia`. In this module, a missing implementation is replaced with a `MediaQueryList`-shaped object whose `matches` value is `false` and whose listener methods are inert.

The default represents the narrow or default responsive branch. This keeps components that only query a breakpoint from throwing during mount. Tests that need a matching media query should override `window.matchMedia` locally for that test rather than changing the shared default.

The fallback does not simulate media-query changes. It is intended to prevent environment errors, not to test browser breakpoint dispatch.

### `ResizeObserver` Fallback

jsdom also lacks `ResizeObserver` in common configurations. The setup installs a class with `observe`, `unobserve`, and `disconnect` methods when the global is absent.

The observer is intentionally inert: it never invokes a callback. This allows components that measure collapsible or expandable content to mount without requiring layout measurement. Tests that assert measurement-driven behavior must explicitly drive that behavior with a test-specific observer or another controlled measurement strategy.

### `localStorage` Compatibility Layer

Node versions that expose an experimental global `localStorage` can create a collision with jsdom. The Node-provided object may exist but be unusable unless Node was started with a storage-file flag. In that situation, jsdom does not necessarily replace it, and calls such as `window.localStorage.clear()` can fail.

`installLocalStorageIfMissing` handles this condition without replacing a working implementation:

- It probes `globalThis.localStorage?.getItem` inside a `try` block.
- It treats a missing object, a missing method, or an accessor error as unusable.
- It leaves a usable jsdom storage object untouched.
- Otherwise, it installs a `MemoryStorage` instance on `globalThis.localStorage`.

`MemoryStorage` implements the portion of the Web Storage contract used by the tests:

| Operation | Behavior |
| --- | --- |
| `setItem` | Coerces keys and values to strings and stores them in insertion order. |
| `getItem` | Returns the stored string or `null` for a missing key. |
| `removeItem` | Removes the matching string key. |
| `clear` | Removes all entries. |
| `key` | Returns the key at an insertion-order index or `null`. |
| `length` | Reports the current number of stored keys. |

The fallback is process-global within the test environment. Tests should still clear storage explicitly when storage contents are part of a test's setup or assertion.

## Navigation Mocking Model

The application does not read navigation hooks directly from `next/navigation` in the covered paths. It reads them from the frontend core embed shim at `src/embed-shims/next-navigation`. Consequently, mocking `next/navigation` alone does not affect these consumers.

Vitest Setup uses `registerNavigation` to install a test implementation at the shim boundary. This makes the same mocked router visible to navigation-aware hooks and components, including query-parameter and pagination utilities.

```mermaid
flowchart LR
    Test["Test"] --> MockControls["mockReplace, mockPush, mockSearchParams"]
    MockControls --> Registered["registerNavigation"]
    Registered --> Shim["Frontend Core Navigation Shim"]
    Shim --> ApiParams["useApiParams"]
    Shim --> QueryParams["useQueryParams"]
    Shim --> Pagination["Unified Pagination"]
    Shim --> Components["Other Navigation Consumers"]
```

### Registered Router Surface

The registered `useRouter` implementation returns these controls:

- `replace`: the exported `mockReplace` spy.
- `push`: the exported `mockPush` spy.
- `back`, `forward`, `refresh`, and `prefetch`: fresh inert Vitest functions for each router object creation.

The `MockRouter` type is derived from the navigation shim's real `useRouter` return type. This keeps the spies aligned with the actual router contract, including the `replace` signature used by query-state hooks, and preserves typed URL arguments in assertions.

The registered route readers return deterministic values:

| Reader | Value |
| --- | --- |
| `useSearchParams` | The mutable `currentSearchParams` instance. |
| `usePathname` | `/`. |
| `useParams` | An empty object cast to the requested route-parameter shape. |

### Redirect And Not-Found Behavior

The test implementation does not navigate away from the test process. Instead, it throws descriptive errors:

- `redirect(url)` throws `[test] redirect(url)`.
- `permanentRedirect(url)` throws `[test] permanentRedirect(url)`.
- `notFound()` throws `[test] notFound()`.

This makes accidental control-flow exits visible to the test and allows a test to assert that a redirect or not-found path was requested.

## Core Components

### `setMockSearchParams`

`setMockSearchParams(params: URLSearchParams): void` replaces the mutable search-parameter object returned by the registered `useSearchParams` hook.

Use it when a test needs to render a hook or component against a specific query string. Because consumers read the registered hook during rendering, setting a new object affects subsequent renders or newly mounted render hooks.

```typescript
import { setMockSearchParams } from '@flamingo-stack/openframe-frontend-core/vitest.setup';

const params = new URLSearchParams({ status: 'open', page: '2' });
setMockSearchParams(params);
```

The function replaces the reference; it does not merge with the existing parameters. Provide the complete query state required by the test.

### `mockSearchParams`

`mockSearchParams` is a `Proxy` over `URLSearchParams`. Its property reads are forwarded to the current search-parameter object, and function-valued properties are bound to that current object.

This design keeps direct assertions current after `setMockSearchParams` replaces the underlying object. For example, `mockSearchParams.get('status')` continues to read from the latest state rather than from the object that existed when the proxy was created.

The proxy is useful for assertions and shared test helpers. Components should generally consume the registered `useSearchParams` hook rather than importing this test control.

### `mockReplace` And `mockPush`

`mockReplace` and `mockPush` are typed Vitest spies for router navigation. They allow tests to assert both the requested URL and the number or order of navigation calls.

```typescript
import { mockReplace, mockPush } from '@flamingo-stack/openframe-frontend-core/vitest.setup';

expect(mockReplace).toHaveBeenCalledWith('/tickets?page=2', { scroll: false });
expect(mockPush).not.toHaveBeenCalled();
```

The setup clears both spies before every test. A test should make assertions before the next test begins and should not rely on call history crossing test boundaries.

## Per-Test Isolation

The `beforeEach` hook performs three resets:

1. Clears `mockReplace` calls.
2. Clears `mockPush` calls.
3. Replaces `currentSearchParams` with a new empty `URLSearchParams` instance.

The hook deliberately resets the search-parameter reference rather than mutating the previous object. This prevents state retained by a prior render or assertion from leaking into the next test.

```mermaid
stateDiagram-v2
    [*] --> Clean
    Clean --> Configured: "Test sets query parameters"
    Configured --> Exercising: "Component or hook renders"
    Exercising --> Asserted: "Test checks URL behavior"
    Asserted --> Clean: "beforeEach clears state"
```

## Data And Control Flow

The query-parameter flow has two related paths:

1. A test calls `setMockSearchParams` to replace the shared current value.
2. A consumer calls the registered `useSearchParams` hook and receives that value on render.
3. A consumer may call the registered router's `replace` or `push` method.
4. The corresponding spy records the URL and options for assertions.
5. The next `beforeEach` removes the recorded calls and restores an empty query object.

```mermaid
flowchart TD
    Configure["Test Configures URL State"] --> Current["currentSearchParams"]
    Current --> SearchHook["Registered useSearchParams"]
    SearchHook --> Consumer["Query-State Consumer"]
    Consumer --> Replace["mockReplace"]
    Consumer --> Push["mockPush"]
    Replace --> Assertion["URL Assertion"]
    Push --> Assertion
    Assertion --> Reset["beforeEach Reset"]
    Reset --> Current
```

## Usage Guidance

### Recommended Patterns

- Import the setup once through the Vitest configuration used by the application.
- Use `setMockSearchParams` before mounting a component or calling `renderHook` when query state is an input.
- Assert navigation through `mockReplace` and `mockPush` instead of attempting to inspect browser history.
- Override `window.matchMedia` or `ResizeObserver` inside a focused test only when the test needs behavior beyond the inert defaults.
- Clear or seed storage deliberately when testing persistence and rehydration.
- Assert redirect errors when testing code paths that call `redirect`, `permanentRedirect`, or `notFound`.

### Anti-Patterns

- Do not mock `next/navigation` directly for consumers that use the frontend core navigation shim.
- Do not expect the default `matchMedia` fallback to report a matching breakpoint.
- Do not expect the default `ResizeObserver` fallback to invoke callbacks.
- Do not mutate `mockSearchParams` as though it were the authoritative state; use `setMockSearchParams` to replace the current object.
- Do not depend on router call history or query parameters from a previous test.
- Do not assume `localStorage` is always jsdom's native implementation; the setup may intentionally provide `MemoryStorage`.

## Failure Modes And Troubleshooting

| Symptom | Likely cause | Resolution |
| --- | --- | --- |
| A responsive component throws while mounting | `matchMedia` was unavailable and the setup was not loaded | Confirm the Vitest setup file is configured and loaded before the test. |
| A collapsible component throws on `ResizeObserver` | The test bypassed the shared setup or replaced the observer incorrectly | Load the setup or install a test-specific observer with the callbacks the test needs. |
| `window.localStorage.clear()` reads from `undefined` | Node's unusable global storage shadowed jsdom storage | Ensure this setup runs before storage-dependent tests. |
| `mockReplace` has no calls | The consumer uses a different navigation boundary, or the assertion runs before the relevant render/effect | Verify the consumer uses the registered frontend core shim and wait for the effect if necessary. |
| Query state leaks between tests | The test suite is not using the shared `beforeEach`, or it holds an old reference and mutates it directly | Load the setup and call `setMockSearchParams` with a fresh complete `URLSearchParams` value. |
| A redirect unexpectedly fails the test | The registered redirect intentionally throws | Catch or assert the expected `[test] redirect(...)` error. |

## Design Constraints

The setup favors deterministic, low-cost shims over browser simulation:

- Browser APIs are installed only when absent, except `window.location`, which is deliberately replaced to guarantee callable methods.
- Responsive and resize fallbacks are inert to avoid introducing timing or layout behavior into unrelated tests.
- Storage is polyfilled only when unusable, preserving jsdom semantics whenever possible.
- Navigation is registered at the same abstraction boundary used by application consumers.
- Shared state is reset before each test, while test-specific behavior remains opt-in.

These constraints keep component tests focused on application behavior rather than on gaps between jsdom, Node, and browser runtime APIs.

## Component Inventory

| Component | Role | State Or Side Effects |
| --- | --- | --- |
| `mockSearchParams` | Live proxy for the current query parameters | Reads from `currentSearchParams`. |
| `setMockSearchParams` | Replaces the query parameters used by registered navigation hooks | Updates `currentSearchParams`. |
| `mockReplace` | Typed router replacement spy | Records calls until `beforeEach` clears it. |
| `mockPush` | Typed router push spy | Records calls until `beforeEach` clears it. |
| `MemoryStorage` | Conditional Web Storage fallback | Stores values in a private in-memory map. |
| `installLocalStorageIfMissing` | Detects unusable global storage and installs the fallback | Mutates `globalThis.localStorage` only when required. |
| Registered navigation implementation | Supplies router, URL, route, redirect, and not-found behavior | Serves all consumers registered through the navigation shim. |

## Relationship To The Frontend Core Package

Vitest Setup is part of the `openframe-frontend-core` artifact rather than an application feature module. Its primary integration point is the frontend core navigation shim, and its test controls support consumers that derive state from navigation, including query-parameter and pagination hooks.

The module does not publish application routes, network endpoints, or production configuration. It supplies the test-only environment contract that lets those consumers run consistently under Vitest and jsdom.

## Source Reference

- [OpenFrame OSS Library `vitest.setup.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/vitest.setup.ts)
