# Chat Message Row

The Chat Message Row module provides the shared, Slack-channel-style presentation for one chat or ticket message. It is implemented in the OpenFrame frontend core library and consumed by application surfaces that need identical avatar, author, timestamp, message-body, loading, and footer behavior.

The component is intentionally the single rendering path for the OpenMSP Slack-community feed and the customer ticket conversation feed. Surface-specific content is supplied through the `footer` slot rather than by duplicating the row layout.

[View the verified source file in OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/chat-message-row.tsx)

## Module Location And Ownership

| Item | Value |
| --- | --- |
| Published artifact | `@flamingo-stack/openframe-frontend-core` |
| Consuming application | OpenFrame OSS Frontend |
| Source file | `openframe-frontend-core/src/components/chat/chat-message-row.tsx` |
| Rendering model | Client-side React component |
| Public symbols | `ChatMessageRow`, `ChatMessageRowProps` |
| Primary responsibility | Render one consistent message row and its loading form |

The repository consumes the frontend-core artifact at the pinned package preview version recorded by the repository ecosystem: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.1124`.

## Responsibilities

The Chat Message Row component:

- Renders a fixed avatar-and-content layout shared by chat surfaces.
- Resolves avatar URLs through proxy and authenticated-image helpers.
- Falls back to display-name initials when an avatar is unavailable or fails to load.
- Displays a caller-formatted relative time without owning time formatting.
- Supports either plain text or pre-rendered React content as the message body.
- Provides a `footer` slot for reply metadata, attachments, or other surface-specific content.
- Preserves the row geometry while loading, including a caller-provided footer skeleton.
- Forwards `data-*` list markers in both loaded and loading states.
- Uses ODS color tokens and shared sizing constants instead of surface-specific color rules.

It does not fetch messages, format timestamps, decide message semantics, or choose the content of a footer. Those concerns remain with the caller and the surrounding chat or ticket system.

## Architecture Overview

The component separates state selection from visual rendering. `ChatMessageRow` determines whether the row is loading, then delegates to either `ChatMessageRowLoading` or `ChatMessageRowLoaded`.

```mermaid
flowchart TD
    Caller["Chat or ticket feed"] --> Row["ChatMessageRow"]
    Row --> Scope["Loading scope and loading prop"]
    Scope -->|"Loading"| Loading["ChatMessageRowLoading"]
    Scope -->|"Loaded"| Loaded["ChatMessageRowLoaded"]
    Loaded --> Avatar["Avatar resolution and fallback"]
    Loaded --> Content["Header, body, and footer"]
    Loading --> Skeleton["Avatar, header, and body skeletons"]
    Loading --> Footer["Caller footer loading form"]
```

The component belongs to the frontend-core components package, while the application repository provides the runtime surfaces that display it. The component therefore acts as a presentation boundary between message data and the visual contract expected by both feeds.

## Public API

### `ChatMessageRow`

`ChatMessageRow` accepts `ChatMessageRowProps`. The component first combines the explicit `loading` prop with the ambient loading state returned by `useLoadingScope`:

```text
loading = ambient loading scope OR props.loading
```

When loading is true, the component renders the loading form and passes only the footer and `data-*` markers needed to preserve list behavior. Otherwise, it passes the full props object to the loaded row.

### `ChatMessageRowProps`

| Prop | Type | Required | Behavior |
| --- | --- | --- | --- |
| `displayName` | `string` | Yes | Bold author label and accessible avatar alternative text. |
| `avatarUrl` | `string \| null` | No | Avatar source. Empty, absent, or failed sources use initials. |
| `timeLabel` | `string \| null` | No | Caller-formatted relative time. Empty values hide the time. |
| `body` | `string \| ReactNode` | Yes | Plain text or pre-rendered message content. |
| `footer` | `ReactNode` | No | Surface-specific content below the body. |
| `loading` | `boolean` | No | Explicitly requests the loading form. |
| `data-*` | `unknown` | No | Arbitrary list markers forwarded to the outer row. |

The documented loading convention is to pass empty data props such as `displayName=""` and `body=""`, then allow the loading scope or `loading` prop to select the skeleton form. The footer may still be supplied so the loading row reserves space for known footer content.

## Rendered Structure

The loaded form uses four layout layers:

1. **Row wrapper** — a full-width flex row with responsive gaps.
2. **Avatar box** — a non-shrinking, rounded box sized at 32 pixels on small screens and 40 pixels from the medium breakpoint.
3. **Content column** — a minimum-width-safe, flexible column that prevents long content from widening the list.
4. **Content sections** — author and time header, optional body, and optional footer.

```mermaid
flowchart LR
    Wrapper["Full-width row"] --> AvatarBox["32px or 40px avatar box"]
    Wrapper --> ContentColumn["Flexible content column"]
    ContentColumn --> Header["Display name and relative time"]
    ContentColumn --> Body["Optional pre-wrapped body"]
    ContentColumn --> Footer["Optional surface footer"]
