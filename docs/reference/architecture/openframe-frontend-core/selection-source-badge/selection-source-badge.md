# Selection Source Badge

The Selection Source Badge module provides a compact visual label for the origin of a vendor selection. It distinguishes AI-selected, manually selected, and placeholder vendors while delegating presentation, iconography, sizing, loading behavior, and design-token styling to the shared `VendorTag` component in the OpenFrame frontend core library.

The module is implemented in the shared library consumed by this application:

- Source: [selection-source-badge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/selection-source-badge.tsx)
- Consumed artifact: `@flamingo-stack/openframe-frontend-core`
- Pinned package reference: `https://pkg.pr.new/flamingo-stack/openframe-oss-lib/@flamingo-stack/openframe-frontend-core@0.0.977`

## Purpose and Scope

Selection Source Badge is a presentation component, not a selection-management component. It does not choose vendors, persist selection state, make network requests, or emit events. Its responsibility is to translate a typed selection-source value into the corresponding small `VendorTag` variant.

The component supports three semantic states:

| Source | Displayed label | Visual cue | Meaning |
| --- | --- | --- | --- |
| `ai` | AI Selected | Sparkles icon and primary text styling | The vendor was selected by an AI-assisted flow. |
| `manual` | Manually Selected | Hand icon and secondary text styling | The vendor was selected directly by a user. |
| `placeholder` | Placeholder | Sparkles icon and primary text styling | The vendor represents a placeholder selection. |

The labels and icons are defined by `VendorTag`; Selection Source Badge only chooses the `type` and the small badge size.

## Architecture Overview

Selection Source Badge is a thin adapter between callers that hold a selection-source value and the shared vendor-tag presentation primitive.

```mermaid
flowchart LR
    Caller["Vendor selection UI"] --> Badge["Selection Source Badge"]
    Badge --> Normalize["Lowercase source value"]
    Normalize --> Tag["VendorTag"]
    Tag --> Tokens["OpenMSP design tokens"]
    Tag --> Label["Label and icon"]
```

### Component Responsibilities

- **Caller** supplies a `source` value and may request hidden presentation.
- **Selection Source Badge** performs the null guard, normalizes the source value to lowercase, and fixes the rendered size to `sm`.
- **VendorTag** resolves the source-specific label and icon, applies the visual frame, and handles loading-state rendering through its loading scope.
- **Design tokens** supply the colors and other shared styling used by the rendered tag.

## Public Contract

The source file defines the following source union:

```typescript
type SelectionSourceType = 'ai' | 'manual' | 'placeholder';
```

The component accepts a props object with this shape:

```typescript
type SelectionSourceBadgeProps = {
  source: SelectionSourceType;
  className?: string;
  hidden?: boolean;
};
```

### Props

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `source` | `SelectionSourceType` | Required | Identifies the selection origin. Supported values are `ai`, `manual`, and `placeholder`. |
| `className` | `string` | Not applicable | Declared in the local props interface, but the current component does not destructure or forward it to `VendorTag`. It therefore has no effect in the current implementation. |
| `hidden` | `boolean` | `false` | Passed to `VendorTag`. The shared tag preserves layout while applying its hidden presentation behavior. |

The component returns `null` when `source` is falsy at runtime. Although the TypeScript type requires one of the three supported strings, this guard makes the component tolerant of an absent value from JavaScript callers or loosely typed data.

## Rendering Flow

```mermaid
flowchart TD
    Start["Receive badge props"] --> HasSource{{"Source provided?"}}
    HasSource -->|"No"| Empty["Render nothing"]
    HasSource -->|"Yes"| Lower["Normalize source to lowercase"]
    Lower --> Build["Create VendorTag with small size"]
    Build --> Hidden{{"Hidden requested?"}}
    Hidden -->|"Yes"| Invisible["VendorTag applies hidden presentation"]
    Hidden -->|"No"| Visible["VendorTag renders normally"]
    Invisible --> Output["Source badge output"]
    Visible --> Output
```

The `key` supplied to `VendorTag` is derived as `source-${source}`. It provides a stable source-specific identity when the badge is rendered in a list or when a source changes during reconciliation; it does not affect the badge text or selection behavior.

## Component Interaction

```mermaid
sequenceDiagram
    participant Parent as Calling component
    participant Badge as Selection Source Badge
    participant Tag as VendorTag
    participant Scope as Loading scope

    Parent->>Badge: Pass source and hidden
    Badge->>Badge: Check source
    alt source is absent
        Badge-->>Parent: null
    else source is present
        Badge->>Badge: Lowercase source
        Badge->>Tag: Render type and size sm
        Tag->>Scope: Read loading state
        alt loading state is active
            Scope-->>Tag: Loading
            Tag-->>Parent: Small tag skeleton
        else loading state is inactive
            Tag-->>Parent: Label, icon, and styled tag
        end
    end
```

