# Ui Deleted User Avatar

The Ui Deleted User Avatar module provides a consistent, accessible visual placeholder for user accounts that have been deleted. It is implemented by the shared `@flamingo-stack/openframe-frontend-core` package and renders a red circular surface with a user-removal icon instead of initials or a profile image.

The module contains one React component and its public props interface:

- `DeletedUserAvatar` renders the placeholder.
- `DeletedUserAvatarProps` defines size, styling, and accessible-name inputs.

The implementation is client-compatible and is consumed by applications through the OpenFrame frontend core artifact.

## Module Role

Deleted accounts can remain visible in historical tickets, activity, assignments, comments, or other records. Their avatar must communicate that the account is no longer active without presenting stale identity imagery or misleading initials. The Ui Deleted User Avatar module centralizes that behavior in a dedicated component rather than adding a deleted-user fallback to a general avatar component.

The component is intended for users whose account status is `DELETED` or `SELF_DELETED`. It does not determine account status, retrieve user data, or perform deletion operations. The caller decides when the placeholder is appropriate and supplies the known identity to assistive technology when available.

## Architecture Overview

The module is a small presentation boundary in the shared frontend component library. Its caller supplies display context, the component selects the visual size bucket, and the shared icon and class-name utilities provide the final presentation.

```mermaid
flowchart TD
    Caller["User-facing feature"] --> Avatar["DeletedUserAvatar"]
    Avatar --> Props["DeletedUserAvatarProps"]
    Avatar --> Sizes["Size class maps"]
    Avatar --> Utility["cn utility"]
    Avatar --> Icon["UserXmarkIcon"]
    Utility --> Surface["Circular error-tinted surface"]
    Icon --> Surface
```

