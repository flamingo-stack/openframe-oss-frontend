# User Summary Stub

The User Summary Stub module provides a reusable React client component for presenting a person's identity, contact information, authentication providers, and optional managed service provider context. It is implemented in the shared `@flamingo-stack/openframe-frontend-core` artifact and consumed by applications built on that library.

The component is intentionally a compatibility stub. Its public prop interface anticipates profile editing and photo-management capabilities, but the current implementation renders a non-interactive `Edit Profile` label and does not use the editing-related props.

## Module Position

The User Summary Stub module belongs to the shared OpenFrame frontend component library. It is adjacent to the User Display module and user-related type definitions in the library, but this component has its own presentation and fallback behavior.

```mermaid
flowchart LR
    App["Host application"] --> Core["OpenFrame Frontend Core"]
    Core --> Summary["User Summary"]
    Summary --> Image["Authenticated image proxy hook"]
    Summary --> Sizes["Avatar size tokens"]
    Summary --> Assets["Provider logo assets"]
```

The source file is maintained in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/user-summary-stub.tsx). The frontend repository consumes the published `@flamingo-stack/openframe-frontend-core` package through the pinned package preview recorded for the application.

## Responsibilities

The User Summary component is responsible for:

- Rendering a full profile summary with a large avatar.
- Rendering a compact identity row for contexts such as comment headers.
- Falling back to initials when no avatar URL is available.
- Resolving avatar and MSP logo URLs through `useProxiedImageUrl`.
- Displaying an optional subtitle in place of the email line.
- Displaying authentication-provider indicators for Google, Microsoft, Azure, Slack, Slack OIDC, and unknown providers.
- Displaying optional MSP name, logo, seat count, technician count, and annual revenue information.
- Providing responsive desktop and mobile arrangements for authorization and edit-profile affordances.

It does not currently perform profile navigation, profile mutation, photo upload, analytics identification, or profile-data interpretation.

## Exported API

### `UserSummary`

`UserSummary` is a client-side React component with the following public props:

| Prop | Type | Default | Behavior |
| --- | --- | --- | --- |
| `name` | `string` | Required | Primary display name and source for avatar fallback initials. |
| `email` | `string` | Required | Secondary identity text when `subtitle` is absent or blank. |
| `avatarUrl` | `string \| null` | Not set | Image source for the avatar. A fallback avatar is rendered when absent. |
| `subtitle` | `string \| null` | `null` | Replaces the email line when it contains non-whitespace text. |
| `authProviders` | `string[]` | Not set | Provider names rendered beside the `Authorized by` label. |
| `showEditButton` | `boolean` | `false` | Shows a plain `Edit Profile` label. Despite its name, the current stub does not render a button. |
| `editHref` | `string` | Not set | Declared for the intended final API, but not implemented or consumed. |
| `userId` | `string` | Not set | Declared for intended edit-profile analytics, but not implemented or consumed. |
| `profileData` | `unknown` | Not set | Declared as a host-defined profile payload, but ignored by the stub. |
| `mspPreview` | `object \| null` | Not set | Adds MSP branding and summary metrics. |
| `compact` | `boolean` | `false` | Selects the compact horizontal presentation. |
| `avatarSize` | `number` | `AVATAR_SIZE_PX.md` | Controls the compact avatar dimensions. |
| `editablePhoto` | `boolean` | Not set | Declared for a future photo-upload widget, but ignored. |
| `onPhotoChange` | `(url: string \| null) => void` | Not set | Declared for a future photo-upload widget, but ignored. |

The `mspPreview` object may contain the following fields:

| Field | Type | Behavior |
| --- | --- | --- |
| `name` | `string \| null` | Appears beside the user name in compact mode and in the full MSP summary. |
| `seatCount` | `number \| null` | Rendered as an abbreviated seat count when numeric. |
| `technicianCount` | `number \| null` | Rendered as an abbreviated technician count when numeric. |
| `annualRevenue` | `number \| null` | Rendered as an abbreviated currency value when numeric. |
| `logoUrl` | `string \| null` | Rendered as an overlaid or embedded MSP logo when available. |

## Rendering Modes

### Full Mode

Full mode is the default presentation. It renders a vertical container containing:

1. A header row.
2. A profile avatar at the profile scale.
3. An optional MSP logo badge.
4. A text stack containing the name, subtitle or email, and MSP metrics.
5. A desktop-only authorization and edit-profile block.
6. A mobile-only authorization and edit-profile row.

