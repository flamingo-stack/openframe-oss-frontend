# Chat Demo Person Face

The Chat Demo Person Face module provides the shared avatar treatment for people shown in chat demonstrations. It renders a person’s image or name fallback, distinguishes staff from non-staff through avatar shape, and optionally applies an agent-specific ring color to staff avatars.

The implementation is supplied by the `@flamingo-stack/openframe-frontend-core` artifact and runs in this repository’s web application. The source is available in the [OpenFrame OSS Library](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/demo-person-face.tsx).

## Purpose

`DemoPersonFace` is the presentation boundary for a person’s identity in a demo conversation. It keeps avatar decisions consistent across demo surfaces instead of requiring each caller to duplicate the following rules:

- A loaded person uses the person’s avatar URL when one is available.
- A missing avatar image can fall back to the person’s name.
- A regular computer user is rendered with a round avatar.
- A staff member is rendered with a square avatar.
- A staff member receives a ring when `framed` is enabled.
- The staff ring uses the accent associated with the agent slug when that accent is valid.
- An omitted person is represented by the avatar primitive’s loading state.

The component does not fetch a person, resolve an agent, or accept a color directly. It receives identity data and an agent slug, then delegates visual rendering to shared primitives.

## Architecture Overview

The module sits between demo-conversation data and the shared avatar and agent-identity infrastructure.

```mermaid
flowchart TD
    DemoData["Demo conversation person"] --> DemoPersonFace["DemoPersonFace"]
    AgentSlug["Agent slug"] --> AgentAccents["useAgentAccents"]
    AgentAccents --> DemoPersonFace
    DemoPersonFace --> ClassMerge["cn class merging"]
    DemoPersonFace --> SquareAvatar["SquareAvatar"]
    ClassMerge --> SquareAvatar
    SquareAvatar --> AvatarUI["Avatar UI"]
```

`DemoPersonFace` is intentionally small: it derives the ring state and accent, merges stable layout classes with caller classes, and passes normalized identity and loading values to `SquareAvatar`.

## Core Components

### DemoPersonFace

`DemoPersonFace` is a client-side React component with the following behavior:

1. Calls `useAgentAccents()` to obtain an accent lookup function.
2. Looks up the accent for `agent`.
3. Enables the ring only when the person exists, the person is staff, and `framed` is true.
4. Selects the avatar variant from `person.staff`.
5. Passes the person’s image, accessible label, name fallback, size, loading state, and styling to `SquareAvatar`.

The component is marked with `'use client'` because it uses the agent identity hook and is rendered as an interactive client-side component.

### DemoPersonFaceProps

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `person` | `DemoConversationPerson \| undefined` | No | The person represented by the avatar. Omit it to render the loading form. |
| `agent` | `string \| null \| undefined` | Yes | Agent slug used to look up the staff ring accent. `null` or `undefined` means there is no agent. |
| `sizePx` | `number` | Yes | Avatar size in pixels, forwarded to `SquareAvatar`. |
| `framed` | `boolean` | No | Controls whether a staff avatar receives a ring. Defaults to `true`. Set to `false` when the host supplies its own ring. |
| `className` | `string` | No | Additional classes merged with the component’s `shrink-0` class and conditional ring classes. |

The person object comes from `DemoConversationPerson`, whose relevant fields are `name`, optional `avatarUrl`, and optional `staff`. It may also contain `role` and `business`, although this component does not render those fields.

## Rendering Rules

### Person Data

When `person` is present, the component forwards:

- `person.avatarUrl` as the image source, normalized to `undefined` when absent.
- `person.name` as the accessible label.
- `person.name` as the fallback content.
- `loading={false}` through the expression `loading={!person}`.

When `person` is omitted, the image source and text values are absent and `loading` is true. The loading presentation is therefore owned by `SquareAvatar`, which keeps the placeholder behavior consistent with other avatar consumers.

### Shape Semantics

The `staff` flag controls the semantic shape:

- `staff: true` selects the `square` variant.
- Any other value selects the `round` variant.

The shape communicates the distinction between a person who uses a computer and a staff member who looks after people or systems. This distinction remains visible even when `framed` is false.

### Ring Semantics

The ring is enabled by the expression `Boolean(person?.staff) && framed`. Consequently:

- A missing person never receives a ring.
- A non-staff person never receives a ring.
- A staff person receives a ring by default.
- A host can suppress the ring with `framed={false}` without changing the staff shape.

When enabled, the component adds `ring-2 ring-ods-accent`. If `useAgentAccents` returns a valid accent, the component also sets the `--tw-ring-color` CSS custom property so Tailwind’s ring uses the agent’s color. If no valid accent is available, the default `ring-ods-accent` styling remains in effect.