The source component is located in the OpenFrame OSS Library at [`deleted-user-avatar.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/ui/deleted-user-avatar.tsx). In this repository it arrives through the pinned frontend-core package dependency rather than being implemented locally.

## Component Inventory

### Deleted User Avatar

`DeletedUserAvatar` is the sole runtime component. It returns a non-interactive `span` with an image role and an accessible label. The span contains `UserXmarkIcon`, which visually communicates that the represented account has been removed.

The component applies these presentation characteristics:

- A circular shape through `rounded-full`.
- A non-growing layout through `shrink-0`.
- Centered icon placement through flex alignment utilities.
- A translucent error surface through `bg-ods-error/20`.
- An error-colored icon through `text-ods-error`.
- Optional caller-provided classes through `className`.

### Deleted User Avatar Props

`DeletedUserAvatarProps` exposes three optional properties:

| Property | Type | Default | Purpose |
| --- | --- | --- | --- |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Selects the avatar and icon dimensions. |
| `className` | `string` | None | Adds caller-specific classes to the outer surface. |
| `accessibleLabel` | `string` | `"Deleted user"` | Names the placeholder for assistive technology. |

The size type is derived from the keys of the internal size map, so unsupported size names are rejected by TypeScript at compile time.

## Size System

The component mirrors the shared square-avatar size buckets. Avatar and icon dimensions scale together:

| Size | Avatar dimensions | Icon dimensions | Typical use |
| --- | --- | --- | --- |
| `sm` | `h-8 w-8` | `w-4 h-4` | Dense rows, compact lists, and secondary metadata. |
| `md` | `h-10 w-10` | `w-5 h-5` | Default list, detail, and activity presentation. |
| `lg` | `h-12 w-12` | `w-6 h-6` | Prominent identity areas and larger summaries. |

The component does not calculate dimensions at runtime. Each size is a fixed mapping, which keeps layout behavior predictable and ensures the icon remains proportional to the surface.

```mermaid
flowchart LR
    Input["size prop"] --> Select["Select size bucket"]
    Select --> AvatarSize["Avatar dimensions"]
    Select --> IconSize["Icon dimensions"]
    AvatarSize --> Render["Render aligned placeholder"]
    IconSize --> Render
```

## Rendering Flow

At render time, the component follows a short deterministic sequence:

1. Resolve `size` to `md` when the caller omits it.
2. Read the matching avatar and icon classes from the two size maps.
3. Resolve `accessibleLabel` to the supplied value or `Deleted user`.
4. Merge the base surface classes, selected size classes, and optional `className` with `cn`.
5. Render the outer `span` with `role="img"` and the resolved `aria-label`.
6. Render `UserXmarkIcon` with the error color and matching icon-size classes.

```mermaid
sequenceDiagram
    participant Feature as "Feature component"
    participant Avatar as "DeletedUserAvatar"
    participant Classes as "cn utility"
    participant Icon as "UserXmarkIcon"
    Feature->>Avatar: "Provide size, className, and accessibleLabel"
    Avatar->>Avatar: "Resolve defaults and size maps"
    Avatar->>Classes: "Merge surface classes"
    Classes-->>Avatar: "Return final className"
    Avatar->>Icon: "Render error-colored icon at selected size"
    Avatar-->>Feature: "Return labeled circular placeholder"
```

## Accessibility Behavior

The outer element uses `role="img"` and an `aria-label`, making the placeholder an announced graphic rather than an unlabeled decorative shape. The label behavior is intentional:

- When the identity is known, pass a contextual label such as `Deleted user: Jane Doe`.
- When the identity is not known, omit the prop and the component announces `Deleted user`.
- The icon itself supplies visual meaning, while the outer label supplies the accessible meaning.

A caller should preserve the identity context in the label when the surrounding row refers to a particular historical user. This prevents assistive technology users from losing the association between an old record and the deleted account.

Because the component is a status representation rather than an action, it does not add keyboard interaction, focus behavior, click handling, or a tooltip. If a surrounding control is interactive, the caller should place the avatar inside that control and provide the control's own accessible name.

## Deleted-Account Presentation

The component deliberately does not use initials as a fallback. Initials can imply that the account is still an identifiable active profile, while the red user-removal icon communicates the deleted state directly. It is also separate from `SquareAvatar` so that deleted-account semantics cannot be accidentally rendered as ordinary text initials.

The component is presentation-only:

- It does not inspect a user object.
- It does not distinguish `DELETED` from `SELF_DELETED` itself.
- It does not load, cache, or validate an image URL.
- It does not call an API or mutate account state.
- It does not own the surrounding row's spacing or layout beyond preventing the avatar from shrinking.

## Integration Guidance

Use the component wherever a deleted account remains visible in product history and an avatar-shaped identity marker is expected. The consuming feature should perform the status check and pass the most useful accessible identity.

A typical integration shape is:

```tsx
const avatar = user.status === 'DELETED' || user.status === 'SELF_DELETED'
  ? (
      <DeletedUserAvatar
        size="sm"
        accessibleLabel={`Deleted user: ${user.name}`}
      />
    )
  : (
      <ActiveUserAvatar user={user} size="sm" />
    );
```

The example illustrates the boundary only: account-status selection belongs to the feature, while visual consistency belongs to `DeletedUserAvatar`. The active-user component name is illustrative and is not part of this module's API.

## Styling and Theming

The component uses OpenFrame design-system utility tokens rather than hard-coded color values:

- `bg-ods-error/20` provides the tinted background.
- `text-ods-error` provides the icon color.

This allows the component to follow the design system's error palette and theme behavior. The caller may add classes through `className`, but should avoid overriding the semantic error colors or size constraints unless a specialized surface genuinely requires it.

The `cn` utility is used to combine base classes with the selected size and caller classes. This keeps class composition predictable and allows the caller's classes to participate in the shared class-merging behavior.

## Dependency Relationships

The module has two direct implementation dependencies from the shared frontend-core source:

| Dependency | Role |
| --- | --- |
| `cn` from `utils/cn` | Combines the base, size, and caller-provided class names. |
| `UserXmarkIcon` from `icons-v2-generated` | Supplies the visual deleted-user glyph. |

At the repository level, OpenFrame OSS Frontend consumes `@flamingo-stack/openframe-frontend-core` from the OpenFrame OSS Library at the pinned package URL recorded for this application. The component therefore follows the library's published API and should be updated in that library when its implementation or public contract changes.

```mermaid
flowchart LR
    Frontend["OpenFrame OSS Frontend"] --> Core["openframe-frontend-core"]
    Core --> Deleted["DeletedUserAvatar"]
    Deleted --> ClassNames["cn"]
    Deleted --> UserIcon["UserXmarkIcon"]
    ClassNames --> Design["OpenFrame design tokens"]
    UserIcon --> Design
```

## State and Data Flow

There is no internal state and no asynchronous work. The only inputs are the three props, and the only output is a rendered placeholder. This makes the component safe to use in server-rendered or frequently updated lists, subject to the consuming application's normal client-component boundaries.

```mermaid
flowchart TD
    UserRecord["User record"] --> StatusCheck["Consumer status check"]
    StatusCheck --> DeletedState{{"Deleted status?"}}
    DeletedState -->|"yes"| Label["Build accessible label"]
    Label --> Placeholder["DeletedUserAvatar"]
    Placeholder --> Visual["Labeled error placeholder"]
    DeletedState -->|"no"| ActiveAvatar["Active-account avatar path"]
```

The component does not retain a copy of the user record. If the label or size changes, React receives the new props and the corresponding rendered classes and label change on the next render.

## Testing Considerations

Tests for consumers or the shared component should verify behavior rather than implementation details where possible:

- The default render uses the `md` avatar and icon sizes.
- `sm` and `lg` select their corresponding avatar and icon classes.
- A supplied `className` is present on the outer surface.
- A supplied `accessibleLabel` becomes the outer `aria-label`.
- An omitted or empty `accessibleLabel` resolves to `Deleted user` because the implementation uses a fallback expression.
- The outer element exposes `role="img"`.
- The deleted-user icon receives the error color and matching icon-size class.
- The component does not render initials or require an image request.

Visual regression coverage is especially useful for confirming that the circular surface, icon alignment, and three size buckets remain consistent with the other avatar surfaces.

## Maintenance Notes

When changing this module, preserve the following contracts:

1. Keep the public size keys synchronized with both internal class maps.
2. Keep avatar and icon dimensions proportional across `sm`, `md`, and `lg`.
3. Retain an accessible label on the outer image-role element.
4. Preserve the generic fallback label for callers without identity context.
5. Keep deleted-user presentation separate from ordinary avatar initials.
6. Treat `UserXmarkIcon` as the semantic visual marker unless the design system introduces an approved replacement.
7. Update the shared OpenFrame OSS Library source and package release when changing the implementation; this frontend consumes the published artifact rather than owning a local copy.

## Summary

Ui Deleted User Avatar is a focused shared UI primitive for representing deleted accounts in historical and identity-related interfaces. `DeletedUserAvatar` combines a fixed three-level size system, an error-tinted circular surface, a generated user-removal icon, and an accessible label. It intentionally avoids initials and account data management, leaving status detection and contextual placement to consuming features while providing a stable visual and accessibility contract.