```

The row class constants establish the visual contract:

| Constant | Purpose |
| --- | --- |
| `ROW_CLASS` | Full-width flex wrapper with responsive horizontal gap. |
| `AVATAR_BOX_CLASS` | Shared dimensions and rounded shape for image, initials, and skeleton. |
| `CONTENT_CLASS` | Flexible content column with overflow-safe width constraints. |
| `HEADER_CLASS` | Header alignment, spacing, and minimum-width behavior. |
| `NAME_TYPE_CLASS` | Bold responsive author typography. |
| `CHAT_MESSAGE_ROW_BODY_LINES` | Two typical skeleton body lines. |

## Avatar Resolution And Failure Handling

Avatar handling is deliberately layered:

1. `useProxiedImageUrl` rewrites HTTP or relative sources when proxying is needed. HTTPS sources pass through.
2. The resolved source is passed to `useAuthedImageSrc`, allowing authenticated image resolution where required.
3. `useImageFallback` supplies an error handler and tracks the fallback state.
4. If no usable image source remains, `personInitials(displayName)` supplies initials, or `?` is shown when no initials can be derived.
5. The image and fallback use the same avatar box classes, preventing layout movement during failure or recovery.

```mermaid
flowchart TD
    Input["avatarUrl"] --> Proxy["useProxiedImageUrl"]
    Proxy --> Resolved["Resolved avatar source"]
    Resolved --> Auth["useAuthedImageSrc"]
    Auth --> Fallback["useImageFallback"]
    Fallback -->|"Usable source"| Image["Authenticated image"]
    Fallback -->|"Missing or failed source"| Initials["Display-name initials"]
    Image --> SameBox["Shared avatar box"]
    Initials --> SameBox
```

The fallback is keyed to the image helper's stored answer rather than only to the URL. This allows a retried authenticated request to replace a temporary failure after the session or bearer state changes.

## Message Content Behavior

### Header

The header renders `displayName` with:

- ODS primary text color.
- Bold body typography.
- A responsive 14-pixel to 15-pixel type size.
- Truncation to keep long names from displacing the message content.

When `timeLabel` is truthy, it appears beside the name with ODS secondary text color and a non-shrinking layout. Time formatting belongs to the caller; the row only displays the supplied label.

### Body

The body is rendered only when it has content:

- A string is considered present when `trim()` has a non-zero length.
- A non-null, non-false React node is considered present.
- Empty strings, `null`, `undefined`, and `false` render no body block.

The body uses `whitespace-pre-wrap` to retain deliberate line breaks and `break-words` to contain long tokens. A string is therefore suitable for plain messages, while a React node allows callers to provide formatted Markdown or richer message content without changing the row layout.

### Footer

`footer` is the only explicit surface variation point. The source component documents two primary uses:

- The Slack feed supplies an `N replies` badge.
- The ticket feed supplies a ticket attachments list.

The footer is rendered after the optional body. It is also rendered in the loading form, which lets the caller provide a footer-specific skeleton and maintain stable row height.

## Loading Behavior

Loading can be activated by either the ambient loading scope or the row's `loading` prop. The loading form preserves the same outer geometry as the loaded form:

- `UnifiedSkeleton` occupies the shared avatar box.
- `TextLineSkeleton` renders the author and time bars at their real line heights.
- A two-line body skeleton represents a typical short chat message.
- The supplied footer is rendered after the body skeleton.
- `loadingItemProps` forwards list markers to the outer loading row.

```mermaid
sequenceDiagram
    participant List as Message list
    participant Row as ChatMessageRow
    participant Scope as Loading scope
    participant View as Row view
    List->>Row: Render props and data markers
    Row->>Scope: Read ambient loading state
    Scope-->>Row: Loading state
    alt Loading state is true
        Row->>View: Render avatar, header, body, and footer skeletons
    else Loading state is false
        Row->>View: Render resolved avatar, header, body, and footer
    end
    View-->>List: Return one stable row
```

This design avoids a separate list-level placeholder layout and reduces visual shift when a message changes from loading to loaded.

## Data And Control Flow

The component receives already-selected message data from its caller. It does not subscribe to NATS, query message history, process stream chunks, or mutate conversation state. Those responsibilities belong to the surrounding chat engine, stream, and message-type layers represented elsewhere in the module tree.

```mermaid
flowchart TD
    MessageState["Conversation or ticket state"] --> Caller["Feed caller"]
    Caller --> Props["ChatMessageRowProps"]
    Props --> Time["Caller-formatted time label"]
    Props --> Body["String or rendered message node"]
    Props --> Footer["Surface-specific footer"]
    Props --> Row["ChatMessageRow"]
    Row --> Presentation["Consistent message presentation"]
