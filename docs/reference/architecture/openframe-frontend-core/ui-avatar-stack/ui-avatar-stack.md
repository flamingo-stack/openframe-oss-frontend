# Ui Avatar Stack

The Ui Avatar Stack module provides a reusable, accessible facepile for representing a group of people in a compact horizontal layout. It renders overlapping round avatars, collapses undisplayed people into a `+N` indicator, supports fixed-width table layouts, and provides a loading skeleton that follows the same geometry as the finished stack.

The implementation is supplied by the OpenFrame Frontend Core library and consumed by this frontend through the pinned `@flamingo-stack/openframe-frontend-core` artifact. The source implementation is available in [avatar-stack.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/avatar-stack.tsx).

## Purpose and Scope

Ui Avatar Stack standardizes the visual and interaction recipe for multi-person groups such as assignees, hosts, participants, or reviewers. It is designed for dense product surfaces where a complete list is unnecessary but the primary people and group size should remain visible.

The module is responsible for:

- Rendering up to a configured number of visible `SquareAvatar` faces.
- Applying deliberate overlap and a surface-colored ring between faces.
- Showing a `+N` circle when the group contains undisplayed people.
- Maintaining a predictable width when `slots` is provided.
- Producing an accessible group label from the supplied people and group label.
- Rendering an avatar-shaped loading skeleton while data is being read.

It does not fetch people, resolve authenticated image URLs, or manage selection and navigation. Callers provide the people sample and any total count supplied by their data source.

## Architecture Overview

Ui Avatar Stack is a presentation component with a small set of supporting primitives. `AvatarStack` owns display decisions, `AvatarStackPerson` defines the input record, and `AvatarStackProps` defines configuration. The implementation delegates individual face rendering to `SquareAvatar`, loading visuals to `UnifiedSkeleton`, repeated skeleton generation to `LoadingItems`, loading-scope state to `useLoadingScope`, class composition to `cn`, and size values to `AVATAR_SIZE_PX`.

```mermaid
flowchart LR
    Caller["Feature or page"] --> Stack["AvatarStack"]
    Person["AvatarStackPerson[]"] --> Stack
    Props["AvatarStackProps"] --> Stack
    Stack --> Decision["Visibility and overflow logic"]
    Decision --> Faces["SquareAvatar faces"]
    Decision --> Overflow["+N overflow circle"]
    Stack --> Loading["Loading state"]
    Loading --> Scope["useLoadingScope"]
    Loading --> Items["LoadingItems"]
    Items --> Skeleton["UnifiedSkeleton circles"]
    Stack --> Sizes["AVATAR_SIZE_PX"]
    Stack --> Classes["cn class composition"]
```

### Runtime Boundaries

The component is marked as a client component because it uses React context through `useLoadingScope` and renders interactive browser-side UI primitives. Its data boundary is intentionally simple: a caller supplies `people`, and may separately supply `total` when the array is only a server-returned sample.

The module has no direct API, GraphQL, NATS, or persistence boundary. Any such concerns belong to the feature that prepares `AvatarStackPerson` values.

## Core Components

### `AvatarStackPerson`

`AvatarStackPerson` is the record used for each potential face:

| Property | Type | Description |
| --- | --- | --- |
| `name` | `string` | Person display name. It supplies the avatar fallback, alternative text, title, and accessible group label. |
| `avatarUrl` | `string \| null \| undefined` | Optional image source. Missing values cause `SquareAvatar` to use its fallback behavior. |
| `key` | `string \| number \| undefined` | Stable render key. Use it when names can collide or be blank; otherwise the component falls back to the name and array index. |

### `AvatarStack`

`AvatarStack` is the primary render component. It returns no visible output when `people` is empty, a skeleton when loading, and the facepile otherwise.

### `AvatarStackProps`

| Property | Type | Default | Behavior |
| --- | --- | --- | --- |
| `people` | `AvatarStackPerson[]` | Required | People available to render. |
| `max` | `number` | `3` | Maximum face count in normal mode. It is ignored when `slots` is set. |
| `slots` | `number` | Not set | Enables fixed-width mode. The `+N` circle occupies one position when overflow exists. |
| `total` | `number` | `people.length` | Total group size when `people` is only a sample. The effective total is never less than `people.length`. |
| `size` | `'xs' \| 'sm' \| 'md' \| 'lg'` | `'md'` | Controls face diameter, overlap, overflow-circle dimensions, and text size. |
| `ringClassName` | `string` | `ring-ods-card` | Ring class used to separate overlapping faces and the overflow circle from the background surface. |
| `label` | `string` | `Assignees` | Prefix for the accessible group name, such as `Hosts` or `Reviewers`. |
| `className` | `string` | Not set | Additional class names for the stack row. |
| `loading` | `boolean` | `false` | Forces the component into loading presentation. Loading scope state also enables loading presentation. |

