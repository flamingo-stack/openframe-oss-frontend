# Chat Markdown Link

The Chat Markdown Link module renders hyperlinks that appear in chat answers. It preserves the host application's navigation component for every link, then chooses between two visual treatments: an inline entity-style chip for links that remain inside the current chat runtime, or the host's ordinary anchor presentation for external, new-tab, mail, embedded-hub, and non-chat links.

The component is supplied by the OpenFrame OSS Library and is consumed at runtime by this repository's `apps/web` application. Its source is [`chat-markdown-link.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-markdown-link.tsx).

## Purpose

Chat Markdown Link is the presentation and routing boundary for markdown links inside chat messages. It has three important responsibilities:

1. Obtain the current chat runtime, when one exists.
2. Ask the navigation policy whether the destination should open in a new tab through `navLinkTarget`.
3. Render the destination using the supplied host `NavLinkAnchor` component, with either a normal anchor body or an `InlineChip` body.

The component does not parse markdown, resolve URLs, perform navigation itself, or decide destinations independently. Markdown parsing and link discovery happen upstream. The component receives an already selected `href`, link children, styling, and a host anchor implementation.

## Component Contract

### Component Identity

| Item | Value |
|---|---|
| Component | `ChatMarkdownLink` |
| Source module | `openframe-frontend-core/src/components/chat/chat-markdown-link.tsx` |
| Export | Named function export |
| Execution mode | Client component |
| Runtime owner | OpenFrame OSS Library, rendered by `apps/web` |
| Primary context | `useChatRuntime()` |
| Navigation policy | `navLinkTarget(runtime, href)` |
| Internal visual treatment | `InlineChip` with `INLINE_CHIP_LINKED_CLASS` |

### Input Properties

The function accepts an inline object type rather than a separately exported props interface:

| Property | Type | Required | Description |
|---|---|---:|---|
| `anchor` | `NavLinkAnchorComponent` | Yes | Host-provided anchor component used for both rendering paths. |
| `href` | `string` | Yes | Destination supplied by the markdown rendering pipeline. |
| `className` | `string` | No | Normal anchor class name. It is used only by the plain-link path. |
| `children` | `React.ReactNode` | No | Visible link content. It is passed directly to a plain anchor or used as the chip label. |
| Additional anchor properties | Inferred through rest props | No | Remaining properties are forwarded to the host anchor. |

`NavLinkAnchorComponent` is the host navigation abstraction. Passing the host component through the `anchor` property lets Chat Markdown Link preserve application-specific routing and link behavior without hard-coding a router implementation.

## Architecture Overview

Chat Markdown Link is intentionally small. It coordinates context, navigation classification, and presentation while delegating routing to the host anchor and compact link styling to `InlineChip`.

```mermaid
flowchart LR
    MarkdownRenderer["Chat Markdown Renderer"] -->|"href and children"| ChatMarkdownLink["Chat Markdown Link"]
    HostAnchor["Host NavLinkAnchor"] -->|"anchor property"| ChatMarkdownLink
    ChatRuntime["Chat Runtime Context"] -->|"useChatRuntime"| ChatMarkdownLink
    ChatMarkdownLink -->|"navLinkTarget"| NavigationPolicy["Navigation Decision"]
    ChatMarkdownLink -->|"current-window destination"| InlineChip["Inline Chip"]
    ChatMarkdownLink -->|"new-tab or no runtime"| HostAnchor
    NavigationPolicy -->|"isNewTab"| ChatMarkdownLink
```

### Dependency Responsibilities

- **Chat runtime context**: Supplies the runtime required by the navigation policy. If no runtime is available, the component falls back to a plain link.
- **Navigation target utility**: Classifies the destination for the active runtime. The component currently uses its `isNewTab` result as the rendering decision.
- **Host anchor**: Performs the actual link behavior and receives the destination and remaining anchor properties.
- **Inline Chip**: Provides the compact visual treatment for links that the runtime keeps in the current window.
- **Linked chip class**: Applies the link-specific styling to the inline chip.