## Source-Specific Presentation

### AI Selection

The `ai` source maps to the `VendorTag` type `ai`. The shared component renders the label `AI Selected` with a sparkles icon and primary text styling. This indicates automated or AI-assisted selection without adding behavior to the badge itself.

### Manual Selection

The `manual` source maps to the `VendorTag` type `manual`. The shared component renders the label `Manually Selected` with a hand icon and secondary text styling. The badge communicates user intent while leaving the underlying selection unchanged.

### Placeholder Selection

The `placeholder` source maps to the `VendorTag` type `placeholder`. The shared component renders the label `Placeholder` with a sparkles icon and primary text styling. This state is useful when a vendor slot is represented before a concrete vendor is selected.

## Data and Dependency Flow

Selection Source Badge has no data-access layer. Its only runtime dependency is the `VendorTag` component imported from the same shared component directory in the library.

```mermaid
flowchart TD
    SourceData["Selection source value"] --> Props["SelectionSourceBadge props"]
    Props --> Guard["Runtime source guard"]
    Guard --> Mapping["Source to VendorTag type"]
    Mapping --> Shared["VendorTag from OpenFrame frontend core"]
    Shared --> Render["Small visual badge"]
```

The shared library is an upstream dependency of the OpenFrame OSS Frontend application. The module does not directly depend on NATS, GraphQL, authentication, routing, or persistence services.

## Hidden and Loading Behavior

### Hidden Presentation

`hidden` defaults to `false` and is passed unchanged to `VendorTag`. The shared component combines this value with its class names and uses an invisible presentation rather than removing the component from the render tree. This allows callers to reserve the badge's layout footprint while suppressing its visible content.

### Loading Presentation

`VendorTag` reads the shared loading scope. When that scope reports loading, the source-specific label and icon are replaced by the tag's loading skeleton. Selection Source Badge does not manage loading state and does not expose a separate loading prop.

## Integration Guidance

Use Selection Source Badge when a vendor card, row, or summary already has a normalized selection-source value and needs a consistent visual explanation of that value.

```tsx
<SelectionSourceBadge source="ai" />
<SelectionSourceBadge source="manual" />
<SelectionSourceBadge source="placeholder" hidden={isCompactLayout} />
```

Recommended integration practices:

1. Keep source values aligned with the `SelectionSourceType` union.
2. Treat the badge as informational; update the underlying selection state separately.
3. Use `hidden` when layout stability matters and the badge should not be visually prominent.
4. Do not rely on `className` for customization in the current implementation because it is declared but not forwarded.
5. Prefer the shared source values over inventing additional `VendorTag` types. Adding a new source requires coordinated changes to both this adapter and `VendorTag`'s source-specific presentation.

## Accessibility and User Experience

The badge communicates selection origin through text as well as iconography. The text labels therefore remain meaningful when icons are unavailable or when users do not distinguish the icons. Because the component is a non-interactive visual indicator, it does not define click, keyboard, or navigation behavior.

When `hidden` is used, confirm that the source information is available elsewhere if it is important to the task. Hiding the badge removes its visible explanation while preserving the surrounding layout.

## Testing Considerations

Tests for this module should focus on the adapter contract and leave detailed visual styling assertions to `VendorTag` tests:

- A missing or falsy source renders no output.
- `ai` passes the `ai` type to `VendorTag` and results in the AI-selected presentation.
- `manual` passes the `manual` type and results in the manually-selected presentation.
- `placeholder` passes the `placeholder` type and results in the placeholder presentation.
- Every supported source uses the small badge size.
- `hidden` is forwarded to the shared tag.
- The declared `className` behavior is documented accurately: it is currently ignored by Selection Source Badge.
- Loading behavior is represented by the shared `VendorTag` loading scope rather than by local badge logic.

## Maintenance Notes

Selection Source Badge should remain intentionally small. Changes to labels, icons, color tokens, skeleton behavior, or additional vendor classifications belong in the shared `VendorTag` implementation. Changes to the accepted selection-origin vocabulary require updates to the source union, the adapter mapping, and the corresponding `VendorTag` cases.

The authoritative implementation is the versioned source file in the OpenFrame OSS Library repository: [selection-source-badge.tsx](https://github.com/flamingo-stack/openframe-oss-lib/blob/7a569d782b661df3a80986fb78063b66ec1c244b/openframe-frontend-core/src/components/selection-source-badge.tsx).
