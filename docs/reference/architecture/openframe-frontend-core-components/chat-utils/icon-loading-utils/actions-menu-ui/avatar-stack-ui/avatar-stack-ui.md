# Avatar Stack Ui

The Avatar Stack Ui module provides a reusable overlapping-avatar cluster, commonly called a facepile, for showing a group of people in a compact interface. It is implemented by the OpenFrame Frontend Core library and consumed at runtime by this repository's web application.

The component supports responsive size buckets, collapsed overflow counts, server-provided partial person lists, fixed-width table layouts, loading skeletons, accessible group names, and optional per-face tooltips.

## Source And Ownership

- **Implementation:** `AvatarStack`, `AvatarStackPerson`, and `AvatarStackProps`
- **Library:** `@flamingo-stack/openframe-frontend-core`
- **Source file:** [`avatar-stack.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/avatar-stack.tsx)
- **Module location in the component tree:** `openframe-frontend-core-components` → `chat-utils` → `icon-loading-utils` → `actions-menu-ui` → `avatar-stack-ui`

The source file is part of the upstream OpenFrame OSS Library rather than this repository. This repository consumes the published frontend core artifact and runs the component through its web application.

## Purpose And Scope

Avatar Stack Ui standardizes how multiple people are represented when horizontal space is limited. Its primary responsibilities are:

1. Render circular `SquareAvatar` faces with controlled overlap.
2. Preserve the first person as the visually primary face by placing it above later faces.
3. Collapse undisplayed people into a `+N` overflow circle.
4. Keep rows aligned when callers specify a fixed number of `slots`.
5. Render a matching skeleton while data is loading.
6. Expose a meaningful accessible group label and person names.
7. Reuse OpenFrame Frontend Core loading, avatar, class-composition, sizing, and design-token primitives.

It does not fetch people, resolve image URLs, determine identity, or manage person selection. Callers provide the people and decide how the group is used.

## Architecture Overview

Avatar Stack Ui is a presentation component with a small, deliberate dependency surface. The public component computes display state, then delegates individual face rendering and loading presentation to shared primitives.

```mermaid
flowchart TD
    Caller["Feature Or Row"] --> Props["AvatarStackProps"]
    Props --> AvatarStack["AvatarStack"]
    AvatarStack --> Display["Visibility And Overflow Calculation"]
    AvatarStack --> Accessibility["Group Label And Tooltips"]
    Display --> Faces["SquareAvatar Faces"]
    Display --> Overflow["+N Overflow Circle"]
    AvatarStack --> LoadingScope["Loading Scope"]
    LoadingScope --> Skeleton["AvatarStackSkeleton"]
    Skeleton --> UnifiedSkeleton["UnifiedSkeleton Items"]
    AvatarStack --> StyleUtils["cn And Component Size Tokens"]
```

### Dependency Roles

| Dependency | Role in Avatar Stack Ui |
| --- | --- |
| `AVATAR_SIZE_PX` | Supplies the pixel diameter used for fixed-width calculations and skeleton dimensions. |
| `cn` | Combines base, overlap, ring, size, and caller-provided classes. |
| `UnifiedSkeleton` | Renders circular loading placeholders. |
| `LoadingItems` | Produces the requested number of skeleton items. |
| `useLoadingScope` | Allows an ancestor loading scope to place the stack into loading mode without passing a prop through every layer. |
| `SquareAvatar` | Renders each person face, including source image, fallback, alt text, size, and round shape. |
| ODS classes and tokens | Provide ring, background, text, and typography styling consistent with the application design system. |

## Public Components And Types

### `AvatarStackPerson`

A person displayed by the stack.

| Property | Type | Required | Description |
| --- | --- | --- | --- |
| `name` | `string` | Yes | Display name, fallback text, accessible name, and default tooltip text. |
| `avatarUrl` | `string \| null` | No | Image URL passed to `SquareAvatar`; null and omission use the avatar fallback. |
| `key` | `string \| number` | No | Stable render key. Use it when names can collide or be blank, such as a member identifier. If omitted, the component uses `name` plus the item index. |

### `AvatarStackProps`

| Property | Type | Default | Description |
| --- | --- | --- | --- |
| `people` | `AvatarStackPerson[]` | — | People to render. An empty list produces no output. |
| `max` | `number` | `3` | Maximum faces in ordinary mode before the remaining people are represented by `+N`. Ignored when `slots` is set. |
| `slots` | `number` | — | Enables fixed-width mode. The stack occupies the width of this many positions, with the overflow circle counting as one position when needed. |
| `total` | `number` | `people.length` | Total group size when `people` is only a server-provided sample. The component clamps this value to at least the number of supplied people. |
| `size` | `'xs' \| 'sm' \| 'md' \| 'lg'` | `'md'` | Avatar and overflow-circle size bucket. `xs` is intended for dense metadata rows. |
| `ringClassName` | `string` | `ring-ods-card` | Ring class separating overlapped faces. It should match the surface behind the stack. |
| `label` | `string` | `Assignees` | Group noun used in the accessible `aria-label`, such as `Hosts` or `Reviewers`. |
| `className` | `string` | — | Additional class names for the stack container. |
| `faceTooltips` | `boolean` | `true` | Adds a title to each face and to the overflow circle. Set to false when an enclosing control already describes the entire group. |
| `loading` | `boolean` | `false` | Explicitly renders the skeleton state. An active loading scope also enables loading. |

## Rendering Modes

### Ordinary Collapsed Mode

When `slots` is not provided, the component shows at most `max` faces. Any remaining group members are represented by one overflow circle. The overflow number is calculated from the effective group size, not only from the visible sample.

For example, with four supplied people and the default `max` of three, three faces and `+1` are rendered.

### Fixed-Width Mode

When `slots` is provided, the component reserves exactly `slots` positions. If the group is larger than the available slots, it renders `slots - 1` faces and one overflow circle. If the group fits, it renders up to `slots` faces and no overflow circle.

This mode is intended for table columns and aligned rows. The adjacent text begins at the same horizontal position even when rows contain different group sizes.

```mermaid
flowchart TD
    Start["Receive People And Props"] --> Loading{{"Loading?"}}
    Loading -->|"Yes"| Skeleton["Render Skeleton"]
    Loading -->|"No"| Empty{{"People Empty?"}}
    Empty -->|"Yes"| Nothing["Render Nothing"]
    Empty -->|"No"| Slots{{"Slots Provided?"}}
    Slots -->|"Yes"| Fixed["Use Slots And Reserve Overflow Position"]
    Slots -->|"No"| Max["Use Max Faces"]
    Fixed --> Render["Render Visible Faces And Optional +N"]
    Max --> Render
    Render --> Accessible["Apply Group Label And Face Metadata"]
```

### Sampled Server Data

A caller can pass only the first few faces while setting `total` to the complete group size. The component then:

1. Uses the supplied people for actual face images and names.
2. Uses `total` for the effective group size.
3. Adds unnamed members to the accessible group label as `and N more`.
4. Shows the computed remaining count in the overflow circle.

The component does not invent names for members that were not supplied. The overflow tooltip uses the known hidden names when available, otherwise it uses a generic count such as `3 more`.

## Component Interaction

```mermaid
sequenceDiagram
    participant Feature as Feature Row
    participant Stack as AvatarStack
    participant Scope as Loading Scope
    participant Avatar as SquareAvatar
    participant Skeleton as UnifiedSkeleton

    Feature->>Stack: Pass people and display props
    Stack->>Scope: Read inherited loading state
    Scope-->>Stack: Loading or ready
    alt loading
        Stack->>Skeleton: Create slots or max circular items
        Skeleton-->>Feature: Return skeleton stack
    else ready
        Stack->>Avatar: Render each visible person
        Avatar-->>Feature: Return round face with fallback and alt text
        Stack-->>Feature: Add optional overflow circle
    end
```

## Layout And Visual Treatment

### Overlap

Faces are placed in a horizontal flex row. Every face after the first receives a negative left margin:

- `xs`: `-ml-2`, corresponding to an 8 pixel overlap.
- `sm`, `md`, and `lg`: `-ml-3`, corresponding to a 12 pixel overlap.

The overflow circle uses the same overlap as the faces in its size bucket, so it visually continues the stack.

### Layering

The first visible person receives the highest z-index. Each subsequent face receives a lower z-index, which keeps the leftmost person fully visible and causes later faces to tuck behind it. The overflow circle is placed at the base layer.

### Ring Surface

Each face and the overflow circle use a two-pixel ring. The default is `ring-ods-card`, but callers should override `ringClassName` when the stack sits on another surface. A matching ring separates overlapping photographs and prevents them from reading as one blurred image.

### Size Buckets

| Size | Avatar token | Overflow circle | Intended use |
| --- | --- | --- | --- |
| `xs` | `AVATAR_SIZE_PX.xs` | `h-6 min-w-6` | Dense card metadata and delivery rows. |
| `sm` | `AVATAR_SIZE_PX.sm` | `h-8 min-w-8` | Compact lists and secondary rows. |
| `md` | `AVATAR_SIZE_PX.md` | `h-10 min-w-10` | Default application presentation. |
| `lg` | `AVATAR_SIZE_PX.lg` | `h-12 min-w-12` | Prominent detail or summary surfaces. |

The exact avatar pixel values are owned by the shared `AVATAR_SIZE_PX` design token rather than duplicated in this module.

## Fixed-Width Calculation

Fixed-width mode calculates the container width from the first avatar diameter and the overlap applied to every later position:

```text
width = avatarDiameter + (slots - 1) * (avatarDiameter - overlap)
```

The resulting inline width is applied to the stack container and the loading skeleton. The container also receives `shrink-0` so flex parents cannot compress it and break row alignment.

The calculation is only used when `slots` is truthy. In ordinary mode, the stack sizes itself naturally according to the faces and overflow circle it renders.

## Loading Behavior

Loading can be activated in either of two ways:

- Set `loading` to `true` on the component.
- Place the component inside an active loading scope consumed by `useLoadingScope`.

When loading, no person data is rendered. The component returns `AvatarStackSkeleton`, which uses circular `UnifiedSkeleton` items with the same avatar dimensions, overlap class, ring treatment, and fixed-width calculation as the ready state.

The skeleton count is:

- `slots` when fixed-width mode is enabled.
- `max` when `slots` is absent.
- Three when neither `slots` nor `max` is provided.

The skeleton is marked `aria-hidden`, preventing placeholder circles from being announced as people.

## Accessibility

Avatar Stack Ui provides accessibility metadata without requiring callers to build a separate label:

- The ready-state container uses `role="group"`.
- Its accessible label combines the configured group label and supplied names, for example `Hosts: Ada, Lin`.
- When `total` exceeds the supplied sample, the label appends the number of unknown people, for example `Hosts: Ada, Lin and 3 more`.
- Each `SquareAvatar` receives the person's name as `alt` text and fallback content.
- Face and overflow titles are enabled by default and can be disabled when a parent tooltip already explains the group.
- Loading placeholders are hidden from assistive technology.

Because the overflow circle can represent people whose names are not available, callers should supply as many names as practical when detailed hover information is important.

## Data Flow And Derived Values

```mermaid
flowchart LR
    People["people"] --> GroupSize["groupSize = max(total or people.length, people.length)"]
    MaxInput["max"] --> FaceLimit["Face limit"]
    SlotsInput["slots"] --> FaceLimit
    GroupSize --> FaceLimit
    FaceLimit --> Visible["Visible people"]
    GroupSize --> OverflowCount["groupSize - visible.length"]
    People --> Names["Known names"]
    GroupSize --> Unknown["Unknown member count"]
    Visible --> FaceViews["Round SquareAvatar faces"]
    OverflowCount --> Overflow["+N circle when positive"]
    Names --> Aria["Accessible group label"]
    Unknown --> Aria
```

The main derived values are:

1. `loading`: inherited loading scope OR the explicit `loading` prop.
2. `groupSize`: the larger of `total` or `people.length`.
3. `faces`: `max` in ordinary mode, or `slots - 1` when the group exceeds fixed capacity.
4. `visible`: the first `faces` people.
5. `overflow`: the people after `visible`.
6. `overflowCount`: `groupSize - visible.length`.
7. `unnamed`: `groupSize - people.length`, used only for the accessible label.

## Usage Pattern

The following example illustrates a fixed-width host stack with explicit stable keys and a surface-specific ring. It is illustrative API usage; the component itself does not fetch or transform the people.

```tsx
<AvatarStack
  people={hosts.map(host => ({
    key: host.id,
    name: host.displayName,
    avatarUrl: host.avatarUrl,
  }))}
  slots={4}
  total={hostCount}
  size="sm"
  label="Hosts"
  ringClassName="ring-ods-bg"
/>
```

For a compact stack in a dense row, use `size="xs"`. For a parent-controlled tooltip, use `faceTooltips={false}` to avoid competing tooltip surfaces.

## Edge Cases And Contracts

- An empty `people` array returns no container, including no empty accessible group.
- A null or missing `avatarUrl` is safe and delegates fallback rendering to `SquareAvatar`.
- A missing `key` is supported, but callers should provide one when names are duplicated or blank.
- `total` cannot reduce the effective group size below the number of supplied people.
- A two-digit overflow count can widen the overflow circle because it uses `min-w` rather than a fixed width.
- `slots` is documented as a positive position count. Callers should not pass zero or negative values because fixed-width semantics are not meaningful for those values.
- In fixed-width mode, the overflow circle consumes one position only when the effective group size exceeds `slots`.
- `faceTooltips={false}` removes both face titles and the overflow title, leaving the surrounding UI responsible for explaining the group.
- The component assumes the ring class matches the visual surface. An incorrect ring color can make overlap boundaries appear inconsistent.

## Maintenance Guidance

When changing Avatar Stack Ui, preserve the following invariants:

1. Keep ready and loading layouts aligned, especially overlap classes and fixed-width sizing.
2. Keep the first visible face above later faces unless the product intentionally changes primary-person semantics.
3. Derive overflow from the effective group size so sampled server data remains accurate.
4. Preserve `aria-label`, person `alt` text, and the hidden loading skeleton behavior.
5. Reuse shared size tokens and design-system classes rather than introducing duplicated pixel constants.
6. Validate any new tooltip behavior against parent-level tooltip use cases.
7. Keep the source ownership boundary clear: changes to the implementation belong in the OpenFrame OSS Library, while this repository documents and consumes the published artifact.

## Summary

Avatar Stack Ui is a small presentation primitive with broad reuse value. It turns a person list into a consistent, accessible facepile, supports both naturally sized and table-aligned layouts, and keeps loading states visually compatible with ready states. Its behavior is intentionally data-agnostic: callers provide people, counts, labels, and surface styling while the component owns overlap, visibility, overflow, skeleton, and accessibility mechanics.