## Rendering Decision

The component evaluates the following condition:

```typescript
if (!runtime || navLinkTarget(runtime, href).isNewTab) {
  // Render the host anchor with the supplied children.
}

// Otherwise render the host anchor around a linked InlineChip.
```

The decision is deliberately based on the runtime and the navigation target, not on URL string matching inside the component. This keeps URL policy centralized in `navLinkTarget` and prevents the markdown link renderer from duplicating navigation rules.

### Behavior Matrix

| Chat runtime | Navigation result | Anchor body | Class handling |
|---|---|---|---|
| Absent | Not evaluated | Original `children` | Forwards `className` |
| Present | `isNewTab: true` | Original `children` | Forwards `className` |
| Present | `isNewTab: false` | `InlineChip` labeled with `children` | Sets `className` to `no-underline`; chip receives `INLINE_CHIP_LINKED_CLASS` |

The plain-link branch covers destinations that should not be represented as an in-app entity mention. The source documentation specifically identifies other sites, embedded-chat hub pages, and `mailto:` links as examples of links that remain plain. The same branch also provides the safe presentation fallback when Chat Markdown Link is rendered outside a chat runtime.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive markdown link props"] --> Runtime["Read chat runtime"]
    Runtime --> RuntimePresent{{"Runtime available?"}}
    RuntimePresent -->|"No"| Plain["Render host anchor with original children"]
    RuntimePresent -->|"Yes"| Target["Classify href with navLinkTarget"]
    Target --> NewTab{{"isNewTab?"}}
    NewTab -->|"Yes"| Plain
    NewTab -->|"No"| Chip["Render host anchor with linked InlineChip"]
    Plain --> Done["Return anchor element"]
    Chip --> Done
```

## Component Interaction

The following sequence describes the interaction among the markdown renderer, Chat Markdown Link, the runtime context, and the host anchor. Chat Markdown Link does not invoke navigation directly; the final anchor remains responsible for that behavior.

```mermaid
sequenceDiagram
    participant Renderer as Markdown Renderer
    participant ChatLink as Chat Markdown Link
    participant Context as Chat Runtime Context
    participant Policy as Navigation Policy
    participant Anchor as Host Anchor
    participant Chip as Inline Chip
    Renderer->>ChatLink: Provide anchor, href, children, and props
    ChatLink->>Context: Read current runtime
    alt Runtime is absent
        ChatLink->>Anchor: Render href with original children
    else Runtime is present
        ChatLink->>Policy: Classify runtime and href
        alt Destination opens in a new tab
            ChatLink->>Anchor: Render href with original children
        else Destination stays in the current window
            ChatLink->>Chip: Create linked chip from children
            ChatLink->>Anchor: Render href around the chip
        end
    end
```

## Data And Propagation Flow

Chat Markdown Link preserves the destination and host behavior across both branches:

1. The markdown renderer supplies `href` and visible `children`.
2. The host supplies `anchor`, which is the navigation-capable component used for the final element.
3. Chat Markdown Link reads the runtime and evaluates the destination only when a runtime exists.
4. All remaining anchor properties are spread onto the host anchor in either branch.
5. In the plain branch, `href`, `className`, remaining properties, and `children` are passed through.
6. In the chip branch, `href` and remaining properties are passed through, while the anchor receives `no-underline` and an `InlineChip` body.

This means the visual representation changes without changing the destination or replacing the host navigation abstraction.

## Visual Treatment

### Plain Link

The plain-link path renders the supplied anchor as follows conceptually:

```typescript
<Anchor href={href} className={className} {...anchorProps}>
  {children}
</Anchor>
```

This path retains the caller's `className` and visible content. It is used when the runtime is unavailable or when the navigation policy marks the destination as a new-tab link.

### Inline Chip Link

The current-window path renders the supplied anchor around a linked chip:

```typescript
<Anchor href={href} {...anchorProps} className="no-underline">
  <InlineChip label={children} className={INLINE_CHIP_LINKED_CLASS} />