## Rendering Modes

### Normal Mode

When `slots` is absent, the component renders at most `max` faces from the beginning of `people`. The remaining group size is represented by the overflow count. The leftmost face is assigned the highest stacking order, so the first person remains fully visible while later faces tuck behind it.

The overflow count is calculated from the effective group size and the visible face count. This means a caller can pass a short sample with a larger `total` without fabricating names for people it does not know.

### Fixed-Width Mode

When `slots` is set, the component reserves the width of exactly that many avatar positions. If the effective group size exceeds the slot count, it renders `slots - 1` faces and uses the final position for the `+N` circle. If the group fits within the slots, it renders up to `slots` faces and does not need an overflow circle.

The width calculation uses the avatar diameter and the configured overlap distance:

```text
stack width = avatar diameter + (slot count - 1) × (avatar diameter - overlap distance)
```

This mode is appropriate for table columns and other repeated rows where adjacent text must begin at the same horizontal position.

### Loading Mode

Loading is enabled when either `loading` is true or the surrounding loading scope reports a loading state. The component returns an `aria-hidden` skeleton row rather than an accessible group of placeholder faces.

The skeleton count is `slots` when fixed-width mode is active, otherwise `max`. When `max` is not supplied, the default skeleton count is three. Skeleton circles use the same avatar dimensions, overlap classes, fixed-width calculation, and card ring as the corresponding stack.

### Empty Mode

An empty `people` array returns `null` after loading has been checked. Consumers can therefore omit conditional rendering around the component when an empty group should leave no layout artifact.

## Size and Geometry

The supported size buckets map to shared avatar dimensions:

| Size | Avatar diameter | Overlap distance | Overflow circle |
| --- | ---: | ---: | --- |
| `xs` | 24px | 8px | `h-6 min-w-6` |
| `sm` | 32px | 12px | `h-8 min-w-8` |
| `md` | 40px | 12px | `h-10 min-w-10` |
| `lg` | 48px | 12px | `h-12 min-w-12` |

The later faces use a negative left margin. The `xs` variant uses a smaller overlap class and badge-sized overflow text; the other sizes use the larger overlap class and `h6` overflow text. The overflow circle uses a minimum width rather than a fixed width so two-digit and larger counts do not clip.

The ring is not merely decorative. Because faces overlap, the ring provides visual separation and must match the surface behind the stack. The default is the card surface class. Use a different `ringClassName` when the stack sits on another surface.

## Data Flow and Overflow Calculation

```mermaid
flowchart TD
    Input["people, max, slots, total"] --> GroupSize["effective group size"]
    GroupSize --> Mode{"Fixed-width mode?"}
    Mode -->|"No"| NormalFaces["visible faces = first max people"]
    Mode -->|"Yes"| SlotFaces["visible faces = first slots or slots minus one"]
    NormalFaces --> Count["overflow count = group size minus visible faces"]
    SlotFaces --> Count
    Count --> RenderFaces["Render faces with overlap and ring"]
    Count --> RenderOverflow{"Overflow count greater than zero?"}
    RenderOverflow -->|"Yes"| Circle["Render +N circle"]
    RenderOverflow -->|"No"| Done["Finish stack"]
    Circle --> Done
```

The effective group size is the greater of `total` and `people.length`. This protects the display from undercounting when a caller supplies an inconsistent total. The visible sample is always taken from the beginning of `people`; ordering therefore has presentation meaning, with the first person displayed as the primary face.

For the overflow tooltip, known undisplayed people are named when they exist in the provided sample. If the server indicates additional people beyond the sample, the tooltip falls back to the number of additional people. The accessible group label follows the same information boundary: it lists supplied names and appends a count for unknown people.

## Accessibility Behavior

The rendered stack uses `role="group"` and an `aria-label` in the form `Label: Name 1, Name 2`. When the total exceeds the provided sample, the label adds an `and N more` suffix. The `label` prop should describe the people’s role in context rather than the visual control, for example `Hosts`, `Reviewers`, or `Assignees`.

