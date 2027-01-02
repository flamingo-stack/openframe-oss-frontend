# Department Badge Ui

The Department Badge Ui module provides the shared visual representation of a department reference. It renders a department name through the OpenFrame Frontend Core `PaletteBadge` component and uses the department's stored palette color when that color is available and recognized.

The module is implemented by the upstream OpenFrame OSS Library artifact `@flamingo-stack/openframe-frontend-core`, consumed by this repository's web application. Its source is available in [`department-badge.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/department-badge.tsx).

## Purpose and Responsibilities

Department Badge Ui has a deliberately narrow responsibility:

- Accept a department reference containing a name and optional color.
- Render the department name as a palette-backed badge.
- Render a configurable fallback label when no department is present.
- Pass styling and visual variant options to the shared badge primitive.
- Keep color selection data-driven rather than maintaining a department-to-color mapping in component code.

It does not fetch departments, select departments, mutate department data, or define the palette. Those concerns belong to the consuming feature, the department data model, and the shared badge components.

## Architecture Overview

Department Badge Ui is an adapter between domain-shaped department data and the generic palette badge presentation layer.

```mermaid
flowchart TD
    Consumer["Feature or Page"] -->|"department reference"| DepartmentBadge["DepartmentBadge"]
    DepartmentBadge -->|"name and color"| PaletteBadge["PaletteBadge"]
    PaletteBadge -->|"validated palette color"| StatusBadge["StatusBadge"]
    PaletteBadge -->|"unknown or missing color"| DefaultBadge["Default Badge Styling"]
    DepartmentData["Department Data"] -->|"name and optional color"| DepartmentBadge
```

### Component Boundaries

| Component | Responsibility | Relationship to Department Badge Ui |
| --- | --- | --- |
| `DepartmentBadge` | Converts department data into badge props | Public component exposed by this module |
| `DepartmentBadgeProps` | Defines the accepted department and presentation options | Public TypeScript contract |
| `PaletteBadge` | Validates palette keys and delegates badge rendering | Direct rendering dependency |
| `PaletteBadgeProps` | Defines text, color, class, and variant inputs | Supplies the compatible variant type |
| `StatusBadge` | Provides the underlying badge presentation | Indirect dependency through `PaletteBadge` |
| `DepartmentRef` | Supplies the department name and color shape | Type source for the department prop fields |

## Component API

### DepartmentBadge

`DepartmentBadge` is the module's only rendering component. It accepts a department reference or an absent value and returns a `PaletteBadge` configuration.

```typescript
DepartmentBadge(props: DepartmentBadgeProps): JSX.Element
```

The component derives its output as follows:

| Input | Output behavior |
| --- | --- |
| `department.name` | Becomes the badge text when a department name is present |
| `department.color` | Becomes the palette color when a department name is present |
| `department` set to `null` or `undefined` | Uses `emptyLabel` and passes no color |
| `emptyLabel` omitted | Uses `No department` |
| `className` | Is forwarded to `PaletteBadge` |
| `variant` | Is forwarded to `PaletteBadge` |

### DepartmentBadgeProps

```typescript
interface DepartmentBadgeProps {
  department:
    | {
        name: DepartmentRef['name'];
        color?: DepartmentRef['color'];
      }
    | null
    | undefined;
  emptyLabel?: string;
  className?: string;
  variant?: PaletteBadgeProps['variant'];
}
```

#### `department`

The department prop requires a name and permits an optional color. The prop also accepts `null` and `undefined`, which represent an item that is not assigned to a department. The component only uses the `name` and `color` fields; additional fields such as an identifier or slug are not required for rendering.

#### `emptyLabel`

The fallback text shown when `department` is absent. The default is `No department`. An empty string is technically accepted, but consumers should provide a meaningful label when the absence state needs to be understandable to users.

#### `className`

An optional styling hook forwarded unchanged to `PaletteBadge`. Consumers can use it for layout or local styling without changing the component's data behavior.

#### `variant`

An optional badge presentation variant compatible with `PaletteBadge`. If omitted, `PaletteBadge` applies its own `button` default variant.

## Rendering and Color Resolution

The component uses the department name as the presence check. When a name is truthy, it forwards both the name and the stored color. When there is no usable department name, it forwards the fallback label and explicitly supplies `null` for the color.

```mermaid
flowchart TD
    Start["Receive Department Badge Props"] --> HasDepartment{{"Department name is truthy?"}}
    HasDepartment -->|"Yes"| UseDepartment["Use department name and stored color"]
    HasDepartment -->|"No"| UseFallback["Use empty label and no color"]
    UseDepartment --> Palette["Pass values to PaletteBadge"]
    UseFallback --> Palette
    Palette --> IsPalette{{"Color is a recognized palette key?"}}
    IsPalette -->|"Yes"| Colored["Render with the department palette color"]
    IsPalette -->|"No"| Unfilled["Render with default unfilled styling"]
```

`PaletteBadge` protects the visual system by accepting only recognized `BADGE_PALETTE` keys. Missing, unknown, or non-palette values do not become arbitrary CSS colors or hex values. They resolve to the standard default badge styling, so the component remains within the OpenFrame Design System palette.

