# Navigation Mingo Ai Button

The Navigation Mingo Ai Button module provides the reusable launcher for opening the Mingo AI assistant from navigation surfaces, page-level prompts, and mobile navigation. It is implemented in the published `@flamingo-stack/openframe-frontend-core` library and consumed by this frontend through the library artifact.

The launcher is intentionally stateless. It resolves the assistant identity from runtime context or explicit props, then opens the assistant through the runtime opener when one is available or through a source-filtered `ask-ai:open` browser event otherwise.

## Module Scope

The module contains one source file and four core exports:

| Export | Role |
| --- | --- |
| `MingoAiButton` | Client-side launcher component rendered as a reusable button. |
| `MingoAiButtonProps` | Props extending native HTML button attributes with assistant identity, source, shortcut, and layout options. |
| `AskAiOpenDetail` | Event detail contract containing a required source and an optional prompt. |
| `openAskAi` | Imperative helper that dispatches the `ask-ai:open` event. |

Source implementation: [`mingo-ai-button.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/navigation/mingo-ai-button.tsx) in the OpenFrame OSS Library.

## Architectural Role

The Navigation Mingo Ai Button is an adapter between navigation UI and the mounted assistant chat surface. It does not own chat state, create conversations, or transport messages. Instead, it selects the configured assistant identity and delegates opening to one of two integration contracts:

1. The assistant runtime's `open` callback, when the host provides one.
2. The shared `ask-ai:open` `CustomEvent`, when no runtime opener is available.

The component also connects the visual launcher to the shared `ASK_AI_TRIGGER_ATTRIBUTE`, allowing the chat surface to recognize launcher elements independently of the visual variant.

```mermaid
flowchart LR
    Host["Navigation or page host"] --> Button["MingoAiButton"]
    Runtime["Assistant runtime context"] --> Button
    Button --> Identity["Resolved assistant name and icon"]
    Button --> Opener{{"Runtime opener available?"}}
    Opener -->|"yes"| RuntimeOpen["assistant.open({})"]
    Opener -->|"no"| Event["openAskAi(source)"]
    Event --> CustomEvent["ask-ai:open CustomEvent"]
    RuntimeOpen --> Chat["Mounted assistant chat panel"]
    CustomEvent --> Chat
```

## Dependencies and Ownership

The implementation is supplied by the OpenFrame OSS Library rather than defined locally in the frontend application. The consuming artifact is pinned by this repository's ecosystem metadata as `@flamingo-stack/openframe-frontend-core` at `0.0.977` from the package preview registry.

The source file imports or uses the following library capabilities:

| Dependency | Purpose in this module |
| --- | --- |
| `useAssistantRuntime` from the assistant runtime context | Reads the server-resolved assistant name, icon, source, and optional opener. |
| `useVisitorOs` | Determines whether the visitor uses an Apple platform and whether the shortcut hint can be shown after hydration. |
| `shortcutLabel` and `usesCommandKey` | Formats the key cap and selects `Meta+K` or `Control+K`. |
| `cn` | Merges conditional layout and caller-provided classes. |
| `AgentMark` | Supplies the packaged Mingo mark when no configured icon is provided. |
| `MingoEdgeLight` | Adds the animated accent edge around the inline and page button variants. |
| `ASK_AI_OPEN_EVENT` and `ASK_AI_TRIGGER_ATTRIBUTE` | Share the event name and launcher marker with the assistant chat integration. |
| Library `Button` | Supplies the base button behavior, styling variants, sizing, and focus treatment. |

The button is distinct from `HeaderMingoButton`. The latter is a dashboard or application-header controlled toggle, while this module is a stateless launcher that communicates with the assistant through runtime or event contracts.

## Component Structure

`MingoAiButton` performs identity resolution, shortcut registration, event selection, and variant-specific rendering. The following diagram shows the main composition boundaries.

```mermaid
flowchart TD
    Props["MingoAiButtonProps"] --> Resolve["Resolve props and runtime values"]
    Resolve --> Name["labelProp or assistant.name"]
    Resolve --> Icon["iconProp or assistant.icon"]
    Resolve --> Source["source or assistant.source"]
    Resolve --> Open["assistant.open or openAskAi"]
    Resolve --> Render["Render library Button"]
    Render --> Edge["MingoEdgeLight for non-field variants"]
    Render --> Glyph["Configured icon or AgentMark"]
    Render --> Text["Assistant label"]
    Render --> Key["Optional shortcut key cap"]
    Render --> Marker["ASK_AI_TRIGGER_ATTRIBUTE"]
```

## Public API

### `MingoAiButtonProps`

`MingoAiButtonProps` extends `React.ButtonHTMLAttributes<HTMLButtonElement>`, so callers can provide normal button attributes in addition to the module-specific options.

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `source` | `string` | Runtime source, if available | Identifies which assistant instance should receive an event-based open request. |
| `icon` | `React.ReactNode` | Runtime icon, then packaged Mingo mark | Server-configured assistant glyph. The same icon should be passed to the chat panel to keep the launcher and panel consistent. |
| `label` | `string` | Runtime assistant name | Assistant wordmark and accessible button text. If neither this prop nor runtime name exists, the component renders nothing. |
| `shortcutHint` | `boolean` | `false` | Registers the platform shortcut and displays a key cap where the selected variant supports it. |
| `variant` | `'inline' \| 'button' \| 'field'` | `'inline'` | Selects the navigation, page, or mobile-menu presentation. |
| `className` | `string` | — | Additional classes merged with the module's layout classes. |
| Native button props | React button attributes | — | Passed to the underlying library `Button`, with `type` forced to `button`. |

### `AskAiOpenDetail`

The event detail has this shape:

```typescript
interface AskAiOpenDetail {
  source: string;
  prompt?: string;
}
```

`source` is always normalized to a string. This is important because the assistant panel compares the event source with its own `runtime.source ?? ''`; emitting an empty string for a missing source prevents an `undefined` versus empty-string mismatch.

### `openAskAi`

`openAskAi(source?, options?)` trims the optional prompt and dispatches a `CustomEvent<AskAiOpenDetail>` using the shared `ASK_AI_OPEN_EVENT` name.

Behavior is intentionally small and predictable:

- A non-empty trimmed prompt is included in the event detail.
- A missing or whitespace-only prompt is omitted.
- A missing source becomes `''`.
- The helper does not open a panel directly and does not send a chat message itself.

## Interaction Flow

A click and the keyboard shortcut use the same latest opener. This avoids a stale callback when a host changes its runtime opener without forcing a new event listener registration.

```mermaid
sequenceDiagram
    participant User as "User"
    participant Button as "MingoAiButton"
    participant Runtime as "Assistant runtime"
    participant Event as "ask-ai:open event"
    participant Panel as "Assistant chat panel"
    User->>Button: "Click or press Meta+K or Control+K"
    Button->>Button: "Check current opener"
    alt "Runtime opener exists"
        Button->>Runtime: "open({})"
        Runtime->>Panel: "Open configured assistant"
    else "No runtime opener"
        Button->>Event: "Dispatch source-filtered event"
        Event->>Panel: "Open matching assistant"
    end
    Button-->>User: "Keep native button interaction and focus behavior"
```

## Identity Resolution

The launcher does not hardcode the visible assistant name when the host has configured a different identity. Resolution follows this precedence:

1. `label` prop, if supplied.
2. `assistant.name` from `useAssistantRuntime()`.
3. No render if neither value exists.

The same pattern is used for the icon and source:

- Explicit `icon` overrides `assistant.icon`.
- If neither icon exists, `AgentMark` renders the packaged Mingo glyph.
- Explicit `source` overrides `assistant.source`.

This contract allows an administrator-renamed assistant or server-selected glyph to remain consistent across the launcher and chat panel.

## Variants

### Inline

The default `inline` variant is intended for a header launcher alongside navigation menus.

- Uses the transparent library button variant.
- Renders at the wrapped control size with a compact gap.
- Shows the assistant label only at `lg` and wider; the label remains in the accessibility tree below that breakpoint.
- Shows the shortcut key cap only at `lg` and wider.
- Renders the edge light and hover shimmer.

### Button

The `button` variant is intended for a page surface, such as an ask card or a row of suggested questions.

- Keeps the assistant name visible at all widths.
- Keeps the shortcut key cap visible when `shortcutHint` is enabled.
- Uses the same transparent surface, identity, event contract, and edge treatment as the inline launcher.
- Does not collapse its label to make room for neighboring navigation controls.

### Field

The `field` variant is intended for the full-width launcher row in the mobile menu.

- Uses the library `glyph` button variant.
- Fills the available width.
- Uses a menu-row height, bottom divider, left-aligned text, and a larger identity glyph.
- Truncates the assistant name within the available space.
- Omits the edge light, shimmer, and shortcut key cap.

```mermaid
flowchart TD
    Variant["variant"] --> Inline["inline: header launcher"]
    Variant --> Page["button: page launcher"]
    Variant --> Field["field: mobile menu row"]
    Inline --> Collapse["Label and key cap collapse below lg"]
    Page --> Stable["Label and key cap remain visible"]
    Field --> FullWidth["Full-width menu row without edge light"]
```

## Shortcut Behavior

The shortcut is opt-in through `shortcutHint`. When enabled, the component registers one `window` `keydown` listener and removes it during cleanup.

The handler accepts only the platform-appropriate modifier combination:

| Visitor platform | Accepted shortcut | Rejected counterpart |
| --- | --- | --- |
| Apple platform | `Meta+K` | `Control+K` |
| Other platforms | `Control+K` | `Meta+K` |

The handler ignores events when:

- Another handler has already called `preventDefault()`.
- `Alt` or `Shift` is held.
- The key is not `K`.
- The key event has no usable string key value.
- The wrong modifier or both modifiers are held.

When accepted, it prevents the browser's default action and invokes the current opener. The `aria-keyshortcuts` attribute is emitted only after the visitor operating system is known, preventing an incorrect platform hint during hydration. The visible key cap similarly reserves its space before hydration but remains empty until the platform is known.

## Rendering and Accessibility

The component uses the assistant label as actual button text rather than relying solely on an external ARIA label. This keeps the accessible name synchronized with the visible identity and avoids a hidden label that could disagree with a renamed assistant.

Important accessibility behavior includes:

- `type="button"` prevents accidental form submission.
- `ASK_AI_TRIGGER_ATTRIBUTE` marks the element as an assistant launcher.
- The collapsed inline label uses screen-reader-only styling rather than `display: none`.
- The shortcut key cap is marked `aria-hidden` because it is a visual hint, while `aria-keyshortcuts` exposes the semantic shortcut.
- Focus-visible styling uses the shared accent ring.
- The configured icon is wrapped in a non-interactive presentation span; the fallback mark uses the shared `AgentMark` component.
- If no assistant label is available, returning `null` avoids exposing an unlabeled or nonfunctional control.

## Visual Treatment and Motion

Non-field variants compose `MingoEdgeLight` and a shimmer overlay. The edge light creates an accent arc around the button outline, while the shimmer is a one-shot hover streak clipped to the rounded outline. The button remains transparent at rest so the navigation bar's background shows through.

The edge treatment is decorative and does not change the interaction contract. Reduced-motion behavior is provided by the shared edge-light implementation and its associated chat animation styles; the launcher remains usable without animation.

## State and Lifecycle

The module has no business state or persisted state. Its limited lifecycle work is:

1. Read the current visitor operating system.
2. Keep a ref to the latest runtime or event-based opener.
3. Register the shortcut listener only when requested.
4. Remove the listener when the component unmounts or shortcut dependencies change.
5. Render only when an assistant label is available.

The `openRef` pattern is important: the keyboard listener can remain stable while the callback it invokes tracks the latest `assistant.open`, `source`, and runtime values.

## Data and Event Flow

The module does not perform network requests. The only data it emits is the assistant source and, when supplied by a caller of `openAskAi`, one trimmed prompt.

```mermaid
flowchart LR
    Config["Server-resolved assistant identity"] --> Context["Assistant runtime context"]
    Context --> Resolve["Identity and opener resolution"]
    Props["Caller props"] --> Resolve
    Resolve --> Label["Accessible assistant label"]
    Resolve --> Glyph["Configured or fallback glyph"]
    Resolve --> Action["Runtime open or event open"]
    Action --> Detail["source and optional prompt"]
    Detail --> Chat["Matching assistant chat panel"]
```

## Integration Guidance

Use this module when a surface should launch the Mingo assistant without owning the assistant panel.

Recommended integration practices:

- Pass the same server-configured `assistantName` as `label` and the same `assistantIcon` as `icon` when the host already resolves them.
- Pass a stable `source` when multiple assistant surfaces or runtimes coexist.
- Use `variant="inline"` for the global header, `variant="button"` for page content, and `variant="field"` for the mobile navigation row.
- Enable `shortcutHint` only on surfaces where the shortcut is discoverable and appropriate.
- Use `openAskAi` for an event-based launch, especially when a page needs to open the assistant with a one-time prompt.
- Do not merge this component with `HeaderMingoButton`; their surfaces and control contracts are different.

## Failure and Edge Cases

| Condition | Result |
| --- | --- |
| No explicit label and no runtime assistant name | No launcher is rendered. |
| No explicit icon and no runtime icon | The packaged Mingo `AgentMark` is used. |
| No runtime opener | A source-filtered `ask-ai:open` event is dispatched. |
| No source from props or runtime | The event source is normalized to `''`. |
| Whitespace-only prompt | The prompt is omitted from event detail. |
| Visitor OS unknown during hydration | The key cap reserves space but is empty, and `aria-keyshortcuts` is omitted. |
| Shortcut already handled elsewhere | The event is ignored without preventing default behavior. |
| Field variant with shortcut enabled | The shortcut listener is still registered, but the key cap is not rendered for the field presentation. |

## Testing Considerations

Tests for this module should focus on observable contracts rather than implementation details:

- The component returns no output without a resolved label.
- Explicit label, icon, and source values override runtime values.
- Runtime identity values are used when corresponding props are absent.
- The fallback Mingo mark appears when no icon is configured.
- Clicks call the runtime opener when present and dispatch the shared event otherwise.
- Event details normalize a missing source and trim prompts.
- `Meta+K` is accepted on Apple platforms and `Control+K` elsewhere.
- Prevented, modified, or wrong-key events do not open the assistant.
- Shortcut listeners are removed when the component unmounts or the shortcut is disabled.
- Each variant applies its intended label, key-cap, width, edge-light, and typography behavior.
- The button preserves native caller attributes while forcing `type="button"`.

## Summary

Navigation Mingo Ai Button is a small integration boundary with a deliberately narrow responsibility: present the configured Mingo identity and request that the matching assistant chat open. Its runtime-first, event-based fallback makes it usable in both fully integrated application shells and lighter host surfaces, while its shared trigger marker, identity precedence, keyboard behavior, and three layout variants keep assistant launching consistent across desktop navigation, page content, and mobile menus.