Each visible `SquareAvatar` receives:

- `alt` set to the person’s name.
- `title` set to the person’s name.
- `fallback` set to the person’s name for avatar fallback rendering.

The loading skeleton is `aria-hidden`, preventing placeholder shapes from being announced as people. Empty groups render nothing and therefore do not introduce an empty accessible group.

## Usage Pattern

The following example shows a fixed-width host stack using a server-returned sample. The example uses only the public props defined by `AvatarStackProps`.

```tsx
<AvatarStack
  people={hosts}
  slots={4}
  total={hostCount}
  size="sm"
  label="Hosts"
  ringClassName="ring-ods-bg"
/>
```

A normal compact stack can use `max` without reserving a fixed width:

```tsx
<AvatarStack
  people={assignees}
  max={3}
  size="xs"
  label="Assignees"
/>
```

For asynchronous data, either pass `loading` directly or place the component under the application’s loading scope. The direct prop is useful when the feature already owns the request state:

```tsx
<AvatarStack
  people={people}
  slots={4}
  loading={isLoading}
  label="Participants"
/>
```

## Integration Guidance

### Choosing Between `max` and `slots`

Use `max` when the surrounding layout can grow or shrink with the number of rendered faces. Use `slots` when the stack appears in repeated rows, especially tables, and neighboring content must align independently of group size.

### Supplying `total`

Pass `total` when the backend returns only a sample of people. The value should represent the complete group size. Do not construct placeholder `AvatarStackPerson` records for unknown people; the component already communicates unknown members through `+N` and the accessible label.

### Choosing Stable Keys

Pass a stable `key` for records whose names may collide, change, or be empty. A provider identifier is preferable to an array index. If names are unique and stable, the fallback key generated by the component is sufficient.

### Choosing a Ring Class

Set `ringClassName` to a ring that matches the surface immediately behind the stack. A mismatched ring can make the overlapping images appear visually detached; omitting the ring defeats the separation that makes the facepile readable.

### Ordering People

Order `people` according to product priority before passing them to the component. The first visible person is rendered above later faces and is therefore the primary visible identity.

## Component Interaction Process

```mermaid
sequenceDiagram
    participant Feature as "Feature component"
    participant Stack as "AvatarStack"
    participant Scope as "Loading scope"
    participant Avatar as "SquareAvatar"
    Feature->>Stack: "Provide people and display props"
    Stack->>Scope: "Read loading state"
    alt "Loading"
        Scope-->>Stack: "Loading is active"
        Stack-->>Feature: "Render aligned skeleton circles"
    else "Ready"
        Scope-->>Stack: "Loading is inactive"
        Stack->>Stack: "Resolve group size and visible faces"
        Stack->>Avatar: "Render each visible person"
        Stack-->>Feature: "Render faces and optional +N circle"
    end
```

## Failure Modes and Edge Cases

- **No people:** The component returns `null`; callers should provide an empty-state treatment elsewhere if one is required.
- **Total smaller than the sample:** The effective group size is raised to `people.length`, preventing negative or misleading overflow counts.
- **Fixed-width slots of one with overflow:** The fixed-width calculation reserves the single slot for the overflow circle, so no face is shown when the group exceeds one slot. Callers should choose at least two slots when a primary face must remain visible alongside `+N`.
- **Long overflow counts:** The overflow circle can widen because it uses `min-width`, avoiding clipped multi-digit counts.
- **Blank or duplicate names:** Provide explicit stable keys and consider a meaningful `label`; the component still uses names for accessible text and avatar fallback content.
- **Loading with empty data:** Loading takes precedence over the empty result, so a skeleton is shown until loading ends.

## Maintenance Notes

The module intentionally centralizes the facepile recipe instead of allowing each feature to hand-build overlapping avatars. Changes to overlap, sizing, stacking order, ring treatment, or accessibility should be made in the shared component so meeting, directory, table, and future group surfaces remain consistent.

When modifying this module, preserve these invariants:

1. The first visible face remains on top.
2. Fixed-width mode remains independent of the number of supplied people.
3. `total` never causes the component to undercount the supplied sample.
4. Loading geometry matches the corresponding ready-state geometry.
5. The ring continues to separate faces against the surface.
6. Accessible names describe known people without inventing unknown identities.