## Data Flow

```mermaid
flowchart LR
    PersonInput["person prop"] --> PersonPresent{{"Person present?"}}
    PersonPresent -->|"No"| Loading["loading true"]
    PersonPresent -->|"Yes"| Identity["Name and avatar data"]
    PersonInput --> StaffCheck{{"Staff member?"}}
    StaffCheck -->|"No"| Round["round variant"]
    StaffCheck -->|"Yes"| Square["square variant"]
    AgentInput["agent prop"] --> AccentLookup["Agent accent lookup"]
    AccentLookup --> RingColor["Optional ring color"]
    Framing["framed prop"] --> RingCheck{{"Staff and framed?"}}
    StaffCheck --> RingCheck
    RingCheck -->|"Yes"| Ring["Ring classes and color"]
    RingCheck -->|"No"| NoRing["No ring"]
    Loading --> Avatar["SquareAvatar"]
    Identity --> Avatar
    Round --> Avatar
    Square --> Avatar
    RingColor --> Avatar
    Ring --> Avatar
    NoRing --> Avatar
```

## Component Interaction

```mermaid
sequenceDiagram
    participant Host as "Demo host"
    participant Face as "DemoPersonFace"
    participant Identity as "Agent identity context"
    participant Avatar as "SquareAvatar"
    Host->>Face: "Provide person, agent, sizePx, and framing"
    Face->>Identity: "Look up accent for agent slug"
    Identity-->>Face: "Valid accent or undefined"
    Face->>Face: "Select shape and calculate ring state"
    Face->>Avatar: "Provide identity, loading, size, and styles"
    Avatar-->>Host: "Render avatar or loading form"
```

## Styling and Accessibility

- `shrink-0` prevents the avatar from compressing in flex layouts.
- `className` is merged with conditional classes using the shared `cn` utility, allowing caller classes to override or compose Tailwind classes safely.
- `alt` receives the person’s name so the image has a meaningful accessible label when a person is loaded.
- `fallback` also receives the name, allowing the avatar primitive to display identity when the image is unavailable.
- The ring color is supplied through a CSS custom property rather than an inline color declaration, preserving the shared Tailwind ring behavior.

The component itself does not render textual role or business metadata. Consumers that need those details should render them beside the avatar rather than treating `DemoPersonFace` as a complete person card.

## Usage Contract

A typical caller supplies a person and an agent slug:

```tsx
<DemoPersonFace person={person} agent={agentSlug} sizePx={40} />
```

A host that already draws a staff ring can retain the staff shape while disabling this component’s ring:

```tsx
<DemoPersonFace person={person} agent={agentSlug} sizePx={40} framed={false} />
```

For a loading state, omit `person` while retaining the required sizing and agent arguments:

```tsx
<DemoPersonFace person={undefined} agent={null} sizePx={40} />
```

## Edge Cases

| Condition | Result |
| --- | --- |
| `person` is omitted | `SquareAvatar` receives `loading={true}` and no person identity values. |
| `avatarUrl` is `null` or missing | The avatar source is `undefined`; the name fallback remains available. |
| `staff` is missing or false | The avatar uses the round variant and has no staff ring. |
| `staff` is true and `framed` is omitted | The avatar uses the square variant and receives a ring. |
| `framed` is false for staff | The avatar remains square but does not receive the ring classes or ring color variable. |
| `agent` is null or undefined | No agent-specific accent is found, so the shared accent styling is used if a ring is shown. |
| Agent accent is invalid or unavailable | `useAgentAccents` returns `undefined`; the default ring accent remains active. |

## Dependencies

- **`DemoConversationPerson`** — supplies the person identity contract from the frontend core demo-conversation types.
- **`useAgentAccents`** — resolves a validated hexadecimal accent from the agent identity context. The hook returns `undefined` when the agent is absent or its accent is invalid.
- **`SquareAvatar`** — owns avatar image, fallback, loading, size, and variant rendering. Its implementation is not included in the supplied core component excerpt, so this module documents only the values it passes to that primitive.
- **`cn`** — combines and Tailwind-merges the component’s layout and conditional classes.

## Operational Boundaries

`DemoPersonFace` is a visual adapter, not a data or communication layer. It does not:

- Load person records or avatar images.
- Subscribe to chat messages.
- Resolve agent identities itself.
- Validate image URLs.
- Render conversation content.
- Persist avatar or agent state.

Those responsibilities remain with the demo conversation host, identity context, and shared UI primitives. The module’s stable responsibility is to turn demo-person identity and staff status into a consistent avatar presentation.
