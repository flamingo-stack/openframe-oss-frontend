# Chat Demo Person

The Chat Demo Person module renders the person displayed at the end of a demo chat window header. It combines a fixed-size face with a truncated display label, allowing a demo conversation to identify the person or participant without coupling header layout to avatar implementation details.

The module is implemented by the `DemoPerson` component in the OpenFrame OSS Library. This repository consumes that library through the `@flamingo-stack/openframe-frontend-core` artifact.

## Purpose

Chat Demo Person provides a small, reusable header fragment for demo conversations. Its responsibilities are intentionally narrow:

- Accept the person represented by the demo conversation.
- Accept the slug of the agent whose chat window is being shown.
- Render the person face at the header-specific size of 24 pixels.
- Render either an optional label or the person's name.
- Prevent a long label from expanding the chat header by applying truncation styles.

It does not manage conversation state, fetch identity data, or decide how a demo conversation is played. Those concerns belong to the surrounding demo chat components and the shared demo conversation types.

## Source And Ownership

The component is supplied by the OpenFrame OSS Library rather than defined locally in this repository.

- **Source file:** [`demo-person.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/chat/demo-person.tsx)
- **Exported component:** `DemoPerson`
- **Consumed artifact:** `@flamingo-stack/openframe-frontend-core`
- **Runtime surface:** the web application's demo chat UI

## Architecture Overview

Chat Demo Person is a presentation component at the boundary between demo conversation data and chat header UI. It receives structured person data and an agent identifier, delegates face rendering to Chat Demo Person Face, and uses the shared typography primitive for the visible label.

```mermaid
flowchart LR
    DemoData["Demo conversation person"] --> DemoPerson["DemoPerson"]
    AgentSlug["Agent slug"] --> DemoPerson
    OverrideLabel["Optional label"] --> DemoPerson
    DemoPerson --> Face["DemoPersonFace"]
    DemoPerson --> Typography["Span typography primitive"]
    Face --> Header["Demo chat window header"]
    Typography --> Header
```

The implementation keeps the layout contract local to the component: the face size is a constant, while the surrounding header only needs to place the resulting inline-flex fragment.

## Component API

### `DemoPerson`

`DemoPerson` is a client-capable React component with one required object argument.

| Property | Type | Required | Behavior |
|---|---|---:|---|
| `person` | `DemoConversationPerson` | Yes | Supplies the person data passed to Chat Demo Person Face and provides the default display name. |
| `agent` | `string` | Yes | Identifies the agent whose demo chat window is being rendered; it is passed to Chat Demo Person Face. |
| `label` | `string` | No | Replaces `person.name` in the header. If omitted, the component uses `person.name`. |

The component does not expose a face-size prop. The header face is deliberately fixed at `24` pixels through the module-level `FACE_PX` constant.

## Rendering Structure

At render time, the component produces a compact horizontal group:

1. An outer span establishes a flex row, centers its children vertically, applies a small gap, and permits the group to shrink.
2. Chat Demo Person Face receives the person, agent, and a 24-pixel size.
3. The shared Span typography primitive receives the selected label.
4. The label uses truncation styling so the header remains bounded when the name is long.

```mermaid
flowchart TD
    Start["Render DemoPerson"] --> SelectLabel["Select label or person name"]
    SelectLabel --> RenderGroup["Create compact header group"]
    RenderGroup --> RenderFace["Render DemoPersonFace at 24 pixels"]
    RenderGroup --> RenderLabel["Render Span with truncation"]
    RenderFace --> Complete["Return header fragment"]
    RenderLabel --> Complete
```

## Data Flow

The data flow is one-way and synchronous. Chat Demo Person does not transform the person object or retain local state.

```mermaid
sequenceDiagram
    participant Header as Demo chat header
    participant Person as DemoPerson
    participant Face as DemoPersonFace
    participant Text as Span typography
    Header->>Person: Provide person, agent, and optional label
    Person->>Person: Use label or person.name
    Person->>Face: Provide person, agent, and size 24
    Person->>Text: Provide selected display label
    Face-->>Person: Render face
    Text-->>Person: Render truncated text
    Person-->>Header: Return combined header fragment
```

## Component Interaction

### Person Data

The `person` property is typed as `DemoConversationPerson`, imported from the shared demo conversation types. Chat Demo Person relies on the `name` field for its default label and forwards the complete object to Chat Demo Person Face. The component therefore preserves the data contract established by the demo conversation model instead of reconstructing person identity locally.

### Agent Identity

The required `agent` string is passed unchanged to Chat Demo Person Face. In this component, it is an input to face rendering rather than a value displayed as text. Consumers should provide the agent slug associated with the demo chat window.

### Face Rendering

Chat Demo Person Face owns the visual representation of the person. Chat Demo Person supplies the header-specific size, `24`, and keeps the face implementation out of the header layout component. This separation allows face behavior and header labeling to evolve independently.

### Label Rendering

The label expression defaults to `person.name` and uses the optional `label` when supplied. The label is rendered through the shared Span typography primitive and receives the `truncate` class, which keeps long names on one line and prevents them from consuming unbounded header width.

## Layout And Styling Contract

The outer element uses the following layout classes:

- `flex`: places the face and label in a row.
- `min-w-0`: allows the group and its text child to shrink inside a constrained header.
- `items-center`: vertically aligns the face and text.
- `gap-[var(--spacing-system-xsf)]`: applies the design-system spacing token between the face and label.

The label uses `truncate`. This styling is significant: truncation requires the surrounding flex item to be shrinkable, which is why the outer group includes `min-w-0`.

The module intentionally avoids hard-coding a text color, font family, or header width. Those visual decisions remain with the shared typography system and the consuming chat header.

## Operational Flow

```mermaid
flowchart TD
    Input["Header inputs"] --> PersonInput["Read person"]
    Input --> AgentInput["Read agent slug"]
    Input --> LabelInput["Read optional label"]
    LabelInput --> LabelDecision{{"Label provided?"}}
    LabelDecision -->|"Yes"| UseOverride["Use label"]
    LabelDecision -->|"No"| UseName["Use person.name"]
    PersonInput --> FaceInput["Build face props"]
    AgentInput --> FaceInput
    FaceInput --> FaceRender["Render face at 24 pixels"]
    UseOverride --> TextRender["Render truncated Span"]
    UseName --> TextRender
    FaceRender --> Output["Combined header fragment"]
    TextRender --> Output
```

## Usage Considerations

- Use Chat Demo Person when a demo chat header needs a person face and name presented as one compact unit.
- Pass the canonical `DemoConversationPerson` object rather than a partial substitute so Chat Demo Person Face receives the data it expects.
- Pass the relevant agent slug; the value affects delegated face rendering even though it is not displayed directly by this component.
- Use `label` for a contextual header name when the person's canonical name is not the desired visible text.
- Do not rely on `label` to change the face. The face continues to receive `person` and `agent` independently.
- Allow the component to remain inside a width-constrained flex layout so the `truncate` behavior can take effect.

## Boundaries And Non-Responsibilities

Chat Demo Person does not:

- Create or modify demo conversations.
- Play scripted conversation turns.
- Resolve agent or person records.
- Load images or manage authentication.
- Handle clicks, navigation, or chat input.
- Provide a configurable avatar size.
- Render the complete chat window or header.

Those responsibilities belong to the surrounding demo chat composition and to the delegated face, conversation, and window components in the OpenFrame OSS Library.

## Testing And Maintenance Notes

When changing Chat Demo Person, preserve the following observable behaviors:

1. The default visible text is `person.name`.
2. A supplied `label` replaces the default visible text.
3. The face receives the original `person` and `agent` values.
4. The face size remains 24 pixels unless the header design contract changes deliberately.
5. The label remains truncatable in a constrained header.
6. The component remains a presentational composition without local conversation state.

A focused component test should verify default-label and override-label rendering, delegation of `person` and `agent`, and the presence of the header face size. Visual checks should cover long names inside a narrow header because the combination of `min-w-0` and `truncate` is part of the layout contract.

## Summary

Chat Demo Person is the compact identity fragment used by demo chat headers. It combines Chat Demo Person Face with a shared Span primitive, fixes the face size at 24 pixels, defaults the visible label to the person's name, and supports a contextual label override. Its small API and delegation-based design keep identity presentation consistent while leaving conversation behavior to the broader demo chat system.
