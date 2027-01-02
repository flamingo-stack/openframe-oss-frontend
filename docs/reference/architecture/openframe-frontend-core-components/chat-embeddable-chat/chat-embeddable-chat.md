# Chat Embeddable Chat

The Chat Embeddable Chat module is the deferred-loading boundary for the OpenFrame chat experience. It exposes an `EmbeddableChat` React component that remains absent from the rendered tree until the visitor or host application indicates that chat may be needed. Once loading is requested, it loads the full chat implementation asynchronously and forwards the host's props and ref to that implementation.

The module is implemented in the OpenFrame OSS Library and consumed by this repository's web application. Its source is [`embeddable-chat-loader.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/embeddable-chat-loader.ts).

## Purpose and Scope

The module solves three related problems:

- **Initial-load performance:** a closed chat does not download or render the main chat implementation.
- **Reliable intent delivery:** an open request that occurs before the lazy module is ready is held and delivered after loading begins.
- **Style deferral:** the host-provided `loadStyles` callback is invoked when chat loading is requested, allowing chat-specific styles to load with the implementation instead of blocking the page.

This module is the loader boundary, not the complete chat surface. The full `EmbeddableChat` implementation is dynamically imported from the sibling `embeddable-chat` module after the boundary decides that loading is necessary.

## Module Boundary

The public component is defined in the `openframe-oss-lib` artifact `@flamingo-stack/openframe-frontend-core`. The frontend application mounts it after establishing the chat runtime context expected by the full chat implementation.

```mermaid
flowchart LR
    Host["Web application host"] --> Loader["Chat Embeddable Chat loader"]
    Loader -->|"lazy import"| Main["Full EmbeddableChat implementation"]
    Loader -->|"loadStyles callback"| Styles["Chat-specific styles"]
    Main --> Runtime["Chat runtime context"]
    Main --> Protocol["Chat protocol and transport layers"]
```

The module tree identifies the loader as `chat-embeddable-chat`, with the main implementation represented separately as `chat-embeddable-chat-main`. The loader should therefore be documented and changed independently from the full chat UI and transport implementation.

## Exported Component

### `EmbeddableChat`

`EmbeddableChat` is a `forwardRef` component with the following observable behavior:

- It accepts `EmbeddableChatProps`.
- It forwards an `EmbeddableChatHandle` ref to the loaded implementation.
- It returns `null` while loading has not been requested.
- It renders a `Suspense` boundary with a `null` fallback while the dynamic import is pending.
- It sets the display name to `EmbeddableChat` for debugging and component inspection.

The prop and handle type definitions belong to the dynamically imported `embeddable-chat` module. The loader uses them as type-only imports, so importing the loader does not pull the main implementation into the initial bundle.

## Loading Strategy

The main implementation is declared with React `lazy`:

```typescript
const LoadedEmbeddableChat = lazy(() =>
  import('./embeddable-chat').then((module) => ({ default: module.EmbeddableChat })),
);
```

The import is not performed merely because the loader module is imported. It begins only after the component's load decision becomes true. This preserves the intended split between the small entry point and the full chat bundle.

The loader uses three loading conditions:

1. A local `loadRequested` state has been set by an event or intent.
2. `props.open` is truthy.
3. `props.defaultOpen` is truthy.

Conceptually:

```text
load = loadRequested OR props.open OR props.defaultOpen
```

When `load` is false, the component returns `null` and registers listeners for future intent. When `load` becomes true, it starts style loading, removes the deferred listener setup on the next effect pass, and renders the lazy component inside `Suspense`.

```mermaid
flowchart TD
    Mount["Mount loader"] --> Decision{{"Open requested?"}}
    Decision -->|"No"| Closed["Return null"]
    Decision -->|"Yes"| Request["Request chat bundle"]
    Closed --> Intent["Pointer, touch, focus, or open event"]
    Intent --> Request
    Request --> Styles["Invoke loadStyles when provided"]
    Request --> Import["Dynamically import full chat"]
    Import --> Suspense["Render Suspense boundary"]
    Suspense --> Chat["Render full EmbeddableChat"]
```

## Intent Sources

The loader listens to the shared ask-AI event utilities in the frontend core library. These utilities provide the coordination mechanism between code that wants to open chat and the chat component that may not yet be mounted or loaded.

### Direct Open Props

`open` and `defaultOpen` request loading immediately. This path supports hosts that know at render time that the chat should be available or visible.

The distinction between the two props is owned by the full chat implementation. The loader treats both as loading signals and does not reinterpret their values beyond boolean coercion.

### Open Events

The loader subscribes to every event name in `ASK_AI_OPEN_EVENTS`. Any matching event calls the local `start` function, which sets `loadRequested` to `true`.

This supports an open request emitted elsewhere in the application, including requests that happen before the loader has completed mounting.

### Held Open Requests