The department color is data-driven. The upstream implementation documents that a department's color is a palette key selected when the department is created, rather than a hard-coded mapping in the badge component. As a result, adding a department does not require a code change in Department Badge Ui.

## Data Flow

```mermaid
sequenceDiagram
    participant Consumer as Feature
    participant Badge as DepartmentBadge
    participant Palette as PaletteBadge
    participant Status as StatusBadge

    Consumer->>Badge: Provide department, emptyLabel, className, and variant
    alt Department is present
        Badge->>Palette: Pass department name and stored color
    else Department is absent
        Badge->>Palette: Pass fallback label and null color
    end
    Palette->>Palette: Validate color as a palette key
    Palette->>Status: Pass text, resolved color scheme, variant, and class
    Status-->>Consumer: Render the visual badge
```

## State and Edge-Case Behavior

| Situation | Badge text | Color input to `PaletteBadge` | Result |
| --- | --- | --- | --- |
| Named department with valid palette key | Department name | Stored key | Department-colored badge |
| Named department without color | Department name | `undefined` | Default unfilled badge |
| Named department with unknown color | Department name | Unknown value | Default unfilled badge after validation |
| `department: null` | `No department` or custom label | `null` | Default unfilled fallback badge |
| `department: undefined` | `No department` or custom label | `null` | Default unfilled fallback badge |
| Department with an empty name | Fallback label | `null` | Default unfilled fallback badge |

The component does not throw for a missing department or missing color. It also does not attempt to infer a color from the department name, slug, or identifier.

## Usage Examples

### Assigned Department

```tsx
<DepartmentBadge
  department={{ name: 'Support', color: 'blue' }}
/>
```

This renders `Support` and allows `PaletteBadge` to use the `blue` palette key if it is part of the configured badge palette.

### Unassigned Item

```tsx
<DepartmentBadge department={null} />
```

This renders the default `No department` label with default badge styling.

### Custom Empty State and Styling

```tsx
<DepartmentBadge
  department={undefined}
  emptyLabel="Unassigned"
  className="ticket-department-badge"
  variant="compact"
/>
```

The exact accepted variant values are defined by the upstream `PaletteBadge` and `StatusBadge` contracts. Consumers should use a value supported by the installed OpenFrame Frontend Core version.

## Integration Guidance

Use Department Badge Ui when a screen already has a department-shaped value and needs a consistent inline department label. Keep the following concerns outside the component:

1. Load or derive the department reference in the consuming feature.
2. Preserve the department's stored palette key when transforming API data.
3. Pass `null` or `undefined` when the record has no department assignment.
4. Use `emptyLabel` when the surrounding screen needs domain-specific wording.
5. Avoid replacing this component with custom color classes or ad hoc department mappings.

Because the component is client-compatible and has no data-fetching or side-effect logic, it can be composed into client-rendered lists, cards, detail views, and tables wherever a department indicator is required.

## Dependencies and System Fit

Department Badge Ui belongs to the shared UI component layer of OpenFrame Frontend Core. Its direct dependency chain is small:

```mermaid
flowchart LR
    DepartmentRef["DepartmentRef Type"] --> DepartmentProps["DepartmentBadgeProps"]
    PaletteProps["PaletteBadgeProps"] --> DepartmentProps
    DepartmentProps --> DepartmentBadge["DepartmentBadge"]
    DepartmentBadge --> PaletteBadge["PaletteBadge"]
    PaletteBadge --> PaletteValidation["Palette Key Validation"]
    PaletteBadge --> StatusBadge["StatusBadge"]
```

The repository consumes the upstream `@flamingo-stack/openframe-frontend-core` artifact at version `0.0.1124` according to the repository ecosystem metadata. The Department Badge Ui implementation therefore follows the behavior of the library source version linked above, while the consuming application remains responsible for supplying compatible data and props.

## Accessibility and Presentation Considerations

Department Badge Ui delegates its visual output to the shared badge components. It does not add interactive behavior, focus management, navigation, or user input. Consumers should therefore:

- Ensure the department name is meaningful when presented without surrounding context.
- Avoid using the badge as the only way to communicate critical state.
- Provide a useful `emptyLabel` when an unassigned department has operational significance.
- Preserve sufficient contrast through the shared palette and badge variants rather than introducing arbitrary colors.

## Testing Considerations

Tests for consumers or the shared component should cover the observable contract:

- A populated department displays its name.
- A populated department forwards its stored color.
- A missing department displays `No department` by default.
- A custom `emptyLabel` replaces the default fallback text.
- `className` and `variant` are forwarded.
- Missing, unknown, and non-palette colors fall back to the default badge appearance through `PaletteBadge`.
- A department with an empty name follows the fallback path.

These tests should verify behavior through rendered output and public props rather than relying on internal implementation details such as the exact component nesting.

## Source Reference

The implementation and its public contracts are defined in the upstream OpenFrame OSS Library file [`openframe-frontend-core/src/components/ui/department-badge.tsx`](https://github.com/flamingo-stack/openframe-oss-lib/blob/cd31c6ba7e8df90494b24b217e489cac942e3e3d/openframe-frontend-core/src/components/ui/department-badge.tsx). The module uses the sibling `PaletteBadge` abstraction from the same library to enforce palette-key validation and shared badge presentation.