</Anchor>
```

The chip receives the original link content as its label. The anchor's underline is disabled so that the chip's own linked styling controls the visual treatment.

## Integration In The Chat Stack

Chat Markdown Link belongs to the chat message presentation layer. It is most closely related to the following areas shown in the module tree:

- **Chat Message Parts**: Text message rendering is the likely upstream area where markdown links are encountered and converted into rendered link components.
- **Chat Inline Chip**: Provides the inline visual primitive used for current-window destinations.
- **Chat Navigation Link Anchor Via Runtime**: Represents the broader host navigation pattern that allows chat links to route through runtime-aware application navigation.
- **Chat Runtime Context**: Supplies the runtime value used to classify navigation.
- **Markdown Link Utilities**: Provide general markdown link support elsewhere in the library, while Chat Markdown Link adds chat-runtime-aware presentation.

These relationships describe architectural neighbors, not additional APIs required by the component. The supplied source identifies the direct implementation dependencies as the chat runtime context, inline chip, component navigation types, and navigation-anchor utility.

## Lifecycle And State

Chat Markdown Link is a stateless function component:

- It does not maintain local state.
- It does not subscribe to a stream or issue network requests.
- It does not mutate the chat message or destination.
- Its output can change when the surrounding chat runtime changes or when its input properties change.
- It requires client-side execution because it reads a React context through `useChatRuntime`.

The component's only runtime-sensitive value is the current chat runtime. Navigation classification is recalculated during rendering when that runtime is present.

## Accessibility And Interaction Considerations

The component delegates interactive behavior to the supplied host anchor. This preserves the host application's established handling for keyboard interaction, focus, routing, and link semantics. The inline chip changes presentation only; it remains nested inside the anchor returned by the host.

Consumers should provide:

- A host anchor implementation with the expected link semantics.
- Meaningful markdown link content for the `children` value.
- A valid destination string in `href`.
- Any required accessibility or data attributes through the forwarded anchor properties.

The component itself does not add an accessible name, title, target, or security policy. Those concerns remain with the markdown renderer, host anchor, and navigation policy.

## Operational And Maintenance Guidance

### Changing Navigation Rules

Update the centralized navigation policy used by `navLinkTarget` rather than adding URL-specific branching to Chat Markdown Link. The component should continue to consume the policy result and choose a presentation.

### Changing Link Appearance

Use the `InlineChip` implementation or `INLINE_CHIP_LINKED_CLASS` for chip presentation changes. Avoid changing the host anchor contract merely to adjust chip styling.

### Supporting Non-Chat Rendering

Keep the no-runtime fallback intact. It allows the same component to render a normal link when a chat runtime is not mounted and avoids calling the navigation policy without its required runtime.

### Preserving Anchor Properties

When extending the component, maintain forwarding of remaining anchor properties in both branches. A change that forwards attributes in only one branch can produce inconsistent behavior between plain links and inline chip links.

## Testing Considerations

Tests for Chat Markdown Link should cover the observable rendering contract:

1. No runtime renders the host anchor with the original children and caller-supplied `className`.
2. A runtime with `isNewTab: true` renders the plain-link branch.
3. A runtime with `isNewTab: false` renders the host anchor with an `InlineChip`.
4. The chip receives the original `children` as its label.
5. Remaining anchor properties are forwarded in both branches.
6. The chip branch applies `no-underline` to the anchor and `INLINE_CHIP_LINKED_CLASS` to the chip.
7. The same `href` is passed to the host anchor for both visual treatments.

These tests should verify rendered behavior rather than the internal implementation order. In particular, the contract is that the host anchor remains the outer navigation element regardless of whether the visible content is plain text or an inline chip.

## Summary

Chat Markdown Link is a focused adapter between chat markdown rendering and runtime-aware application navigation. It keeps routing in the host `NavLinkAnchor`, centralizes destination classification in `navLinkTarget`, and uses `InlineChip` only for links that remain in the current chat application context. When no runtime exists or a destination opens elsewhere, it falls back to a conventional link without changing the destination or discarding forwarded anchor properties.