```

This boundary is important: the row is reusable across live, historical, Slack-style, and ticket-oriented feeds as long as the caller converts its message model into the public props contract.

## Styling And Accessibility Contract

The component uses shared classes and ODS theme tokens to keep the two message surfaces visually identical:

- Primary text uses `text-ods-text-primary`.
- Secondary time text uses `text-ods-text-secondary`.
- Avatar fallback uses ODS border, background, and primary text tokens.
- Avatar images use `object-cover` within the shared rounded box.
- The image `alt` value is the display name.
- The fallback initials remain in the same visual box as the image.
- Content width constraints and word breaking protect the surrounding message list from overflow.

Typography utilities such as `text-[14px]`, `text-[15px]`, `text-h6`, `font-body`, and explicit line-height values define font and spacing behavior. They are not color choices and should not be replaced with arbitrary theme colors when adjusting the component.

## Integration Guidance

### Supplying A Plain Message

Use a caller-formatted timestamp and pass the message text directly. Preserve newlines in the string when they are meaningful; the row's pre-wrap behavior will display them.

```tsx
<ChatMessageRow
  displayName={message.authorName}
  avatarUrl={message.authorAvatarUrl}
  timeLabel={formatRelativeTime(message.createdAt)}
  body={message.text}
/>
```

### Supplying Rich Message Content

When a caller already renders Markdown or structured message parts, pass the resulting node as `body`. The row remains responsible for placement and typography boundaries, while the caller remains responsible for the content renderer.

```tsx
<ChatMessageRow
  displayName={message.authorName}
  timeLabel={message.displayTime}
  body={renderedMessageBody}
  footer={replyBadge}
/>
```

### Rendering A Loading Row

Pass empty display data and optionally provide the footer's loading form. The component will use the same row geometry as the loaded form.

```tsx
<ChatMessageRow
  displayName=""
  body=""
  loading
  footer={footerSkeleton}
  data-loading-item="true"
/>
```

The examples above describe the public contract; exact message types and formatting helpers are owned by the caller's feature module.

## Extension Boundaries

Use the existing props rather than forking the row when adding surface behavior:

- Add per-surface content below the message through `footer`.
- Pass formatted labels through `timeLabel`.
- Pass rendered content through `body` when plain text is insufficient.
- Add list metadata through `data-*` props.
- Keep avatar authentication and fallback behavior inside the existing image helper pipeline.

A new prop should be considered only when the behavior is shared by both supported surfaces and cannot be expressed through the existing body or footer slots. Surface-only layout changes would undermine the component's purpose as the shared visual source of truth.

## Operational Considerations

- **Avatar caching:** HTTPS avatar URLs can pass through directly, allowing normal browser caching behavior.
- **Temporary image failures:** CDN failures, blockers, dead URLs, and authentication failures degrade to initials rather than a broken image.
- **Session refresh:** Authenticated image resolution can recover when a refreshed session makes the image available again.
- **Long content:** `min-w-0`, `max-w-full`, `whitespace-pre-wrap`, and `break-words` work together to keep the row inside its list column.
- **Loading stability:** Skeletons reuse the loaded row's dimensions, reducing layout shift while data is arriving.
- **Surface consistency:** Both Slack-style and ticket feeds use the same component, so changes to shared classes affect both surfaces.

## Testing And Maintenance Checklist

When changing the Chat Message Row component, verify both loaded and loading forms:

- Avatar image, initials fallback, and failed-image recovery use the same dimensions.
- Display names truncate without widening the content column.
- Relative time disappears when the label is empty.
- Empty strings and empty nodes do not create an unintended body block.
- Newlines and long unbroken tokens remain readable and contained.
- Footers render after the body and remain present in loading mode.
- `data-*` markers are forwarded in both modes.
- ODS primary and secondary color tokens remain intact.
- Responsive avatar and name typography still match the Slack layout contract.
- Changes are checked in both the Slack-community feed and customer ticket conversation feed because the component intentionally serves both.

## Summary

Chat Message Row is a focused presentation primitive for consistent message rows across OpenFrame chat surfaces. Its key design decision is to centralize layout and typography while leaving message data, time formatting, rich content rendering, and footer semantics to callers. The result is a reusable row with resilient avatar handling, stable loading geometry, and a narrow extension surface that prevents visual drift between feeds.