The profile avatar uses a circular treatment. If `avatarUrl` is unavailable, the fallback shows the uppercase first character of `name` inside a bordered circle.

```mermaid
flowchart TD
    Start["Full mode"] --> Avatar["Render profile avatar"]
    Avatar --> HasAvatar{"Avatar URL present?"}
    HasAvatar -->|"Yes"| AvatarImage["Render proxied profile image"]
    HasAvatar -->|"No"| AvatarFallback["Render uppercase first initial"]
    AvatarImage --> MspBadge["Render optional MSP badge"]
    AvatarFallback --> MspBadge
    MspBadge --> Identity["Render name and subtitle or email"]
    Identity --> MspMetrics["Render optional MSP metrics"]
    MspMetrics --> Responsive["Render desktop or mobile auxiliary row"]
```

### Compact Mode

Compact mode is intended for constrained horizontal contexts. It renders:

- A rounded-square avatar using `avatarSize`.
- Up to two initials when no avatar URL is available.
- An optional small MSP logo overlay.
- A truncated name, optionally followed by the MSP name.
- A truncated subtitle or email line.

Compact mode returns before the full-mode layout is built, so the full authorization and edit-profile rows are not rendered in this mode.

## Authentication Provider Presentation

The component maps provider names case-insensitively after converting each value to lowercase:

| Provider value | Presentation |
| --- | --- |
| `google` | Google logo asset. |
| `microsoft` or `azure` | Microsoft logo asset. |
| `slack` or `slack_oidc` | Neutral circular indicator. |
| Any other value | Neutral circular indicator. |

Provider values are used as React keys. Callers should therefore avoid duplicate provider names in the array.

```mermaid
flowchart LR
    Providers["authProviders"] --> Normalize["Convert provider to lowercase"]
    Normalize --> Match{"Recognized provider?"}
    Match -->|"Google"| Google["Google logo"]
    Match -->|"Microsoft or Azure"| Microsoft["Microsoft logo"]
    Match -->|"Slack or Slack OIDC"| Neutral["Neutral indicator"]
    Match -->|"Other"| Neutral
```

## MSP Preview Behavior

When `mspPreview` is present, the component treats the user and MSP as a combined identity surface:

- Full mode places the MSP logo in a badge overlapping the profile avatar.
- Compact mode places a smaller MSP logo at the lower-right of the avatar.
- Compact mode appends the MSP name to the user name when one is available.
- Full mode builds a single truncated metrics line using the MSP name, seats, technicians, and annual revenue.
- Missing metrics are omitted from the metrics line.
- A missing MSP logo falls back to the first character of the MSP name, or `?` when no name is available.

The metric formatter uses these thresholds:

- Values below 1,000 use locale-aware formatting.
- Thousands use a rounded `K` suffix.
- Millions use up to one decimal place and an `M` suffix.
- Billions use up to one decimal place and a `B` suffix.

For example, an annual revenue value of 2,000,000 is displayed as `$2M`. The currency marker is part of the rendered presentation; no currency conversion is performed.

## Image Handling

Both the user avatar and the MSP logo are passed to `useProxiedImageUrl` with `directHttps: false`. The resolved values are then passed to the shared image shim.

```mermaid
sequenceDiagram
    participant Caller as Host application
    participant Summary as User Summary
    participant Proxy as Image proxy hook
    participant Image as Image shim

    Caller->>Summary: Provide avatarUrl and optional logoUrl
    Summary->>Proxy: Resolve avatar URL
    Summary->>Proxy: Resolve MSP logo URL
    Proxy-->>Summary: Return renderable URLs
    Summary->>Image: Render avatar and logo
    Image-->>Caller: Display images or fallback content
```

The component does not itself fetch profile data or validate image ownership. Those concerns remain in the image hook and host application integration.

## Responsive Interaction Model

The component adapts auxiliary content using responsive utility classes:

- On desktop-sized layouts, authorization indicators and the edit-profile label are aligned in a right-hand column.
- On mobile layouts, the same content is placed in a separate row beneath the header.
- The edit-profile surface is visual text only in this stub. `editHref` is not wired to navigation.

```mermaid
flowchart TD
    Summary["Full User Summary"] --> Auxiliary{"Authorization or edit display requested?"}
    Auxiliary -->|"No"| ContentOnly["Show identity content only"]
    Auxiliary -->|"Yes"| Viewport{"Responsive breakpoint"}
    Viewport -->|"Desktop"| Desktop["Right-side auxiliary column"]
    Viewport -->|"Mobile"| Mobile["Bottom auxiliary row"]
```

## Stub Boundaries