On mount, the component calls `holdAskAiOpens()`. Before registering listeners, it checks `askAiOpenIsHeld()`.

If an open request is already held, the loader schedules `start` with `queueMicrotask`. This ordering allows the current effect to finish installing the necessary coordination state before the load request is applied. It also prevents an early deep link or click from being lost simply because it happened before the loader was ready.

### User Intent

`onAskAiIntent(start)` observes intent signals that indicate the visitor may open chat. The source component comments identify these as pointer activity, touch, or focus on an element that opens chat, including the ask-AI trigger attribute mechanism.

Intent does not directly render chat. It only requests the lazy bundle. The full implementation remains responsible for its own open state and presentation.

```mermaid
flowchart LR
    Early["Early open request"] --> Hold["ask-AI held state"]
    Pointer["Pointer or touch"] --> Start["start loader"]
    Focus["Focus on chat trigger"] --> Start
    Event["ASK_AI_OPEN_EVENTS"] --> Start
    Held["Held request detected"] --> Queue["queueMicrotask"]
    Queue --> Start
    Props["open or defaultOpen prop"] --> Load["load is true"]
    Start --> Load
    Load --> Import["Lazy import"]
```

## Lifecycle and Effects

The component uses three effects, each with a focused responsibility.

### Hold Open Requests

```typescript
useEffect(() => holdAskAiOpens(), []);
```

This runs once for the mounted loader and enables the shared mechanism that preserves early open requests.

### Load Styles With the Bundle

The loader extracts `loadStyles` from props and runs it when `load` is true:

```typescript
useEffect(() => {
  if (load) loadStyles?.();
}, [load, loadStyles]);
```

The optional callback is not called while the chat is closed. Hosts should make it safe to call when the load decision changes and should ensure it loads only the stylesheet resources required by the chat surface.

### Register and Clean Up Deferred Listeners

While `load` is false, the component:

- defines a `start` callback;
- checks for a previously held open request;
- registers `start` for each event in `ASK_AI_OPEN_EVENTS`;
- subscribes to `onAskAiIntent`;
- returns a cleanup function that cancels the intent subscription and removes every event listener.

When `load` becomes true, the effect returns no listener cleanup because the deferred listeners have already been cleaned up by the previous effect invocation. React effect cleanup also runs when the component unmounts while still closed.

## Rendering States

The loader has three practical rendering states:

| State | Condition | Rendered result | Side effects |
| --- | --- | --- | --- |
| Closed and deferred | `load` is false | `null` | Intent and open-event listeners are active |
| Loading | `load` is true and lazy import is pending | `Suspense` with a `null` fallback | `loadStyles` is invoked if supplied |
| Loaded | Lazy import has resolved | Full `EmbeddableChat` with forwarded props and ref | Full chat implementation owns its runtime behavior |

The `null` fallback is intentional: requesting chat does not introduce a temporary loader or layout element at this boundary. Consumers that need a visible affordance should provide it outside this component or through the full chat implementation.

```mermaid
stateDiagram-v2
    [*] --> Deferred
    Deferred --> Requested: "prop, event, or intent"
    Requested --> Loading: "lazy import starts"
    Loading --> Loaded: "module resolves"
    Loaded --> Loaded: "prop or chat state updates"
    Deferred --> [*]: "unmount"
    Loaded --> [*]: "unmount"
```

## Component Interaction

The loader is intentionally thin. Its dependencies can be grouped by responsibility:

| Dependency | Role in this module |
| --- | --- |
| React `lazy` | Creates the asynchronous boundary for the main implementation |
| React `Suspense` | Keeps the pending-import fallback empty |
| React `forwardRef` | Preserves the imperative handle contract exposed by the full chat component |
| `ASK_AI_OPEN_EVENTS` | Supplies application-wide open event names |
| `askAiOpenIsHeld` | Detects an open request that occurred before loading |
| `holdAskAiOpens` | Enables preservation of early open requests |
| `onAskAiIntent` | Subscribes to visitor intent signals and returns cancellation logic |
| `EmbeddableChatProps` | Type contract for props passed through the boundary |
| `EmbeddableChatHandle` | Type contract for refs passed through the boundary |

The broader module tree shows adjacent capabilities that the loaded chat can use, including chat runtime and engine modules, chat protocol types, NATS-related transport support, attachment handling, message rendering, context selection, and Mingo-specific chat providers. Those capabilities are downstream of the loader and are not initialized by this file itself.

## Data and Control Flow

The loader carries very little application data. Its principal state is the boolean `loadRequested`; the remaining inputs are props and shared event state.