The filename and implementation comments are significant: this is a shape-compatible stub rather than a complete profile-management component.

The following props are intentionally accepted but currently inactive:

- `editHref` does not create a link or navigation target.
- `userId` is not forwarded to an analytics or edit-profile component.
- `profileData` is not inspected or transformed.
- `editablePhoto` does not replace the avatar with an upload control.
- `onPhotoChange` is never called.

`showEditButton` also has a narrower behavior than its name suggests. When enabled, it renders the text `Edit Profile` in the desktop or mobile auxiliary area; it does not create a semantic button or link.

```mermaid
flowchart LR
    Props["Future-compatible props"] --> Declared["Accepted by Props interface"]
    Declared --> Used["Rendered or used now"]
    Declared --> Ignored["Accepted and ignored by stub"]
    Used --> Display["name, email, avatar, subtitle"]
    Used --> Msp["authProviders, mspPreview, compact, avatarSize"]
    Ignored --> Edit["editHref, userId, profileData"]
    Ignored --> Photo["editablePhoto, onPhotoChange"]
```

## Accessibility And Fallbacks

The component provides several accessibility-oriented details:

- Profile and MSP images receive meaningful alternative text derived from the displayed name or MSP name.
- Provider logo images use provider-specific alternative text.
- Text lines expose `title` attributes so truncated content can be inspected.
- When no textual secondary value exists, the component preserves the line using a non-breaking space rather than removing the layout slot.
- Initial-based fallbacks ensure that a missing image does not remove the user's visual identity.

The component does not add interactive keyboard behavior because the current edit-profile affordance is not interactive.

## Data And Control Flow Summary

```mermaid
flowchart TD
    Input["UserSummary props"] --> Resolve["Resolve image sources"]
    Input --> Mode{"compact?"}
    Resolve --> Mode
    Mode -->|"Yes"| CompactRender["Compact avatar and identity row"]
    Mode -->|"No"| FullRender["Full profile summary"]
    CompactRender --> CompactAvatar{"avatarUrl present?"}
    CompactAvatar -->|"Yes"| CompactImage["Avatar image"]
    CompactAvatar -->|"No"| CompactInitials["One or two initials"]
    FullRender --> FullAvatar{"avatarUrl present?"}
    FullAvatar -->|"Yes"| FullImage["Circular avatar image"]
    FullAvatar -->|"No"| FullInitial["Single uppercase initial"]
    CompactRender --> CompactMsp["Optional MSP overlay"]
    FullRender --> FullMsp["Optional MSP badge and metrics"]
    CompactMsp --> Output["Rendered component"]
    FullMsp --> Output
```

## Integration Guidance

When integrating the component:

1. Always provide a stable `name` and `email` value, even when an avatar is available, because they are used for fallback and accessible text.
2. Use `subtitle` for contextual secondary text such as relative activity time; non-blank subtitles replace the email line.
3. Pass normalized provider names when possible, while relying on the component's case-insensitive matching for supported providers.
4. Use `compact` in narrow identity surfaces and set `avatarSize` when the surrounding layout has a specific size requirement.
5. Treat `showEditButton` as a visual placeholder until edit navigation is implemented.
6. Do not rely on `profileData`, `userId`, `editHref`, `editablePhoto`, or `onPhotoChange` for runtime behavior in the current version.
7. Provide numeric MSP metrics only when they are already in the desired reporting units; the component formats values but does not transform or convert them.

## Maintenance Considerations

Changes to this module should preserve the compatibility contract unless the host applications are migrated together. In particular:

- Keep the currently accepted future-facing props available until the final profile editing API is adopted.
- Keep compact and full modes behaviorally distinct.
- Preserve the blank-secondary-line fallback to avoid layout shifts.
- Keep image URL resolution centralized through `useProxiedImageUrl` rather than bypassing the shared image policy.
- Update provider mapping and alternative text together when adding an authentication provider.
- Add tests for threshold values around 1,000, 1,000,000, and 1,000,000,000 when changing number formatting.

## Related Library Concepts

The component relies on shared library infrastructure rather than defining those concerns locally:

- The image shim abstracts the host framework's image implementation.
- `useProxiedImageUrl` resolves image sources according to shared proxy behavior.
- `AVATAR_SIZE_PX` supplies the standard `md`, `profile`, and `xs` avatar scales.
- The component's `UserSummary` export is distinct from the neighboring User Display component and should not be treated as a replacement for that API without checking the consuming call sites.

## Source Reference

- [User Summary Stub source](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/user-summary-stub.tsx)