```mermaid
sequenceDiagram
    participant Host as "Host application"
    participant Loader as "Chat loader"
    participant Events as "Ask-AI event utilities"
    participant Browser as "Browser module loader"
    participant Main as "Full chat implementation"
    Host->>Loader: "Mount with props and optional ref"
    Loader->>Events: "Hold early opens"
    alt "open or defaultOpen is true"
        Loader->>Browser: "Import chat module"
    else "Chat starts closed"
        Loader->>Events: "Check held open request"
        Loader->>Events: "Subscribe to open events and intent"
        Events-->>Loader: "Open request or visitor intent"
        Loader->>Browser: "Import chat module"
    end
    Loader->>Host: "Invoke loadStyles when provided"
    Browser-->>Loader: "Resolve EmbeddableChat export"
    Loader->>Main: "Render with props and forwarded ref"
```

## Host Integration Considerations

A host integrating this module should:

1. Mount the loader at a stable application location where it can observe global ask-AI intent and open events.
2. Provide the chat runtime context required by the full chat implementation before the loaded component renders.
3. Pass `loadStyles` when chat styles are not already part of the host stylesheet strategy.
4. Use `open` or `defaultOpen` when chat must be loaded immediately rather than waiting for visitor intent.
5. Emit the established ask-AI open events through the shared event utilities rather than inventing a second event channel.
6. Preserve the forwarded ref type and behavior expected by the full `EmbeddableChat` implementation.

The loader does not expose a separate loading indicator, error boundary, transport adapter, authentication adapter, or chat persistence layer. These concerns belong to the host, the full chat implementation, or the surrounding frontend-core modules.

## Performance Characteristics

The design separates the cost of discovering the chat entry point from the cost of downloading the chat experience:

- Importing the loader does not import the full chat implementation.
- A visitor who never shows chat intent receives no chat render and does not trigger the dynamic import.
- Chat styles are deferred through `loadStyles` until loading is requested.
- The `Suspense` fallback is empty, avoiding a layout-producing placeholder at the loading boundary.
- Open requests are retained rather than requiring the caller to retry after the module loads.

The source comments describe this as a response to a previous behavior in which chat code was loaded for every page after browser idle time. The current boundary is designed to avoid that eager cost.

## Failure and Edge-Case Behavior

### Open Request Before Mount

An early request is preserved by the ask-AI held-open mechanism. On mount, the loader detects the held request and schedules loading in a microtask.

### Multiple Intent Signals

All signals ultimately call `setLoadRequested(true)`. React state updates are idempotent for this boolean, so repeated intent does not create multiple component instances. Listener cleanup prevents the deferred subscriptions from remaining active after loading begins.

### Prop Changes

If `open` or `defaultOpen` changes from false to true, the derived `load` value becomes true and starts the same loading path as an event-driven request. Once `loadRequested` is true, the loader remains eligible to render the lazy component even if those props later become false.

### Unmount Before Loading

The deferred effect removes event listeners and cancels the intent subscription. No chat implementation is rendered after unmount because the loader's React lifecycle has ended.

### Import or Render Errors

This file supplies a `Suspense` boundary but does not supply an error boundary. Hosts should place an appropriate error boundary around the component if failed dynamic imports or rendering failures need application-specific recovery.

## Relationship to the Surrounding Chat Modules

The module tree places this loader beside, rather than inside, the main chat implementation and its supporting layers:

- **Chat Embeddable Chat Main:** contains the full `EmbeddableChat` surface that this loader imports lazily.
- **Chat Engine and Chat Engine Hooks:** provide chat state, dialog management, streaming, and transport orchestration used after the full surface is loaded.
- **Chat Protocol:** defines the protocol-level structures and contracts used by chat operations.
- **Chat Stream:** provides stream reducers, dialog stores, delta batching, and message mutation behavior.
- **Chat Types:** groups API, message, network, component, and unified-chat-state contracts.
- **Chat Hooks:** contains reusable attachment, identity, navigation, subscription, and unified-chat behaviors.
- **Chat Message Parts and Entity Cards:** render the rich response content produced by the chat runtime.
- **Embed Shims and Embed Utilities:** support the broader embedding environment in which the host may mount the loader.

These modules are not imported directly by `embeddable-chat-loader.ts`; they become relevant through the dynamically loaded implementation and the runtime context supplied by the host.

## Maintenance Guidance

When modifying this module:

- Keep the loader free of imports that eagerly reference the full chat implementation.
- Preserve the `lazy` import and its mapping to the named `EmbeddableChat` export.
- Keep the deferred path side-effect-light: no chat UI, transport, or stylesheet work should occur before loading is requested.
- Maintain cleanup for both DOM event listeners and the `onAskAiIntent` cancellation function.
- Treat held open requests as a compatibility requirement for early navigation and deep-link flows.
- Keep prop and ref forwarding intact so the loader remains a transparent boundary around the full component.
- If adding a visible loading state, evaluate its layout and accessibility impact because the current contract deliberately uses a `null` fallback.

## Source Reference

- [OpenFrame OSS Library `embeddable-chat-loader.ts`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/embeddable-chat-loader.ts)
